import {execFile} from 'node:child_process'
import {readFile, writeFile} from 'node:fs/promises'
import {join} from 'node:path'
import {promisify} from 'node:util'
import type {AttributionClaim} from '@internal/plugin-napl/contracts/tools'
import {createNaplDriver, type NaplDriver, type NaplResult} from '@internal/plugin-napl/driver'
import {createVariantWorkspace} from '@internal/plugin-napl/workspace'
import {
  anchorClaim,
  buildScript,
  renderOverlay,
  renderPrompt,
  truthClaims,
  type Amendment,
  type Claim,
  type Item,
} from './model.js'
import {
  commitTransition,
  listedIndexes,
  MODULE,
  OVERLAY_FILE,
  PROMPT_FILE,
  readBlame,
  readHeadState,
  readStatus,
} from './napl-reads.js'
import {REFUSAL_OUTCOMES, type DiscardRecord, type StepRecord} from './records.js'
import type {StoredEntry} from './stored-attribution.js'

const exec = promisify(execFile)

export type WorkspacePlan = {
  workspace: number
  seed: number
  bin: string
  root: string
  overlayPackageDir: string
  tscBin: string
  tscProject: string
  amendments: number
  discardAfter: readonly number[]
}

export type WorkspaceRun = {steps: StepRecord[]; discards: DiscardRecord[]}

type Live = {
  items: Item[]
  prompt: string
  overlay: string
  head: string
  origin: Map<string, string>
  order: string[]
}

type Sink = {step: (record: StepRecord) => Promise<void>; discard: (record: DiscardRecord) => Promise<void>}

function errorText(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}

async function typecheck(plan: WorkspacePlan): Promise<{exitCode: number; output: string}> {
  return exec(process.execPath, [plan.tscBin, '--noEmit', '-p', plan.tscProject]).then(
    (done) => ({exitCode: 0, output: `${done.stdout}${done.stderr}`.slice(0, 2000)}),
    (failed: {code?: number; stdout?: string; stderr?: string}) => ({
      exitCode: typeof failed.code === 'number' ? failed.code : 1,
      output: `${failed.stdout ?? ''}${failed.stderr ?? ''}`.slice(0, 2000),
    }),
  )
}

function toClaim(claim: Claim): AttributionClaim {
  return {
    promptLines: [claim.promptLine, claim.promptLine],
    file: OVERLAY_FILE,
    lines: [claim.firstLine, claim.lastLine],
    direction: 'prompt_to_code',
  }
}

function entryMatches(entry: StoredEntry, claim: Claim): boolean {
  return (
    entry.file === OVERLAY_FILE &&
    entry.promptStart <= claim.promptLine &&
    claim.promptLine <= entry.promptEnd &&
    entry.firstLine === claim.firstLine &&
    entry.lastLine === claim.lastLine
  )
}

export function sectionMatches(stored: readonly StoredEntry[], truth: readonly Claim[], anchor: Claim) {
  const matching = truth.map((claim) => stored.some((entry) => entryMatches(entry, claim)))
  const anchorCopies = stored.filter((entry) => entryMatches(entry, anchor)).length
  const stray = stored.filter(
    (entry) => !entryMatches(entry, anchor) && !truth.some((claim) => entryMatches(entry, claim)),
  ).length
  return {matching, stray, anchorCopies}
}

export function expectedAffirmations(live: Pick<Live, 'items' | 'order'>, amendment: Amendment): number[] {
  const target = live.items[amendment.index]
  return amendment.kind === 'insert' || target === undefined ? [] : [live.order.indexOf(target.id)]
}

export function nextOrder(
  live: Pick<Live, 'items' | 'order'>,
  amendment: Amendment,
  affirmed: boolean,
  after: readonly Item[],
): string[] {
  const target = live.items[amendment.index]
  if (affirmed && amendment.kind === 'delete' && target !== undefined) {
    return live.order.map((id) => (id === target.id ? 'anchor' : id))
  }
  if (affirmed && amendment.kind === 'rewrite') return live.order
  return after.map((item) => item.id)
}

function sameList(left: readonly number[], right: readonly number[]): boolean {
  return left.length === right.length && left.every((value, index) => value === right[index])
}

function isRefusal(outcome: string | null): boolean {
  return outcome !== null && REFUSAL_OUTCOMES.includes(outcome)
}

