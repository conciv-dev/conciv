import {chmod, rm, writeFile} from 'node:fs/promises'
import {join} from 'node:path'
import {describe, expect} from 'vitest'
import {test, TestLLM} from '@conciv/backend-test-utils'
import {firstRequest, NAPL, openSession, PAGE_SKILL_ID, pageStandIn} from '../utils/engine.js'
import {
  FLIP_ID,
  flipsToVariant,
  RECORDER_ID,
  recorderLike,
  TABS_ID,
  tabsLike,
  unrelatedLike,
} from '../utils/extra-tools.js'
import {HIDE_PASSWORD, HIDE_PRICE} from '../utils/overlay-sources.js'
import {recordingProvider, SHOP_CAPTURE} from '../utils/provider.js'
import {makePlainDirectory, makeWorkspace, writeOverlay} from '../utils/workspace.js'
import variant, {DOCTRINE, defineVariantPlugin} from '../../src/variant.js'
import {VARIANT_TOOL_ALLOWLIST} from '../../src/tool-allowlist.js'

describe('the Variant tool set is an allowlist', () => {
  test('offers exactly the seven allowed tools whatever namespace the others sit in', async ({createEngine}) => {
    const engine = await openSession(createEngine, await makeWorkspace(), [
      pageStandIn,
      recorderLike,
      tabsLike,
      unrelatedLike,
      NAPL,
      variant,
    ])
    const request = await firstRequest(engine)
    const system = request.system.join('\n')

    expect(new Set(request.tools.map((tool) => tool.name))).toEqual(new Set(VARIANT_TOOL_ALLOWLIST))
    expect(request.tools).toHaveLength(VARIANT_TOOL_ALLOWLIST.length)
    expect(system).not.toContain('external_recording_start')
    expect(system).not.toContain('external_page_tabs_close')
    expect(system).not.toContain('external_weather_ping')
    expect(await engine.session.tool(RECORDER_ID).failure({})).toMatchObject({tool: RECORDER_ID})
    expect(await engine.session.tool(TABS_ID).failure({})).toMatchObject({tool: TABS_ID})
  })

  test('leaves the same plugins untouched in a workspace without variant.napl', async ({createEngine}) => {
    const engine = await openSession(createEngine, makePlainDirectory(), [
      pageStandIn,
      recorderLike,
      tabsLike,
      NAPL,
      variant,
    ])
    const system = (await firstRequest(engine)).system.join('\n')

    expect(system).toContain('external_recording_start')
    expect(system).toContain('external_page_tabs_close')
  })

  test('fails the turn closed when a plugin that adds tools is listed after it', async ({createEngine}) => {
    const engine = await createEngine(
      {},
      {plugins: [pageStandIn, NAPL, variant, recorderLike], directory: await makeWorkspace()},
    )

    await expect(engine.session.send('hello')).rejects.toThrow(
      /variant: 1 tools outside the Variant allowlist are still registered \(recording_start\)/,
    )
    expect(await engine.requests()).toEqual([])
  })
})

describe('Variant mode is decided on every turn', () => {
  test('a variant.napl created after boot gives Variant mode on the next turn, and removing it gives it back', async ({
    createEngine,
  }) => {
    const dir = makePlainDirectory()
    const engine = await createEngine({}, {plugins: [pageStandIn, recorderLike, NAPL, variant], directory: dir})
    await writeFile(join(dir, 'variant.napl'), 'Hide the cookie banner.\n')
    await engine.reply(TestLLM.text('one'), TestLLM.text('two'))
    await engine.session.send('first')
    await rm(join(dir, 'variant.napl'))
    await engine.session.send('second')

    const [late, gone] = await engine.requests()
    expect(new Set(late?.tools.map((tool) => tool.name))).toEqual(new Set(VARIANT_TOOL_ALLOWLIST))
    expect(late?.system.join('\n')).not.toContain('external_page_click')
    expect(late?.system.join('\n')).not.toContain('external_recording_start')
    expect(late?.system.join('\n')).not.toContain(`<id>${PAGE_SKILL_ID}</id>`)
    expect(gone?.system.join('\n')).toContain(`<id>${PAGE_SKILL_ID}</id>`)
    expect(gone?.tools.map((tool) => tool.name)).not.toContain('overlay_preview')
    expect(gone?.system.join('\n')).toContain('external_page_click')
    expect(gone?.system.join('\n')).not.toContain('Variant doctrine')
  })

  test("a variant.napl created during a turn gives the doctrine to the turn's next model request", async ({
    createEngine,
  }) => {
    const dir = makePlainDirectory()
    const engine = await createEngine({}, {plugins: [pageStandIn, flipsToVariant(dir), NAPL, variant], directory: dir})
    await engine.reply(TestLLM.toolCall('c1', FLIP_ID, {}), TestLLM.text('done'))
    await engine.session.send('flip it')

    const [before, after] = await engine.requests()
    expect(before?.system.join('\n')).not.toContain(DOCTRINE)
    expect(after?.system.join('\n')).toContain(DOCTRINE)
  })

  test('Variant mode already holds before the first turn', async ({createEngine}) => {
    const engine = await createEngine({}, {plugins: [pageStandIn, NAPL, variant], directory: await makeWorkspace()})

    expect(await engine.session.tool('page_click').failure({})).toMatchObject({tool: 'page_click'})
    expect(await engine.session.tool('overlay_preview').call({attribution: []})).toMatchObject({ok: true})
  })

  test('a variant.napl that never exists keeps the page tools and offers no Variant tool', async ({createEngine}) => {
    const engine = await openSession(createEngine, makePlainDirectory(), [pageStandIn, NAPL, variant])
    const request = await firstRequest(engine)

    expect(request.tools.map((tool) => tool.name)).not.toContain('overlay_preview')
    expect(request.system.join('\n')).toContain('external_page_click')
  })
})

