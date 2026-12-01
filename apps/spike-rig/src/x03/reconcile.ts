import {isAbsolute, relative} from 'node:path'
import type {PromptEventCapture} from '@internal/plugin-napl/contracts/prompt-event'
import {LinePairSchema} from '@internal/plugin-napl/contracts/tools'
import {z} from 'zod'
import {resolvePrompt, type FileEdit, type StoredSession} from './transcript.js'

const ProposalSchema = z
  .strictObject({
    decision: z.enum(['keep', 'supersede']),
    supersedes: z.array(z.string().min(1)),
    sentence: z.string().trim().min(1).max(600),
    attribution: z.array(z.strictObject({file: z.string().min(1), lines: LinePairSchema})).min(1),
  })
  .refine((proposal) => (proposal.decision === 'keep') === (proposal.supersedes.length === 0), {
    message: 'supersedes is empty exactly when the decision is keep',
  })

export type Proposal = z.infer<typeof ProposalSchema>

export const RecordedAmendmentSchema = z.strictObject({
  v: z.literal(1),
  eventId: z.string().min(1),
  sessionId: z.string().min(1),
  run: z.number().int().min(1),
  order: z.number().int().min(0),
  promptText: z.string(),
  edits: z.array(
    z.strictObject({
      file: z.string(),
      kind: z.enum(['edit', 'write']),
      before: z.string().nullable(),
      after: z.string(),
    }),
  ),
  proposal: ProposalSchema.nullable(),
  error: z.string().nullable(),
})

export type RecordedAmendment = z.infer<typeof RecordedAmendmentSchema>

export type Ask = (request: string) => Promise<string>

export type LiveSentence = {id: string; sentence: string}

const OUTSIDE = '<outside-project>'

function relativeEditFile(file: string, cwd: string | null): string {
  if (!isAbsolute(file)) return file
  const inside = cwd === null ? null : relative(cwd, file)
  if (inside !== null && inside !== '' && !inside.startsWith('..') && !isAbsolute(inside)) return inside
  return `${OUTSIDE}/${file.split('/').at(-1) ?? 'file'}`
}

export function renderEdits(edits: readonly FileEdit[]): string {
  if (edits.length === 0) return '(no file edits)'
  return edits
    .map((edit) =>
      edit.kind === 'write'
        ? `--- ${edit.file} (written whole)\n${edit.after}`
        : `--- ${edit.file}\n- ${edit.before ?? ''}\n+ ${edit.after}`,
    )
    .join('\n')
}

function buildReconcileRequest(promptText: string, edits: readonly FileEdit[], live: readonly LiveSentence[]): string {
  const spec =
    live.length === 0 ? '(the spec is empty)' : live.map((entry) => `[${entry.id}] ${entry.sentence}`).join('\n')
  return [
    'You maintain a living spec of a project. Reply with one JSON object and nothing else:',
    '{"decision":"keep"|"supersede","supersedes":[ids of earlier sentences this replaces, empty for keep],"sentence":"one spec sentence","attribution":[{"file":"relative path","lines":[first,last]}]}',
    'Current spec:',
    spec,
    'The user asked:',
    promptText,
    'The code changed like this:',
    renderEdits(edits),
  ].join('\n')
}

function firstObject(text: string): string | null {
  const start = text.indexOf('{')
  const end = text.lastIndexOf('}')
  return start < 0 || end < start ? null : text.slice(start, end + 1)
}

export type ParsedProposal = {proposal: Proposal; error: null} | {proposal: null; error: string}

export function parseProposal(reply: string, live: readonly LiveSentence[]): ParsedProposal {
  const body = firstObject(reply)
  if (body === null) return {proposal: null, error: 'the reply holds no JSON object'}
  try {
    const parsed = ProposalSchema.safeParse(JSON.parse(body))
    if (!parsed.success) return {proposal: null, error: parsed.error.issues.map((issue) => issue.message).join('; ')}
    const unknown = parsed.data.supersedes.filter((id) => !live.some((entry) => entry.id === id))
    if (unknown.length > 0) return {proposal: null, error: `supersedes unknown ids: ${unknown.join(', ')}`}
    return {proposal: parsed.data, error: null}
  } catch {
    return {proposal: null, error: 'the reply JSON does not parse'}
  }
}

export function foldLive(live: readonly LiveSentence[], eventId: string, proposal: Proposal): LiveSentence[] {
  const sentence = proposal.sentence.replaceAll(/\s+/g, ' ').trim()
  const kept = live.filter((entry) => !proposal.supersedes.includes(entry.id) && entry.sentence !== sentence)
  return [...kept, {id: eventId, sentence}]
}

type ReconcileRun = {events: readonly PromptEventCapture[]; sessions: readonly StoredSession[]; ask: Ask; run: number}

async function reconcileOne(
  run: ReconcileRun,
  event: PromptEventCapture,
  order: number,
  live: readonly LiveSentence[],
): Promise<RecordedAmendment> {
  const prompt = resolvePrompt(run.sessions, event.source.transcriptRef)
  const base = {v: 1 as const, eventId: event.id, sessionId: event.sessionId, run: run.run, order}
  if (prompt === null) {
    return {
      ...base,
      promptText: event.text,
      edits: [],
      proposal: null,
      error: 'the transcript reference does not resolve',
    }
  }
  const edits = prompt.edits.map((edit) => ({...edit, file: relativeEditFile(edit.file, prompt.cwd)}))
  const reply = await run.ask(buildReconcileRequest(event.text, edits, live))
  const parsed = parseProposal(reply, live)
  return {...base, promptText: event.text, edits, proposal: parsed.proposal, error: parsed.error}
}

export async function reconcileSession(run: ReconcileRun): Promise<RecordedAmendment[]> {
  const recorded: RecordedAmendment[] = []
  let live: LiveSentence[] = []
  for (const [order, event] of run.events.entries()) {
    const amendment = await reconcileOne(run, event, order, live)
    recorded.push(amendment)
    if (amendment.proposal !== null) live = foldLive(live, event.id, amendment.proposal)
  }
  return recorded
}
