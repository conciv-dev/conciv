import {createHash} from 'node:crypto'
import {describe, expect} from 'vitest'
import {test, TestLLM} from '@conciv/backend-test-utils'
import {NAPL, openSession} from '../utils/engine.js'
import {ATTRIBUTION, KEEP_INPUT, REVERSED_ATTRIBUTION} from '../utils/inputs.js'
import {
  HIDE_BANNER,
  HIDE_BANNER_CANONICAL,
  HIDE_BANNER_HASH,
  HIDE_NAV,
  HIDE_PASSWORD,
  HIDE_PRICE,
  INVALID_SOURCES,
  SCRIPT_INSERT,
} from '../utils/overlay-sources.js'
import {recordingProvider, SHOP_CAPTURE} from '../utils/provider.js'
import {makeWorkspace, writeOverlay} from '../utils/workspace.js'
import {defineVariantPlugin} from '../../src/variant.js'
import {OverlayPreviewOutputSchema} from '../../src/contracts/tools.js'

describe('overlay_preview', () => {
  test('answers a model that writes a bad overlay, then a good one, and the Keep path stays closed', async ({
    createEngine,
  }) => {
    const dir = await makeWorkspace(SCRIPT_INSERT)
    const engine = await openSession(createEngine, dir, [NAPL, defineVariantPlugin()])
    const previewed = await engine.event('rpc.variant.preview')
    await engine.reply(
      TestLLM.toolCall('c1', 'overlay_preview', {attribution: [ATTRIBUTION]}),
      TestLLM.text('The overlay needs a fix'),
    )
    await engine.session.send('Hide the cookie banner')
    const answer = JSON.stringify((await engine.requests()).at(-1)?.messages)
    expect(answer).toContain('overlay.ops[0].html')
    expect(answer).toContain('is not an allowed tag')

    await writeOverlay(dir, HIDE_BANNER)
    expect(createHash('sha256').update(HIDE_BANNER_CANONICAL).digest('hex')).toBe(HIDE_BANNER_HASH)
    expect(await engine.session.tool('overlay_preview').call({attribution: [ATTRIBUTION]})).toEqual({
      ok: true,
      overlayHash: HIDE_BANNER_HASH,
      a11yWarnings: [],
      sensitiveWarnings: [],
    })
    expect((await previewed.arrived).data).toMatchObject({
      overlay: {v: 1, ops: [{id: 'hide-banner', kind: 'hide', target: {css: '#cookie-banner'}}]},
      warnings: {a11y: [], sensitive: []},
    })

    await writeOverlay(dir, HIDE_NAV)
    expect(await engine.session.tool('overlay_preview').call({attribution: []})).toMatchObject({
      ok: true,
      a11yWarnings: [expect.stringContaining('navigation')],
    })
    expect(await engine.rpc.call('variant', 'keep', KEEP_INPUT)).toEqual({
      outcome: 'refused',
      refusal: 'receipt-missing',
    })
    expect(await engine.rpc.failure('variant', 'keep', {...KEEP_INPUT, keepReceipt: ''})).toMatchObject({
      type: 'rpc.invalid_input',
    })
  })

  test.for([
    ['a missing field', {...KEEP_INPUT, keepReceipt: undefined}],
    ['a bad overlay sha', {...KEEP_INPUT, overlayHash: 'not-a-sha'}],
    ['a bad spec sha', {...KEEP_INPUT, specSha256: 'not-a-sha'}],
  ] as const)('rejects variant.keep with %s', async ([, input], {createEngine}) => {
    const engine = await openSession(createEngine, await makeWorkspace(), [NAPL, defineVariantPlugin()])
    expect(await engine.rpc.failure('variant', 'keep', input)).toMatchObject({type: 'rpc.invalid_input'})
  })

  test.for(INVALID_SOURCES)(
    'reports %s as errors with a path and a message',
    async ([, source, path], {createEngine}) => {
      const engine = await openSession(createEngine, await makeWorkspace(source), [NAPL, defineVariantPlugin()])
      const result = OverlayPreviewOutputSchema.parse(
        await engine.session.tool('overlay_preview').call({attribution: []}),
      )

      expect(result.ok).toBe(false)
      expect(result.errors?.map((error) => error.path)).toContainEqual(expect.stringContaining(path))
      expect(result.errors?.every((error) => error.path !== '' && error.message !== '')).toBe(true)
      expect(result.overlayHash).toBeUndefined()
    },
  )
})

describe('page_query', () => {
  test('asks the injected provider, declines when it does, refuses a bad capture and feeds the guard', async ({
    createEngine,
  }) => {
    const provided = recordingProvider([SHOP_CAPTURE, undefined, {...SHOP_CAPTURE, siteKey: 'Not A Host'}])
    const dir = await makeWorkspace(HIDE_PASSWORD)
    const engine = await openSession(createEngine, dir, [NAPL, defineVariantPlugin({capture: provided.provider})])
    const query = engine.session.tool('page_query')
    const preview = engine.session.tool('overlay_preview')

    expect(await preview.call({attribution: []})).toMatchObject({ok: true})
    expect(await query.call({anchor: {css: '#cookie-banner'}, reason: 'find the banner'})).toEqual({
      capture: SHOP_CAPTURE,
    })
    expect(provided.requests).toEqual([
      {anchor: {css: '#cookie-banner'}, reason: 'find the banner', sessionId: engine.session.id},
    ])
    expect(await preview.call({attribution: []})).toMatchObject({
      ok: false,
      errors: [{path: 'overlay.ops[0].target', message: expect.stringContaining('input[type=password]')}],
    })
    await writeOverlay(dir, HIDE_PRICE)
    expect(await preview.call({attribution: []})).toMatchObject({
      ok: true,
      sensitiveWarnings: [expect.stringContaining('.price')],
    })

    expect(await query.call({reason: 'look again'})).toEqual({declined: true})
    expect(await query.failure({reason: 'and again'})).toMatchObject({
      tool: 'page_query',
      message: expect.stringContaining('invalid capture'),
    })
    expect(provided.requests.map((request) => request.reason)).toEqual(['find the banner', 'look again', 'and again'])
  })
})

describe('the tool inputs are the section 1 schemas', () => {
  test.for<[string, Record<string, unknown>]>([
    ['overlay_preview', {}],
    ['overlay_preview', {attribution: [REVERSED_ATTRIBUTION]}],
    ['overlay_preview', {attribution: [{...ATTRIBUTION, direction: 'code_to_prompt'}]}],
    ['overlay_preview', {attribution: [], extra: true}],
    ['page_query', {}],
    ['page_query', {reason: ''}],
    ['page_query', {reason: 'x', anchor: {}}],
    ['page_query', {reason: 'x', anchor: {css: 'a', alt: ['b', 'c', 'd', 'e']}}],
    ['page_query', {reason: 'x', extra: 1}],
  ])('rejects %s with %j before the handler runs', async ([tool, input], {createEngine}) => {
    const provided = recordingProvider([SHOP_CAPTURE])
    const dir = await makeWorkspace(HIDE_BANNER)
    const engine = await openSession(createEngine, dir, [NAPL, defineVariantPlugin({capture: provided.provider})])

    expect(await engine.session.tool(tool).failure(input)).toMatchObject({tool})
    expect(provided.requests).toEqual([])
  })
})