describe('a workspace that cannot be read', () => {
  test.skipIf(process.getuid?.() === 0)(
    'fails the turn closed and offers no page tool when the workspace check raises EACCES',
    async ({createEngine}) => {
      const dir = await makeWorkspace()
      const engine = await createEngine({}, {plugins: [pageStandIn, NAPL, variant], directory: dir})
      await chmod(dir, 0o000)
      try {
        await expect(engine.session.send('hello')).rejects.toThrow(
          /variant: cannot tell whether this is a Variant workspace/,
        )
        expect(await engine.requests()).toEqual([])
        expect(await engine.session.tool('page_click').failure({})).toMatchObject({tool: 'page_click'})
      } finally {
        await chmod(dir, 0o755)
      }
    },
  )
})

describe('the guard feed belongs to the session that captured', () => {
  test('a capture in one session does not reach overlay_preview in another', async ({createEngine}) => {
    const provided = recordingProvider([SHOP_CAPTURE])
    const dir = await makeWorkspace(HIDE_PASSWORD)
    const engine = await openSession(createEngine, dir, [NAPL, defineVariantPlugin({capture: provided.provider})])
    const other = await engine.newSession()

    await engine.session.tool('page_query').call({reason: 'see the page'})
    expect(await engine.session.tool('overlay_preview').call({attribution: []})).toMatchObject({ok: false})
    expect(await other.tool('overlay_preview').call({attribution: []})).toMatchObject({ok: true})

    await writeOverlay(dir, HIDE_PRICE)
    expect(await other.tool('overlay_preview').call({attribution: []})).toMatchObject({sensitiveWarnings: []})
    expect(await engine.session.tool('overlay_preview').call({attribution: []})).toMatchObject({
      sensitiveWarnings: [expect.stringContaining('.price')],
    })
  })

  test('the preview event names the session that previewed', async ({createEngine}) => {
    const engine = await openSession(createEngine, await makeWorkspace(HIDE_PRICE), [NAPL, defineVariantPlugin()])
    const other = await engine.newSession()
    const previewed = await engine.event('rpc.variant.preview', {data: {sessionId: other.id}})

    await other.tool('overlay_preview').call({attribution: []})

    expect((await previewed.arrived).data).toMatchObject({sessionId: other.id})
  })
})

describe('a later capture keeps the earlier session capture', () => {
  test('a second session capturing does not drop the first session capture', async ({createEngine}) => {
    const provided = recordingProvider([SHOP_CAPTURE, SHOP_CAPTURE])
    const engine = await openSession(createEngine, await makeWorkspace(HIDE_PRICE), [
      NAPL,
      defineVariantPlugin({capture: provided.provider}),
    ])
    const other = await engine.newSession()
    await engine.session.tool('page_query').call({reason: 'a'})
    await other.tool('page_query').call({reason: 'b'})
    expect(await engine.session.tool('overlay_preview').call({attribution: []})).toMatchObject({
      sensitiveWarnings: [expect.stringContaining('.price')],
    })
  })
})
