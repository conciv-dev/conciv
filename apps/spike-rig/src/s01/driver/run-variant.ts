import {createHash} from 'node:crypto'
import {appendFile, mkdir, readFile, writeFile} from 'node:fs/promises'
import {dirname, join} from 'node:path'
import {createNaplDriver, type NaplDriver} from '@internal/plugin-napl/driver'
import {createVariantWorkspace} from '@internal/plugin-napl/workspace'
import {compileOverlaySource} from '@internal/overlay/compile'
import {DOCTRINE_VERSION} from '@internal/plugin-variant'
import {TurnRecordSchema, type TurnRecord} from '../turn-log.js'
import {siteCaptureProvider, storeSiteCapture} from './capture.js'
import type {RigEngine, StartRigEngine} from './engine.js'
import {discardTurn, keepTurn, readWorkspaceFiles, requireHead, type HeadFiles} from './head.js'
import {
  captureRelativePath,
  headOverlayRelativePath,
  HEAD_DIR,
  logPath,
  OVERLAY_FILE,
  rebaseOverlayRelativePath,
  SNAPSHOT_OVERLAY_FILE,
  SPEC_FILE,
  turnDirName,
  variantDir,
  type VariantSlot,
} from './layout.js'
import {DriverRebaseRecordSchema, PathSegmentSchema, type DriverRebaseRecord} from './records.js'
import {openRigSession, type RigSession} from './session.js'
import {claimsToKeep, summariseTurn} from './summary.js'

const REBASE_PROMPT =
  'Rebase: variant.napl is the whole request. Write src/overlay.ts from scratch so that it does what every sentence of variant.napl asks on this page, without changing variant.napl. Call overlay_preview until it is ok, then stop.'

export type VariantPrompt = {promptId: string; turnIndex: number; siteKey: string; text: string}

export type VariantRunInput = {
  runDir: string
  runId: string
  pin: string
  variantId: string
  prompts: readonly VariantPrompt[]
  workRoot: string
  overlayPackageDir: string
  naplBin: string
  capturesDir?: string | undefined
  turnTimeoutMs?: number | undefined
  startEngine: StartRigEngine
}

export type VariantRunResult = {turns: TurnRecord[]; rebases: DriverRebaseRecord[]}

type Turn = {prompt: VariantPrompt; head: string; files: HeadFiles}

function sha256(text: string): string {
  return createHash('sha256').update(text, 'utf8').digest('hex')
}

function errorText(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}

async function writeFiles(dir: string, files: Record<string, string>): Promise<void> {
  await mkdir(dir, {recursive: true})
  await Promise.all(
    Object.entries(files).map(async ([name, text]) => {
      await mkdir(dirname(join(dir, name)), {recursive: true})
      await writeFile(join(dir, name), text)
    }),
  )
}

async function writeSnapshot(slot: VariantSlot, name: string, files: HeadFiles): Promise<void> {
  await writeFiles(join(variantDir(slot), name), {[SPEC_FILE]: files.spec, [SNAPSHOT_OVERLAY_FILE]: files.overlay})
}

async function appendLine(slot: VariantSlot, line: unknown): Promise<void> {
  await mkdir(dirname(logPath(slot)), {recursive: true})
  await appendFile(logPath(slot), `${JSON.stringify(line)}\n`)
}

function orderedSites(prompts: readonly VariantPrompt[]): string[] {
  return [...new Set(prompts.map((prompt) => prompt.siteKey))]
}

async function settleTurn(
  napl: NaplDriver,
  dir: string,
  turn: Turn,
  claims: Parameters<typeof keepTurn>[1] | undefined,
): Promise<{kept: boolean; errors: string[]}> {
  const outcome = claims === undefined ? {kept: false} : await keepTurn(napl, claims)
  if (outcome.kept) return {kept: true, errors: []}
  const restoreError = await discardTurn(napl, dir, turn.files)
  return {kept: false, errors: [outcome.error, restoreError].filter((entry) => entry !== undefined)}
}

async function runTurn(
  input: VariantRunInput,
  session: RigSession,
  napl: NaplDriver,
  dir: string,
  turn: Turn,
): Promise<{record: TurnRecord; next: Turn['files']; stalled: boolean}> {
  const slot = {runDir: input.runDir, pin: input.pin, variantId: input.variantId}
  const startedAt = new Date().toISOString()
  const observed = await session.send(turn.prompt.text)
  const endedAt = new Date().toISOString()
  const summary = summariseTurn(observed.toolCalls)
  await writeSnapshot(slot, turnDirName(turn.prompt.turnIndex), await readWorkspaceFiles(dir))
  const settled = await settleTurn(napl, dir, turn, claimsToKeep(summary))
  const errors = [observed.error, ...settled.errors].filter((entry) => entry !== undefined)
  const record = TurnRecordSchema.parse({
    v: 1,
    kind: 'turn',
    runId: input.runId,
    pin: input.pin,
    variantId: input.variantId,
    turnIndex: turn.prompt.turnIndex,
    promptId: turn.prompt.promptId,
    promptSha256: sha256(turn.prompt.text),
    doctrineVersion: DOCTRINE_VERSION,
    startedAt,
    endedAt,
    toolCalls: summary.toolCalls,
    specRecord: summary.specRecord,
    overlayPreview: summary.overlayPreview,
    kept: settled.kept,
    headBefore: turn.head,
    headAfter: await requireHead(napl),
    usage: observed.usage,
    ...(errors.length === 0 ? {} : {error: errors.join('; ')}),
  })
  await appendLine(slot, record)
  return {record, next: await readWorkspaceFiles(dir), stalled: observed.infrastructure === true}
}