export function applyAmendment(items: readonly Item[], amendment: Amendment): Item[] {
  if (amendment.kind === 'insert' && amendment.item !== null) {
    return [...items.slice(0, amendment.index), amendment.item, ...items.slice(amendment.index)]
  }
  if (amendment.kind === 'rewrite' && amendment.item !== null) {
    const fresh = amendment.item
    return items.map((item, index) => (index === amendment.index ? fresh : item))
  }
  return items.filter((_, index) => index !== amendment.index)
}

function sameItem(left: Item | undefined, right: Item): boolean {
  return left !== undefined && left.sentence === right.sentence && left.ops.join('\n') === right.ops.join('\n')
}

async function writeFiles(dir: string, prompt: string, overlay: string): Promise<void> {
  await writeFile(join(dir, PROMPT_FILE), prompt)
  await writeFile(join(dir, OVERLAY_FILE), overlay)
}

type Probe = {result: NaplResult; listed: number[]; matches: boolean}

async function probeStep(napl: NaplDriver, expected: readonly number[]): Promise<Probe> {
  const result = await napl.add({module: MODULE, attribution: [], check: true})
  const listed = listedIndexes(result)
  const matches =
    expected.length === 0
      ? result.exitCode === 0 && listed.length === 0
      : result.naplOutcome === 'invalid-candidate' && sameList(listed, expected)
  return {result, listed, matches}
}

type Submission = {
  natural: NaplResult | null
  checked: NaplResult
  staged: NaplResult | null
  committed: NaplResult | null
  claims: AttributionClaim[]
  affirm: boolean
}

async function submitStep(
  napl: NaplDriver,
  amendment: Amendment,
  truth: readonly Claim[],
  anchor: Claim,
  probeMatches: boolean,
  message: string,
): Promise<Submission> {
  const natural =
    amendment.kind === 'delete' ? await napl.add({module: MODULE, attribution: truth.map(toClaim), check: true}) : null
  const affirm = amendment.kind !== 'insert' && probeMatches
  const affirmed = amendment.kind === 'delete' ? anchor : truth[amendment.index]
  const claims = affirm && affirmed !== undefined ? [toClaim(affirmed)] : truth.map(toClaim)
  const checked = await napl.add({module: MODULE, attribution: claims, check: true})
  const staged = checked.exitCode === 0 ? await napl.add({module: MODULE, attribution: claims, check: false}) : null
  const committed = staged !== null && staged.exitCode === 0 ? await napl.commit({message}) : null
  return {natural, checked, staged, committed, claims, affirm}
}

function describeFailure(submission: Submission): string | null {
  const failed = [submission.checked, submission.staged, submission.committed].find(
    (result) => result !== null && result.exitCode !== 0,
  )
  if (failed === undefined || failed === null) return null
  const text = (failed.stdout || failed.stderr).slice(0, 600)
  return `napl ${failed.argv.slice(0, 2).join(' ')} exit ${failed.exitCode}: ${text}`
}

function touchedIds(before: readonly Item[], after: readonly Item[]): Set<string> {
  const changed = after.filter(
    (item) =>
      !sameItem(
        before.find((previous) => previous.id === item.id),
        item,
      ),
  )
  return new Set(changed.map((item) => item.id))
}

function nextOrigin(
  live: Pick<Live, 'items' | 'origin'>,
  after: readonly Item[],
  touched: ReadonlySet<string>,
  transition: string | null,
): Map<string, string> {
  const origin = new Map<string, string>()
  for (const item of after) {
    for (const line of item.ops) {
      const owner = touched.has(item.id) ? (transition ?? 'unknown') : live.origin.get(line)
      if (owner !== undefined) origin.set(line, owner)
    }
  }
  return origin
}

function measureUntouched(
  after: readonly Item[],
  touched: ReadonlySet<string>,
  matching: readonly boolean[],
  blame: ReadonlyMap<string, string>,
  origin: ReadonlyMap<string, string>,
): StepRecord['untouched'] {
  const lines = after.flatMap((item, position) =>
    touched.has(item.id)
      ? []
      : item.ops.map((line) => ({
          blameOk: blame.get(line) === origin.get(line),
          attributionOk: matching[position] === true,
        })),
  )
  return {
    total: lines.length,
    attributionOk: lines.filter((line) => line.attributionOk).length,
    blameOk: lines.filter((line) => line.blameOk).length,
    mapped: lines.filter((line) => line.blameOk && line.attributionOk).length,
  }
}

type Committed = {
  headAfter: string | null
  transition: string | null
  stored: StoredEntry[]
  blame: Map<string, string>
}

