import {describe, expect} from 'vitest'
import {test, TestLLM} from '@conciv/backend-test-utils'
import {parseProposal, reconcileSession} from '../../../src/x03/reconcile.js'
import {askThroughEngine} from '../../utils/x03/engine-ask.js'
import {fixtureExport} from '../../utils/x03/fixture-events.js'

describe('the post-hoc reconcile call through the engine', () => {
  test('each prompt event is sent to the model with its diff and the spec so far, and every reply is recorded', async ({
    createEngine,
  }) => {
    const {events, sessions} = fixtureExport()
    const shop = events.filter((event) => event.sessionId === '11111111-1111-4111-8111-111111111111')
    const proposal = (sentence: string, decision: 'keep' | 'supersede' = 'keep', supersedes: string[] = []) =>
      JSON.stringify({decision, supersedes, sentence, attribution: [{file: 'src/banner.css', lines: [1, 1]}]})
    const engine = await createEngine({}, {})
    await engine.reply(
      TestLLM.text(proposal('Hide the cookie banner.')),
      TestLLM.text(proposal('Make the footer links bigger.')),
      TestLLM.text(`Here you go:\n${proposal('Keep the footer links small.', 'supersede', [shop[1]?.id ?? ''])}`),
    )

    const recorded = await reconcileSession({events: shop, sessions, ask: askThroughEngine(engine), run: 1})

    expect(recorded.map((entry) => [entry.order, entry.error, entry.proposal?.decision])).toEqual([
      [0, null, 'keep'],
      [1, null, 'keep'],
      [2, null, 'supersede'],
    ])
    const requests = await engine.requests()
    const first = JSON.stringify(requests[0]?.messages)
    const last = JSON.stringify(requests[2]?.messages)
    expect(first).toContain('Hide the cookie banner on the shop page')
    expect(first).toContain('.banner { display: none; }')
    expect(first).toContain('(the spec is empty)')
    expect(last).toContain(`[${shop[1]?.id}] Make the footer links bigger.`)
    expect(first.split('The code changed like this:')[1]).not.toContain('/home/')
    expect(last).not.toContain('Hide the cookie banner on the shop page')
    expect(requests).toHaveLength(3)
    expect(recorded.flatMap((entry) => entry.edits.map((edit) => edit.file))).toEqual([
      'src/banner.css',
      'src/footer.css',
      'src/footer.css',
      'src/footer.css',
    ])
    expect(recorded[0]?.edits).toEqual([
      {
        file: 'src/banner.css',
        kind: 'edit',
        before: '.banner { display: block; }',
        after: '.banner { display: none; }',
      },
    ])
  })

  test.for<[string, string, string]>([
    ['a reply without JSON', 'I cannot decide', 'the reply holds no JSON object'],
    ['JSON that does not parse', '{"decision": "keep",}', 'does not parse'],
    [
      'a keep that supersedes',
      '{"decision":"keep","supersedes":["x"],"sentence":"s","attribution":[{"file":"a","lines":[1,1]}]}',
      'exactly when',
    ],
    [
      'a supersede of an unknown id',
      '{"decision":"supersede","supersedes":["nope"],"sentence":"s","attribution":[{"file":"a","lines":[1,1]}]}',
      'unknown ids: nope',
    ],
    [
      'an attribution with reversed lines',
      '{"decision":"keep","supersedes":[],"sentence":"s","attribution":[{"file":"a","lines":[3,1]}]}',
      'start <= end',
    ],
  ])('%s is recorded as an error, not a proposal', ([, reply, message]) => {
    const parsed = parseProposal(reply, [{id: 'live-1', sentence: 'x'}])
    expect(parsed.proposal).toBeNull()
    expect(parsed.error).toContain(message)
  })
})
