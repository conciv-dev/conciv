import {z} from 'zod'

const Held = z.object({id: z.string(), message: z.string()})
const Sent = Held.extend({messageId: z.string(), runId: z.string()})

export const HandoffSchema = z.discriminatedUnion('phase', [
  Held.extend({phase: z.enum(['uploading', 'ready', 'returning'])}),
  Sent.extend({phase: z.enum(['sending', 'checking'])}),
])

export type Handoff = z.infer<typeof HandoffSchema> | null

type Input =
  | {type: 'hold' | 'prepare'; id: string; message: string}
  | {type: 'send'; id: string; messageId: string; runId: string}
  | {type: 'received'; messageId: string; runId: string}
  | {type: 'check' | 'release' | 'return' | 'reopen'; id: string}
  | {type: 'history'; id: string; result: 'found' | 'missing' | 'pending'}

function afterSend(input: Input, previous: Extract<Handoff, {runId: string}>): Handoff {
  switch (input.type) {
    case 'received':
      return previous.runId === input.runId && previous.messageId === input.messageId ? null : previous
    case 'reopen':
    case 'check':
      return {...previous, phase: 'checking'}
    case 'history':
      if (previous.phase !== 'checking' || input.result === 'pending') return previous
      return input.result === 'found' ? null : {phase: 'returning', id: previous.id, message: previous.message}
    default:
      return previous
  }
}

export function transitionHandoff(input: Input, previous: Handoff): Handoff {
  if (input.type === 'hold') return previous ?? {phase: 'uploading', id: input.id, message: input.message}
  if (!previous || ('id' in input && previous.id !== input.id)) return previous
  if ('runId' in previous) return afterSend(input, previous)
  switch (input.type) {
    case 'release':
      return null
    case 'return':
    case 'reopen':
      return {...previous, phase: 'returning'}
    case 'prepare':
      return previous.phase === 'uploading' ? {...previous, phase: 'ready', message: input.message} : previous
    case 'send':
      return previous.phase === 'ready'
        ? {...previous, phase: 'sending', messageId: input.messageId, runId: input.runId}
        : previous
    default:
      return previous
  }
}
