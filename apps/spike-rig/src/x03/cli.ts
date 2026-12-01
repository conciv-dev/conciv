import {existsSync, mkdirSync, readFileSync, statSync, writeFileSync} from 'node:fs'
import {join, resolve} from 'node:path'
import {parseArgs} from 'node:util'
import {fileURLToPath} from 'node:url'
import {z} from 'zod'
import {validateRun} from '../validate-run.js'
import {checkConsent} from './consent.js'
import {
  clobbersOwnerFiles,
  exportEvents,
  isInsideGitWorktree,
  MIN_SALT_LENGTH,
  writeEvents,
  type ExportCounts,
} from './export.js'
import {buildPackets, joinRatings, PacketKeySchema, RatingsSchema} from './packet.js'
import {RecordedAmendmentSchema, type RecordedAmendment} from './reconcile.js'
import {compareReplays, replayOnFreshWorkspace} from './replay.js'
import {stamp, writeRunFiles} from './run-files.js'
import {pickHandChecked, PROMPT_EVENTS_MIN, scoreStageA, type SessionReplay} from './score.js'
import {openStore} from './transcript.js'

const EXIT = {ok: 0, failed: 1, usage: 2, consentMissing: 3, outputInsideRepo: 4, outputOnOwnerFile: 5} as const

export type Io = {out: (text: string) => void; err: (text: string) => void}

const OVERLAY_PACKAGE_DIR = fileURLToPath(new URL('../../../../packages/overlay', import.meta.url))

const COMMANDS: Record<string, readonly string[]> = {
  export: ['store', 'consent', 'salt', 'out'],
  replay: ['amendments', 'root', 'out'],
  packet: ['amendments', 'out-dir', 'seed'],
  score: ['amendments', 'replays', 'ratings-a', 'ratings-b', 'key', 'runs-dir', 'run-tag'],
}

type Flags = Record<string, string | undefined>

function readFlags(command: string, args: readonly string[]): Flags | null {
  const names = COMMANDS[command] ?? []
  try {
    const parsed = parseArgs({
      args: [...args],
      options: Object.fromEntries(names.map((name) => [name, {type: 'string' as const}])),
      strict: true,
      allowPositionals: false,
    })
    return parsed.values
  } catch {
    return null
  }
}

function usage(io: Io, command: string, missing: string): number {
  io.err(`usage: x03 ${command} ${(COMMANDS[command] ?? []).map((name) => `--${name} <v>`).join(' ')} (${missing})\n`)
  return EXIT.usage
}

type ExportFlags = {store: string; consent: string; salt: string; out: string}

function readExportFlags(flags: Flags): ExportFlags | string {
  const {store, consent, salt, out} = flags
  if (store === undefined || consent === undefined || salt === undefined || out === undefined) {
    return 'needs --store, --consent, --salt, --out'
  }
  if (salt.length < MIN_SALT_LENGTH) return `--salt needs at least ${MIN_SALT_LENGTH} characters`
  if (!existsSync(store) || !statSync(store).isDirectory()) return 'the store is not a directory'
  return {store, consent, salt, out}
}

function describeExport(counts: ExportCounts): string {
  return counts.exported >= PROMPT_EVENTS_MIN
    ? `at least ${PROMPT_EVENTS_MIN} events exported`
    : `UNDECIDED: needs consented store (${counts.exported} of ${PROMPT_EVENTS_MIN} exported)`
}

function runExport(flags: Flags, io: Io, now: Date): number {
  const check = checkConsent(flags.consent, now)
  if (!check.ok) {
    io.err(`consent-missing: ${check.reason}\n`)
    return EXIT.consentMissing
  }
  const given = readExportFlags(flags)
  if (typeof given === 'string') return usage(io, 'export', given)
  if (isInsideGitWorktree(given.out)) {
    io.err('output-inside-repo: --out must be outside every git working tree\n')
    return EXIT.outputInsideRepo
  }
  if (clobbersOwnerFiles(given.out, given.store, given.consent)) {
    io.err('output-on-owner-file: --out must not be, or sit inside, the store or the consent file\n')
    return EXIT.outputOnOwnerFile
  }
  const outcome = exportEvents(openStore(resolve(given.store), check.consent), given.salt)
  if (!writeEvents(given.out, outcome.events)) {
    io.err('output-on-owner-file: --out.partial could not be created exclusively\n')
    return EXIT.outputOnOwnerFile
  }
  io.out(`${JSON.stringify(outcome.counts)}\n`)
  io.err(`${describeExport(outcome.counts)}\n`)
  return EXIT.ok
}

function readJsonLines(file: string): RecordedAmendment[] {
  return readFileSync(file, 'utf8')
    .split('\n')
    .filter((line) => line.trim() !== '')
    .map((line) => RecordedAmendmentSchema.parse(JSON.parse(line)))
}

function groupBySession(amendments: readonly RecordedAmendment[]): Map<string, RecordedAmendment[]> {
  const groups = new Map<string, RecordedAmendment[]>()
  for (const amendment of amendments)
    groups.set(amendment.sessionId, [...(groups.get(amendment.sessionId) ?? []), amendment])
  return groups
}

