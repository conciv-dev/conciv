import {describe} from 'vitest'
import {test} from '@conciv/backend-test-utils'

describe('the agent reads a design and the answer names the design source that served it', () => {
  const PLUGIN = '@conciv/plugin-design-experimental'
  const DESIGN = 'https://www.figma.com/design/pricing/Pricing-390?node-id=1-8'
  const PAGE = {tab: 'tab_pricing', route: '/pricing'}
  const PASTED_DESIGN_SOURCE = 'the pasted design'
  const THE_DESIGN_SOURCE = 'the design source'
  const KEY_REFUSED = 'the saved Figma key was refused'
  const UNREACHED_MCP = 'http://127.0.0.1:1/mcp'
  const NOT_A_SAVED_TOKEN = 'placeholder-for-a-token-no-server-will-be-shown'
  const JUST_READ = 0
  const FRAME = {
    nodes: {
      '1:8': {
        document: {
          id: '1:8',
          name: 'Pricing / 390',
          type: 'FRAME',
          absoluteBoundingBox: {x: 0, y: 0, width: 390, height: 600},
        },
      },
    },
  }

  const asked = (document: unknown) => ({design: DESIGN, page: PAGE, region: null, document})

  const servedFresh = {served: {designSource: PASTED_DESIGN_SOURCE, read: 'fresh', age: JUST_READ}}

  test('the cloud design source left out, named without a token, and named at an address nothing answers all answer through the design source behind them, and a design no design source could reach is reported as a refusal with a reason rather than as a design that stated nothing', async ({
    createEngine,
    expect,
  }) => {
    const unasked = await createEngine({plugins: [[PLUGIN, {pageFromStore: true}]]}, {})
    expect(await unasked.session.tool('design_get').call(asked(FRAME))).toMatchObject(servedFresh)

    const untokened = await createEngine({plugins: [[PLUGIN, {pageFromStore: true, figmaMcp: true}]]}, {})
    expect(await untokened.session.tool('design_get').call(asked(FRAME))).toMatchObject(servedFresh)

    const unanswered = await createEngine(
      {plugins: [[PLUGIN, {pageFromStore: true, figmaMcp: true, figmaMcpUrl: UNREACHED_MCP}]]},
      {env: {FIGMA_MCP_TOKEN: NOT_A_SAVED_TOKEN}},
    )
    expect(await unanswered.session.tool('design_get').call(asked(FRAME))).toMatchObject(servedFresh)

    expect(await unanswered.session.tool('design_get').call(asked(null))).toMatchObject({
      served: null,
      unreached: [{designSource: THE_DESIGN_SOURCE, reason: KEY_REFUSED}],
    })
  })
})
