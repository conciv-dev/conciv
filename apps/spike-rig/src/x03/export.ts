import {createHash, createHmac} from 'node:crypto'
import {existsSync, mkdirSync, realpathSync, renameSync, writeFileSync} from 'node:fs'
import {dirname, join, parse, resolve} from 'node:path'
import {
  PROMPT_EVENT_TEXT_MAX_BYTES,
  PromptEventCaptureSchema,
  type PromptEventCapture,
} from '@internal/plugin-napl/contracts/prompt-event'
import {readSessions, type PromptRecord, type Store, type StoredSession} from './transcript.js'

export type ExportCounts = {exported: number; skippedOversize: number; skippedNoTranscript: number}

export const MIN_SALT_LENGTH = 16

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
    harness: {id: 'claude', model: (prompt.model ?? 'unknown').replaceAll('@', '-')},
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

export function exportEvents(store: Store, salt: string): ExportOutcome {
  const events: PromptEventCapture[] = []
  const counts: ExportCounts = {exported: 0, skippedOversize: 0, skippedNoTranscript: 0}
  const seen = new Set<string>()
  for (const session of readSessions(store)) {
    for (const prompt of session.prompts) {
      if (seen.has(prompt.uuid)) continue
      seen.add(prompt.uuid)
      const outcome = classify(session, prompt, store.consent.owner, salt)
      if (outcome.kind === 'event') events.push(outcome.event)
      if (outcome.kind === 'oversize') counts.skippedOversize += 1
      if (outcome.kind === 'no-transcript') counts.skippedNoTranscript += 1
    }
  }
  counts.exported = events.length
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

export function writeEvents(out: string, events: readonly PromptEventCapture[]): void {
  const target = resolve(out)
  mkdirSync(dirname(target), {recursive: true})
  const temporary = `${target}.partial`
  writeFileSync(temporary, events.map((event) => `${JSON.stringify(event)}\n`).join(''), {mode: 0o600})
  renameSync(temporary, target)
}
