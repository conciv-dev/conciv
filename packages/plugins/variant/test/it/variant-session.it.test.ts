import {describe, expect} from 'vitest'
import {test} from '@conciv/backend-test-utils'
import {firstRequest, NAPL, openSession, PAGE_SKILL_ID, PAGE_TOOL_IDS, pageStandIn} from '../utils/engine.js'
import {FOUR_TOOLS, KEEP_INPUT} from '../utils/inputs.js'
import {makePlainDirectory, makeWorkspace} from '../utils/workspace.js'
import variant, {DOCTRINE, DOCTRINE_VERSION} from '../../src/variant.js'

describe('a session in a Variant workspace', () => {
  test('offers the four tools and the doctrine, and no page tool, page skill or keep tool', async ({createEngine}) => {
    const engine = await openSession(createEngine, await makeWorkspace(), [pageStandIn, NAPL, variant])
    const request = await firstRequest(engine)
    const system = request.system.join('\n')
    const offered = request.tools.map((tool) => tool.name).toSorted()

    expect(offered).toEqual(['discover_tools', 'execute_typescript', 'skill', 'wait_jobs', ...FOUR_TOOLS].toSorted())
    expect(offered.some((name) => name.includes('keep'))).toBe(false)
    expect(system).toContain(DOCTRINE)
    expect(system).toContain(`# Variant doctrine ${DOCTRINE_VERSION}`)
    expect(system).not.toContain('external_page_')
    expect(system).not.toContain(`<id>${PAGE_SKILL_ID}</id>`)
    const failure = await engine.session.tool('page_click').failure({})
    expect(failure).toMatchObject({tool: 'page_click', message: expect.stringContaining('page_click')})
    expect(
      PAGE_TOOL_IDS.filter((id) => id !== 'page_query').filter((id) => offered.includes(id) || system.includes(id)),
    ).toEqual([])
    expect(system).not.toContain('external_page_query')
    expect(await engine.session.tool('page_query').call({reason: 'see the page'})).toEqual({declined: true})
    expect(request.tools.find((tool) => tool.name === 'page_query')).toMatchObject({
      description: expect.stringContaining('sanitised capture'),
      inputSchema: {required: ['reason']},
    })
  })

  test('leaves a workspace without variant.napl as it was', async ({createEngine}) => {
    const engine = await openSession(createEngine, makePlainDirectory(), [pageStandIn, NAPL, variant])
    const request = await firstRequest(engine)
    const system = request.system.join('\n')

    expect(request.tools.map((tool) => tool.name)).not.toContain('overlay_preview')
    expect(request.tools.map((tool) => tool.name)).not.toContain('page_query')
    expect(system).toContain('external_page_click')
    expect(system).toContain(`<id>${PAGE_SKILL_ID}</id>`)
    expect(system).not.toContain('Variant doctrine')
    expect(await engine.rpc.call('variant', 'keep', KEEP_INPUT)).toEqual({
      outcome: 'refused',
      refusal: 'receipt-missing',
    })
  })

  test('fails the first turn when the page plugin is listed after it, and the model sees nothing', async ({
    createEngine,
  }) => {
    const engine = await createEngine({}, {plugins: [variant, pageStandIn], directory: await makeWorkspace()})

    await expect(engine.session.send('hello')).rejects.toThrow(
      /variant: \d+ tools outside the Variant allowlist are still registered \(page_\w+\); list the variant plugin after the plugins that add tools/,
    )
    expect(await engine.requests()).toEqual([])
  })
})
