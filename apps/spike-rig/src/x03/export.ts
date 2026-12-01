import {createHash, createHmac} from 'node:crypto'
import {existsSync, mkdirSync, realpathSync, renameSync, rmSync, writeFileSync} from 'node:fs'
import {dirname, isAbsolute, join, parse, relative, resolve, sep} from 'node:path'
import {
  PROMPT_EVENT_TEXT_MAX_BYTES,
  PromptEventCaptureSchema,
  type PromptEventCapture,
} from '@internal/plugin-napl/contracts/prompt-event'
import {readSessions, type PromptRecord, type Store, type StoredSession} from './transcript.js'

export type ExportCounts = {exported: number; skippedOversize: number; skippedNoTranscript: number}

export const MIN_SALT_LENGTH = 16

const MODEL_ID_SHAPE = /^[A-Za-z0-9._:-]{1,64}$/
const REDACTED_MODEL = 'redacted-model'
const CROCKFORD = '0123456789ABCDEFGHJKMNPQRSTVWXYZ'
const ULID_TIME_CHARS = 10
const ULID_RANDOM_CHARS = 16

function hmacHex(salt: string, value: string): string {
  return createHmac('sha256', salt).update(value).digest('hex')
}

function encodeBase32(value: bigint, length: number): string {
  return Array.from({length}, (_, index) => {
    const shift = BigInt(5 * (length - 1 - index))
    return CROCKFORD.charAt(Number((value >> shift) & 31n))
  }).join('')
}

function makeEventId(createdAtMs: number, salt: string, key: string): string {
  const seed = createHmac('sha256', salt).update(key).digest()
  const random = BigInt(`0x${seed.subarray(0, 10).toString('hex')}`)
  return `${encodeBase32(BigInt(createdAtMs), ULID_TIME_CHARS)}${encodeBase32(random, ULID_RANDOM_CHARS)}`
}

function textSha256(text: string): string {
  return createHash('sha256').update(text, 'utf8').digest('hex')
}

function pseudonymizeModel(model: string | null): string {
  const flattened = (model ?? 'unknown').replaceAll('@', '-')
  return MODEL_ID_SHAPE.test(flattened) ? flattened : REDACTED_MODEL
}

function transcriptRef(prompt: PromptRecord): string {
  return `${prompt.sessionId}#${prompt.uuid}`
}

function isOversize(text: string): boolean {
  return Buffer.byteLength(text, 'utf8') > PROMPT_EVENT_TEXT_MAX_BYTES
}

function buildEvent(session: StoredSession, prompt: PromptRecord, owner: string, salt: string) {
  return PromptEventCaptureSchema.safeParse({
    v: 1,
    id: makeEventId(Date.parse(prompt.timestamp), salt, `${prompt.sessionId}:${prompt.uuid}`),
    kind: 'prompt',
    principalId: hmacHex(salt, owner),
    actor: {kind: 'user'},
    workspaceId: `ws-${hmacHex(salt, session.project).slice(0, 16)}`,
    sessionId: prompt.sessionId,
    createdAt: prompt.timestamp,
    text: prompt.text,
    textSha256: textSha256(prompt.text),
    context: {},
    harness: {id: 'claude', model: pseudonymizeModel(prompt.model)},
    source: {transcriptRef: transcriptRef(prompt)},
  })
}

export type ExportOutcome = {events: PromptEventCapture[]; counts: ExportCounts}

function classify(session: StoredSession, prompt: PromptRecord, owner: string, salt: string) {
  if (!prompt.answered) return {kind: 'no-transcript' as const}
  if (isOversize(prompt.text)) return {kind: 'oversize' as const}
  const built = buildEvent(session, prompt, owner, salt)
  return built.success ? {kind: 'event' as const, event: built.data} : {kind: 'no-transcript' as const}
}

const OUTCOME_RANK = {event: 2, oversize: 1, 'no-transcript': 0} as const

type Outcome = ReturnType<typeof classify>

function pickBetter(held: Outcome | undefined, candidate: Outcome): Outcome {
  return held === undefined || OUTCOME_RANK[candidate.kind] > OUTCOME_RANK[held.kind] ? candidate : held
}

export function exportEvents(store: Store, salt: string): ExportOutcome {
  const byUuid = new Map<string, Outcome>()
  for (const session of readSessions(store)) {
    for (const prompt of session.prompts) {
      byUuid.set(prompt.uuid, pickBetter(byUuid.get(prompt.uuid), classify(session, prompt, store.consent.owner, salt)))
    }
  }
  const outcomes = [...byUuid.values()]
  const events = outcomes.flatMap((outcome) => (outcome.kind === 'event' ? [outcome.event] : []))
  const counts: ExportCounts = {
    exported: events.length,
    skippedOversize: outcomes.filter((outcome) => outcome.kind === 'oversize').length,
    skippedNoTranscript: outcomes.filter((outcome) => outcome.kind === 'no-transcript').length,
  }
  return {events, counts}
}

function nearestExisting(path: string): string {
  const root = parse(path).root
  let current = path
  while (current !== root && !existsSync(current)) current = dirname(current)
  return current
}

export function isInsideGitWorktree(path: string): boolean {
  let current = realpathSync(nearestExisting(resolve(path)))
  const root = parse(current).root
  while (current !== root) {
    if (existsSync(join(current, '.git'))) return true
    current = dirname(current)
  }
  return false
}

function resolveReal(path: string): string {
  const absolute = resolve(path)
  const existing = nearestExisting(absolute)
  return join(realpathSync(existing), relative(existing, absolute))
}

function isWithin(path: string, directory: string): boolean {
  const gap = relative(directory, path)
  return gap === '' || (gap !== '..' && !gap.startsWith(`..${sep}`) && !isAbsolute(gap))
}

export function clobbersOwnerFiles(out: string, store: string, consent: string): boolean {
  const protectedStore = resolveReal(store)
  const protectedConsent = resolveReal(consent)
  return [out, `${out}.partial`].some((candidate) => {
    const target = resolveReal(candidate)
    return isWithin(target, protectedStore) || target === protectedConsent
  })
}

export function writeEvents(out: string, events: readonly PromptEventCapture[]): boolean {
  const target = resolve(out)
  mkdirSync(dirname(target), {recursive: true})
  const temporary = `${target}.partial`
  rmSync(temporary, {force: true})
  try {
    writeFileSync(temporary, events.map((event) => `${JSON.stringify(event)}\n`).join(''), {mode: 0o600, flag: 'wx'})
  } catch {
    return false
  }
  renameSync(temporary, target)
  return true
}
