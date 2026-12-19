import {describe} from 'vitest'
import {test} from '@conciv/backend-test-utils'
import designExperimental from '../../src/plugin.js'
import {QueryOutputSchema} from '../../src/tools/design-query.js'

describe('the agent asks the design tools about a page no browser holds', () => {
  const PAGE = {tab: 'corpus', route: '/chal1-figma3'}

  const WHOLE = {model: 'fom', key: '0:0'}

  test('design_get says the page is gone instead of guessing at it, design_check cannot reach a design for a route nothing was paired on, and design_query answers that route with no rows', async ({
    createEngine,
    expect,
  }) => {
    const engine = await createEngine({}, {plugins: [designExperimental]})

    expect(
      await engine.session
        .tool('design_get')
        .failure({design: 'figma3-tagged-nodes', page: PAGE, region: null, document: null}),
    ).toMatchObject({tool: 'design_get', message: `the page ${PAGE.tab} is no longer open`})

    expect(await engine.session.tool('design_check').failure({region: WHOLE, page: PAGE})).toMatchObject({
      tool: 'design_check',
      message: `the design at ${PAGE.route} could not be reached`,
    })

    const queried = QueryOutputSchema.parse(
      await engine.session.tool('design_query').call({
        from: 'edges',
        route: PAGE.route,
        where: null,
        grep: null,
        sort: null,
        limit: null,
        cursor: null,
        revision: null,
      }),
    )
    expect(queried).toEqual({results: [], total: 0, next: null})
  })
})
