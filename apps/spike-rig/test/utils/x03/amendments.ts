import type {RecordedAmendment} from '../../../src/x03/reconcile.js'

type Spec = {
  order: number
  sentence: string
  decision?: 'keep' | 'supersede'
  supersedes?: string[]
  edit?: string
  session?: string
  run?: number
  proposal?: boolean
}

export function eventId(sessionId: string, order: number): string {
  return `EV-${sessionId}-${order}`
}

export function amendment(spec: Spec): RecordedAmendment {
  const sessionId = spec.session ?? 's1'
  return {
    v: 1,
    eventId: eventId(sessionId, spec.order),
    sessionId,
    run: spec.run ?? 1,
    order: spec.order,
    promptText: `prompt ${spec.order} for ${spec.sentence}`,
    edits: [{file: 'src/a.css', kind: 'edit', before: '.a {}', after: spec.edit ?? `.a { order: ${spec.order}; }`}],
    proposal:
      spec.proposal === false
        ? null
        : {
            decision: spec.decision ?? 'keep',
            supersedes: spec.supersedes ?? [],
            sentence: spec.sentence,
            attribution: [{file: 'src/a.css', lines: [1, 1]}],
          },
    error: spec.proposal === false ? 'the reply holds no JSON object' : null,
  }
}

export function session(sessionId: string, run = 1): RecordedAmendment[] {
  return [
    amendment({session: sessionId, run, order: 0, sentence: 'Hide the cookie banner.'}),
    amendment({session: sessionId, run, order: 1, sentence: 'Make the footer links bigger.'}),
    amendment({
      session: sessionId,
      run,
      order: 2,
      sentence: 'Keep the footer links small.',
      decision: 'supersede',
      supersedes: [eventId(sessionId, 1)],
    }),
  ]
}