async function readCommitted(napl: NaplDriver, committed: NaplResult | null): Promise<Committed> {
  if (committed === null) return {headAfter: null, transition: null, stored: [], blame: new Map()}
  return {
    headAfter: await napl.head(),
    transition: commitTransition(committed),
    stored: (await readHeadState(napl)).attribution,
    blame: await readBlame(napl),
  }
}

function stepOutcomes(submission: Submission): StepRecord['outcomes'] {
  return {
    check: submission.checked.naplOutcome ?? null,
    stage: submission.staged?.naplOutcome ?? null,
    commit: submission.committed?.naplOutcome ?? null,
  }
}

function countRefusals(outcomes: StepRecord['outcomes'], probe: Probe, natural: NaplResult | null): number {
  const refused = [outcomes.check, outcomes.stage, outcomes.commit].filter(isRefusal).length
  return refused + (probe.matches ? 0 : 1) + (natural !== null && natural.exitCode !== 0 ? 1 : 0)
}

function summariseSections(total: number, sections: ReturnType<typeof sectionMatches>): StepRecord['sections'] {
  return {
    total,
    matching: sections.matching.filter(Boolean).length,
    stray: sections.stray,
    anchorCopies: sections.anchorCopies,
  }
}

async function amendOnce(
  plan: WorkspacePlan,
  dir: string,
  napl: NaplDriver,
  basePrompt: string,
  live: Live,
  amendment: Amendment,
  step: number,
): Promise<{record: StepRecord; live: Live}> {
  const started = performance.now()
  const after = applyAmendment(live.items, amendment)
  const prompt = renderPrompt(basePrompt, after)
  const overlay = renderOverlay(after)
  await writeFiles(dir, prompt, overlay)
  const truth = truthClaims(basePrompt, after)
  const anchor = anchorClaim(basePrompt)
  const expected = expectedAffirmations(live, amendment)
  const probe = await probeStep(napl, expected)
  const message = `s04 step ${step}: ${amendment.kind}`
  const submission = await submitStep(napl, amendment, truth, anchor, probe.matches, message)
  const done = await readCommitted(napl, submission.committed)
  const sections = sectionMatches(done.stored, truth, anchor)
  const touched = touchedIds(live.items, after)
  const origin = nextOrigin(live, after, touched, done.transition)
  const outcomes = stepOutcomes(submission)
  const record: StepRecord = {
    workspace: plan.workspace,
    step,
    kind: amendment.kind,
    itemId: amendment.item?.id ?? live.items[amendment.index]?.id ?? 'unknown',
    headBefore: live.head,
    headAfter: done.headAfter,
    transition: done.transition,
    probe: {outcome: probe.result.naplOutcome ?? null, listed: probe.listed, expected, matches: probe.matches},
    supplied: submission.affirm ? 'affirmations' : 'complete-map',
    suppliedEntries: submission.claims.length,
    carriedByNapl: truth.length - submission.claims.length,
    natural: toNatural(submission.natural),
    outcomes,
    refusals: countRefusals(outcomes, probe, submission.natural),
    headMoved: done.headAfter !== null && done.headAfter !== live.head,
    tsc: await typecheck(plan),
    sections: summariseSections(truth.length, sections),
    untouched: measureUntouched(after, touched, sections.matching, done.blame, origin),
    error: describeFailure(submission),
    ms: Math.round(performance.now() - started),
  }
  const order = nextOrder(live, amendment, submission.affirm, after)
  return {record, live: {items: after, prompt, overlay, head: done.headAfter ?? live.head, origin, order}}
}

function toNatural(natural: NaplResult | null): StepRecord['natural'] {
  return natural === null ? null : {outcome: natural.naplOutcome ?? null, exitCode: natural.exitCode}
}

type Mutation = {name: string; prompt: string; overlay: string}

function mutations(live: Live, basePrompt: string): Mutation[] {
  const first = live.items[0]
  const last = live.items[live.items.length - 1]
  const added: Item = {
    id: 'op-900',
    sentence: 'Discard me: restyle the footer.',
    ops: ["    {id: 'op-900-1', kind: 'hide', target: {css: '.x'}},"],
  }
  return [
    {
      name: 'append-sentence-and-op',
      prompt: renderPrompt(basePrompt, [...live.items, added]),
      overlay: renderOverlay([...live.items, added]),
    },
    {
      name: 'rewrite-first-item',
      prompt:
        first === undefined ? live.prompt : live.prompt.replace(first.sentence, 'Discard me: rewritten sentence.'),
      overlay:
        first === undefined
          ? live.overlay
          : live.overlay.replace(first.ops[0] ?? '', "    {id: 'op-901', kind: 'hide', target: {css: '.y'}},"),
    },
    {
      name: 'delete-last-item',
      prompt: renderPrompt(
        basePrompt,
        live.items.filter((item) => item !== last),
      ),
      overlay: renderOverlay(live.items.filter((item) => item !== last)),
    },
    {name: 'garbage-in-both', prompt: 'not a napl prompt\n', overlay: 'export const overlay = 1\n'},
    {name: 'emptied-ops-and-prompt-body', prompt: basePrompt, overlay: renderOverlay([])},
  ]
}

