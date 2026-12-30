import {Effect, Result} from 'effect'
import {describe, expect, it} from 'vitest'
import {SessionId} from '@conciv/types/chat-types'
import type {DesignRef} from '../../src/tools/schemas.js'
import {documentsOfTheCall, framedAs, type HeldDocuments, makeHeldDocuments} from '../../src/tools/held-documents.js'

describe('the design document a run holds', () => {
  const DESKTOP: DesignRef = {file: 'OeGlUQ32uOTCQS1uxqMzTL', node: '2683:1803'}
  const MOBILE: DesignRef = {file: 'OeGlUQ32uOTCQS1uxqMzTL', node: '2683:1802'}
  const UNHELD: DesignRef = {file: 'OeGlUQ32uOTCQS1uxqMzTL', node: '2683:9999'}
  const ONE_RUN = SessionId.parse('ses_one_run')
  const ANOTHER_RUN = SessionId.parse('ses_another_run')
  const desktop = ['<symbol id="2683:1803" />']
  const mobile = ['<symbol id="2683:1802" />']

  const asked = (input: {
    readonly documents: HeldDocuments
    readonly session: SessionId
    readonly designs: readonly DesignRef[]
    readonly document: unknown
    readonly recall: boolean
  }) =>
    Effect.map(Effect.result(documentsOfTheCall(input)), (answered) =>
      Result.isFailure(answered)
        ? {refused: answered.failure.message}
        : Object.fromEntries([...answered.success].map(([frame, document]) => [frame, document])),
    )

  it('holds what each call of a run hands it, per frame, and reads it back to the calls of that run alone', async () => {
    const steps = await Effect.runPromise(
      Effect.gen(function* () {
        const documents = yield* makeHeldDocuments()
        const call = (input: Omit<Parameters<typeof asked>[0], 'documents'>) => asked({documents, ...input})
        return {
          handedDesktop: yield* call({session: ONE_RUN, designs: [DESKTOP], document: desktop, recall: false}),
          handedMobile: yield* call({session: ONE_RUN, designs: [MOBILE], document: mobile, recall: false}),
          recalledBoth: yield* call({session: ONE_RUN, designs: [DESKTOP, MOBILE], document: null, recall: true}),
          recalledUnheld: yield* call({session: ONE_RUN, designs: [DESKTOP, UNHELD], document: null, recall: true}),
          askedNeither: yield* call({session: ONE_RUN, designs: [DESKTOP], document: null, recall: false}),
          anotherRun: yield* call({session: ANOTHER_RUN, designs: [DESKTOP], document: null, recall: true}),
        }
      }),
    )

    expect(steps.handedDesktop, 'a call that hands a document in is answered from it').toEqual({
      [framedAs(DESKTOP)]: desktop,
    })

    expect(
      steps.recalledBoth,
      'two frames handed in one call at a time are held one document per frame, so a later call over both reads each frame from its own',
    ).toEqual({[framedAs(DESKTOP)]: desktop, [framedAs(MOBILE)]: mobile})

    expect(
      steps.recalledUnheld,
      'a frame the run was never given a document for is absent rather than read from the document of another frame, and the call still reads the frames the run does hold',
    ).toEqual({[framedAs(DESKTOP)]: desktop})

    expect(
      steps.askedNeither,
      'a call that hands nothing in and asks for nothing held reads no document at all, which is the configured design source answering as it always did',
    ).toEqual({})

    expect(
      steps.anotherRun,
      'the hold belongs to the run that was given the document, so another run asking for it is refused and told what to pass rather than answered from a document it never gave',
    ).toEqual({
      refused: `the call asked for the design document this run holds for ${framedAs(DESKTOP)} and it holds none`,
    })
  })
})
