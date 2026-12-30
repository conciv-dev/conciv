import {Effect, Ref} from 'effect'
import type {DesignRef, Pasted} from './schemas.js'
import type {CallerSession} from '../services/session.js'
import {type DesignError, designErrors} from '../errors/errors.js'

export const framedAs = (ref: DesignRef): string => `${ref.file}|${ref.node}`

const heldAs = (session: CallerSession, ref: DesignRef): string => `${session}|${framedAs(ref)}`

export const noDocuments = (): ReadonlyMap<string, Pasted> => new Map()

const NOTHING_HELD = 0

const NOTHING_NAMED = 0

const NO_FRAME_NAMED = 'no design frame this call names'

type Framed = {readonly session: CallerSession; readonly designs: readonly DesignRef[]}

export type HeldDocuments = {
  readonly hold: (input: Framed & {readonly document: Pasted}) => Effect.Effect<void>
  readonly held: (input: Framed) => Effect.Effect<ReadonlyMap<string, Pasted>>
}

export const makeHeldDocuments = (): Effect.Effect<HeldDocuments> =>
  Effect.map(Ref.make<ReadonlyMap<string, Pasted>>(new Map()), (kept) => ({
    hold: (input) =>
      Ref.update(kept, (map) => {
        const holding = new Map(map)
        for (const ref of input.designs) holding.set(heldAs(input.session, ref), input.document)
        return holding
      }),
    held: (input) =>
      Effect.map(
        Ref.get(kept),
        (map) =>
          new Map(
            input.designs.flatMap((ref) => {
              const document = map.get(heldAs(input.session, ref))
              return document === undefined ? [] : [[framedAs(ref), document] as const]
            }),
          ),
      ),
  }))

export const documentsOfTheCall = (input: {
  readonly documents: HeldDocuments
  readonly session: CallerSession
  readonly designs: readonly DesignRef[]
  readonly document: Pasted | null
  readonly recall: boolean
}): Effect.Effect<ReadonlyMap<string, Pasted>, DesignError> =>
  Effect.gen(function* () {
    const {designs, document, session} = input
    if (document !== null && document !== undefined) {
      yield* input.documents.hold({session, designs, document})
      return new Map(designs.map((ref) => [framedAs(ref), document]))
    }
    if (!input.recall) return noDocuments()
    const held = yield* input.documents.held({session, designs})
    if (held.size === NOTHING_HELD)
      return yield* Effect.fail(
        designErrors.DOCUMENT_UNHELD({
          frames: designs.length === NOTHING_NAMED ? NO_FRAME_NAMED : designs.map(framedAs).join(', '),
        }),
      )
    return held
  })