async function discardOnce(
  plan: WorkspacePlan,
  dir: string,
  napl: NaplDriver,
  basePrompt: string,
  live: Live,
  afterStep: number,
  mutation: Mutation,
): Promise<DiscardRecord> {
  const base = {workspace: plan.workspace, afterStep, mutation: mutation.name}
  try {
    const headBefore = await napl.head()
    const headState = await readHeadState(napl)
    const blobBytes = (await napl.catFile(headState.promptBlob)).stdout
    await writeFiles(dir, mutation.prompt, mutation.overlay)
    const restored = await napl.restore({target: 'typescript', apply: true})
    const overlayNow = await readFile(join(dir, OVERLAY_FILE), 'utf8')
    const promptNow = await readFile(join(dir, PROMPT_FILE), 'utf8')
    const overlayEqual = overlayNow === live.overlay
    const promptEqual = promptNow === live.prompt
    const fallbackUsed = !promptEqual
    if (fallbackUsed) await writeFile(join(dir, PROMPT_FILE), blobBytes)
    const promptFinal = await readFile(join(dir, PROMPT_FILE), 'utf8')
    const status = await readStatus(napl)
    return {
      ...base,
      restoreExit: restored.exitCode,
      restoreOutcome: restored.naplOutcome ?? null,
      overlayEqualAfterRestore: overlayEqual,
      promptEqualAfterRestore: promptEqual,
      fallbackUsed,
      fallbackSource: fallbackUsed ? 'napl cat-file of the head state prompt blob' : null,
      promptEqualAfterFallback: promptFinal === live.prompt,
      headBlobEqualsRunnerBytes: blobBytes === live.prompt,
      byteEqual: overlayEqual && promptFinal === live.prompt,
      headUnchanged: (await napl.head()) === headBefore && headBefore === live.head,
      statusClean: status.pending === 0 && !status.drift && status.head === live.head,
      error: null,
    }
  } catch (error) {
    return {
      ...base,
      restoreExit: -1,
      restoreOutcome: null,
      overlayEqualAfterRestore: false,
      promptEqualAfterRestore: false,
      fallbackUsed: false,
      fallbackSource: null,
      promptEqualAfterFallback: false,
      headBlobEqualsRunnerBytes: false,
      byteEqual: false,
      headUnchanged: false,
      statusClean: false,
      error: errorText(error),
    }
  }
}

export async function runWorkspace(plan: WorkspacePlan, sink: Sink): Promise<WorkspaceRun> {
  const driver = (cwd: string) => createNaplDriver({bin: plan.bin, cwd})
  const created = await createVariantWorkspace({
    root: plan.root,
    variantId: `s04-ws${plan.workspace}`,
    siteKey: `ws${plan.workspace}.fixture.test`,
    driver,
    overlayPackageDir: plan.overlayPackageDir,
  })
  const napl = driver(created.dir)
  const basePrompt = await readFile(join(created.dir, PROMPT_FILE), 'utf8')
  const script = buildScript(plan.seed, plan.amendments)
  const steps: StepRecord[] = []
  const discards: DiscardRecord[] = []
  let live: Live = {
    items: [],
    prompt: basePrompt,
    overlay: await readFile(join(created.dir, OVERLAY_FILE), 'utf8'),
    head: created.head,
    origin: new Map(),
    order: [],
  }
  for (const [position, amendment] of script.amendments.entries()) {
    const step = position + 1
    const outcome = await amendOnce(plan, created.dir, napl, basePrompt, live, amendment, step)
    steps.push(outcome.record)
    await sink.step(outcome.record)
    if (outcome.record.error !== null) break
    live = outcome.live
    if (plan.discardAfter.includes(step)) {
      const index = discards.length + plan.workspace
      const choices = mutations(live, basePrompt)
      const mutation = choices[index % choices.length]
      if (mutation === undefined) throw new Error('no discard mutation')
      const record = await discardOnce(plan, created.dir, napl, basePrompt, live, step, mutation)
      discards.push(record)
      await sink.discard(record)
    }
  }
  return {steps, discards}
}