async function withEngine<Answer>(engine: RigEngine, use: (engine: RigEngine) => Promise<Answer>): Promise<Answer> {
  try {
    return await use(engine)
  } finally {
    await engine.stop()
  }
}

function openSession(engine: RigEngine, input: VariantRunInput, title: string): Promise<RigSession> {
  return openRigSession(engine.address, {
    pin: input.pin,
    title,
    ...(input.turnTimeoutMs === undefined ? {} : {turnTimeoutMs: input.turnTimeoutMs}),
  })
}

async function rebaseSite(
  input: VariantRunInput,
  sourceHead: string,
  final: HeadFiles,
  siteKey: string,
): Promise<DriverRebaseRecord> {
  const slot = {runDir: input.runDir, pin: input.pin, variantId: input.variantId}
  const base = {
    v: 1,
    kind: 'rebase',
    runId: input.runId,
    pin: input.pin,
    variantId: input.variantId,
    siteKey,
    sourceHead,
    capturePath: captureRelativePath(siteKey),
    regeneratedOverlayPath: rebaseOverlayRelativePath(siteKey),
    originalOverlayPath: headOverlayRelativePath(),
  }
  try {
    await storeSiteCapture(input.capturesDir, input.runDir, siteKey)
    const workspace = await createVariantWorkspace({
      root: join(input.workRoot, 'rebase', siteKey),
      variantId: input.variantId,
      siteKey,
      driver: (cwd) => createNaplDriver({bin: input.naplBin, cwd}),
      overlayPackageDir: input.overlayPackageDir,
    })
    await writeFile(join(workspace.dir, SPEC_FILE), final.spec)
    const engine = await input.startEngine({
      directory: workspace.dir,
      capture: siteCaptureProvider(input.capturesDir, () => siteKey),
    })
    const observed = await withEngine(engine, async () =>
      (await openSession(engine, input, `${input.variantId} rebase ${siteKey}`)).send(REBASE_PROMPT),
    )
    const regenerated = await readFile(join(workspace.dir, OVERLAY_FILE), 'utf8')
    await writeFiles(variantDir(slot), {[rebaseOverlayRelativePath(siteKey)]: regenerated})
    const compiled = compileOverlaySource(regenerated)
    const problems = [
      observed.error,
      compiled.ok ? undefined : `the regenerated overlay does not compile: ${compiled.errors[0]?.message ?? ''}`,
    ].filter((entry) => entry !== undefined)
    return DriverRebaseRecordSchema.parse({
      ...base,
      ok: problems.length === 0,
      ...(problems.length === 0 ? {} : {error: problems.join('; ')}),
    })
  } catch (error) {
    return DriverRebaseRecordSchema.parse({...base, ok: false, error: errorText(error)})
  }
}

function requirePathSegments(input: VariantRunInput): void {
  PathSegmentSchema.array().parse([input.pin, input.variantId, ...input.prompts.map((prompt) => prompt.siteKey)])
}

export async function runVariant(input: VariantRunInput): Promise<VariantRunResult> {
  requirePathSegments(input)
  const slot = {runDir: input.runDir, pin: input.pin, variantId: input.variantId}
  const prompts = input.prompts.toSorted((a, b) => a.turnIndex - b.turnIndex)
  const sites = orderedSites(prompts)
  const first = prompts[0]
  if (first === undefined) throw new Error(`Variant ${input.variantId} has no prompt`)
  const workspace = await createVariantWorkspace({
    root: input.workRoot,
    variantId: input.variantId,
    siteKey: first.siteKey,
    driver: (cwd) => createNaplDriver({bin: input.naplBin, cwd}),
    overlayPackageDir: input.overlayPackageDir,
  })
  const napl = createNaplDriver({bin: input.naplBin, cwd: workspace.dir})
  let files = await readWorkspaceFiles(workspace.dir)
  await writeSnapshot(slot, turnDirName(0), files)
  let site = first.siteKey
  const engine = await input.startEngine({
    directory: workspace.dir,
    capture: siteCaptureProvider(input.capturesDir, () => site),
  })
  const turns: TurnRecord[] = []
  await withEngine(engine, async () => {
    const session = await openSession(engine, input, `${input.variantId} on ${input.pin}`)
    for (const prompt of prompts) {
      site = prompt.siteKey
      const ran = await runTurn(input, session, napl, workspace.dir, {prompt, head: await requireHead(napl), files})
      turns.push(ran.record)
      files = ran.next
      if (ran.stalled) break
    }
  })
  await writeSnapshot(slot, HEAD_DIR, files)
  const sourceHead = await requireHead(napl)
  const rebases: DriverRebaseRecord[] = []
  for (const siteKey of sites) {
    const record = await rebaseSite(input, sourceHead, files, siteKey)
    await appendLine(slot, record)
    rebases.push(record)
  }
  return {turns, rebases}
}