async function runReplay(flags: Flags, io: Io): Promise<number> {
  const {amendments, root, out} = flags
  if (amendments === undefined || root === undefined || out === undefined)
    return usage(io, 'replay', 'needs --amendments, --root, --out')
  const bin = process.env.NAPL_BIN ?? ''
  if (!existsSync(bin))
    throw new Error(`NAPL_BIN missing: set it to the absolute path of a built napl binary (got ${bin})`)
  const env = {bin, root: resolve(root), overlayPackageDir: OVERLAY_PACKAGE_DIR}
  const replays: SessionReplay[] = []
  for (const [sessionId, entries] of groupBySession(readJsonLines(amendments))) {
    const runs = [1, 2].map((run) => entries.filter((entry) => entry.run === run))
    const first = await replayOnFreshWorkspace(env, `${replays.length}-run1`, runs[0] ?? [])
    const second = await replayOnFreshWorkspace(env, `${replays.length}-run2`, runs[1] ?? [])
    replays.push({sessionId, ...compareReplays(first, second), handChecked: null})
  }
  writeFileSync(resolve(out), `${JSON.stringify(replays, null, 2)}\n`)
  io.out(
    `${JSON.stringify({
      sessions: replays.length,
      handCheck: pickHandChecked(
        replays.map((entry) => entry.sessionId),
        'x03',
      ),
    })}\n`,
  )
  return EXIT.ok
}

function runPacket(flags: Flags, io: Io): number {
  const {amendments, seed} = flags
  const outDir = flags['out-dir']
  if (amendments === undefined || outDir === undefined || seed === undefined)
    return usage(io, 'packet', 'needs --amendments, --out-dir, --seed')
  const built = buildPackets(readJsonLines(amendments), seed)
  mkdirSync(resolve(outDir), {recursive: true})
  writeFileSync(join(resolve(outDir), 'packet-A.json'), `${JSON.stringify(built.packets.A, null, 2)}\n`)
  writeFileSync(join(resolve(outDir), 'packet-B.json'), `${JSON.stringify(built.packets.B, null, 2)}\n`)
  writeFileSync(join(resolve(outDir), 'packet-key.json'), `${JSON.stringify(built.key, null, 2)}\n`)
  io.out(`${JSON.stringify({items: built.packets.A.items.length})}\n`)
  return EXIT.ok
}

const ReplaysSchema = z.array(
  z.strictObject({
    sessionId: z.string(),
    headEqual: z.boolean(),
    specEqual: z.boolean(),
    handChecked: z.boolean().nullable(),
  }),
)

function readJsonFile(file: string): unknown {
  return JSON.parse(readFileSync(file, 'utf8'))
}

function readRatings(flags: Flags) {
  const {key, 'ratings-a': first, 'ratings-b': second} = flags
  if (key === undefined || first === undefined || second === undefined) return null
  return joinRatings(
    PacketKeySchema.parse(readJsonFile(key)),
    RatingsSchema.parse(readJsonFile(first)),
    RatingsSchema.parse(readJsonFile(second)),
  )
}

function runScore(flags: Flags, io: Io, now: Date): number {
  const {amendments, replays} = flags
  const runsDir = flags['runs-dir']
  if (amendments === undefined || replays === undefined || runsDir === undefined)
    return usage(io, 'score', 'needs --amendments, --replays, --runs-dir')
  const score = scoreStageA({
    amendments: readJsonLines(amendments),
    ratings: readRatings(flags),
    replays: ReplaysSchema.parse(readJsonFile(replays)),
  })
  const runId = `${stamp(now)}-${flags['run-tag'] ?? '0.32'}`
  const runDir = join(resolve(runsDir), runId)
  mkdirSync(runDir, {recursive: true})
  writeRunFiles({
    runDir,
    runId,
    window: [now, new Date()],
    command: `x03 score --amendments ${amendments} --replays ${replays}`,
    score,
  })
  const validation = validateRun(runDir)
  io.out(
    `${JSON.stringify(score.predicates)}\nexit ${score.exit}; validate-run ${validation.ok ? 'ok' : validation.errors.join(' | ')}\n`,
  )
  return validation.ok ? EXIT.ok : EXIT.failed
}

export async function runX03(args: readonly string[], io: Io, now: Date = new Date()): Promise<number> {
  const [command, ...rest] = args
  if (command === undefined || COMMANDS[command] === undefined) {
    io.err(`usage: x03 <${Object.keys(COMMANDS).join('|')}> [flags]\n`)
    return EXIT.usage
  }
  const flags = readFlags(command, rest)
  if (flags === null) return usage(io, command, 'unknown or malformed flag')
  if (command === 'export') return runExport(flags, io, now)
  if (command === 'replay') return runReplay(flags, io)
  if (command === 'packet') return runPacket(flags, io)
  return runScore(flags, io, now)
}
