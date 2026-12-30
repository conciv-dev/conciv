import {describe} from 'vitest'
import {readFile} from 'node:fs/promises'
import {test} from '@conciv/backend-test-utils'

describe('a run holds the design document it was given', () => {
  const PLUGIN = '@conciv/plugin-design-experimental'
  const PAGE = {tab: 'tab_playground', route: '/playground'}
  const AGENT_DESIGN_SOURCE = 'the Figma MCP the agent holds'
  const THE_DESIGN_SOURCE = 'the design source'
  const KEY_REFUSED = 'the saved Figma key was refused'
  const HOLDS_NONE = 'and it holds none'

  type Handed = {
    readonly file: string
    readonly coded: string
    readonly metadata: string
    readonly context: string
    readonly variables: string
  }

  const handedIn = async (): Promise<Handed> =>
    JSON.parse(await readFile(new URL('../fixtures/figma-mcp/handed-in.json', import.meta.url), 'utf8')) as Handed

  const readDesign = (handed: Handed) =>
    `https://www.figma.com/design/${handed.file}/Playground?node-id=${handed.coded.replace(':', '-')}`

  type Checked = {
    readonly served: unknown
    readonly unread: unknown
    readonly departures: unknown
    readonly addressed: unknown
    readonly unpaired: unknown
    readonly intervals: unknown
    readonly region: unknown
  }

  const readDesignSide = (answered: Checked) => ({
    served: answered.served,
    unread: answered.unread,
    departures: answered.departures,
    addressed: answered.addressed,
    unpaired: answered.unpaired,
    intervals: answered.intervals,
    region: answered.region,
  })

  test('a later call of the same run reads the document it was given and answers what re-sending it answers, and a run that was given none is refused rather than answered from another source', async ({
    createEngine,
    expect,
  }) => {
    const handed = await handedIn()
    const design = readDesign(handed)
    const answers = [handed.metadata, handed.context, handed.variables]
    const region = {model: 'fom', key: handed.coded}
    const engine = await createEngine({plugins: [[PLUGIN, {pageFromStore: true}]]}, {})
    const get = (args: Record<string, unknown>) =>
      engine.session.tool('design_get').call({design, page: PAGE, region: null, ...args}) as Promise<
        Record<string, unknown>
      >
    const check = (args: Record<string, unknown>) =>
      engine.session.tool('design_check').call({page: PAGE, region, limit: null, ...args}) as Promise<Checked>
    const stated = (args: Record<string, unknown>) =>
      engine.session.tool('design_query').call({from: 'stated', design, limit: 50, ...args}) as Promise<
        Record<string, unknown> & {readonly results: readonly unknown[]}
      >

    const sentToStated = await stated({document: answers})

    expect(
      sentToStated.results.length,
      'the document states nodes of its own, which are the rows the two readings of it are compared on',
    ).toBeGreaterThan(0)

    expect(
      await stated({recall: true}),
      'what the design states is read from the document the run holds, row for row, as it is from the document re-sent',
    ).toEqual(sentToStated)

    const sentToGet = await get({document: answers})

    expect(
      sentToGet,
      'the answers handed in are read as the design source of this call',
    ).toMatchObject({served: [{designSource: AGENT_DESIGN_SOURCE, read: 'fresh'}]})

    expect(
      await get({recall: true}),
      'a later call of the run that hands in no document at all and asks for the one it holds answers the same design, field for field',
    ).toEqual(sentToGet)

    expect(
      await get({document: null}),
      'a call that hands in nothing and asks for nothing held reads the configured design source exactly as it did before a document was ever held, so document: null still means that source and never the document the run holds',
    ).toMatchObject({served: [], unreached: [{designSource: THE_DESIGN_SOURCE, reason: KEY_REFUSED}]})

    const sentToCheck = await check({document: answers})

    expect(
      readDesignSide(await check({recall: true})),
      'a check reads the design of its region from the document the run holds, and answers the same rows about it',
    ).toEqual(readDesignSide(sentToCheck))
    expect(sentToCheck.served, 'and names the source that document came from, not the configured one').toMatchObject([
      {designSource: AGENT_DESIGN_SOURCE},
    ])

    const another = await engine.newSession('another run')

    expect(
      await another.tool('design_get').failure({design, page: PAGE, region: null, recall: true}),
      'the hold belongs to the run that was given the document, so another run asking for it is refused and told what to pass',
    ).toMatchObject({message: expect.stringContaining(HOLDS_NONE)})
  })

  test('a three-round build sends the document once instead of once per call', async ({createEngine, expect}) => {
    const handed = await handedIn()
    const design = readDesign(handed)
    const answers = [handed.metadata, handed.context, handed.variables]
    const region = {model: 'fom', key: handed.coded}
    const engine = await createEngine({plugins: [[PLUGIN, {pageFromStore: true}]]}, {})

    const build = async (states: (call: number) => Record<string, unknown>) => {
      const sent: number[] = []
      const call = async (tool: string, args: Record<string, unknown>) => {
        sent.push(JSON.stringify(args).length)
        await engine.session.tool(tool).call(args)
      }
      for (const round of [1, 2, 3]) {
        if (round < 3) await call('design_get', {design, page: PAGE, region: null, ...states(sent.length)})
        await call('design_query', {from: 'stated', design, limit: 50, ...states(sent.length)})
        await call('design_check', {page: PAGE, region, limit: null, ...states(sent.length)})
        await call('design_check', {page: PAGE, region, limit: null, ...states(sent.length)})
      }
      return {sent, total: sent.reduce((all, one) => all + one, 0)}
    }

    const FIRST_CALL = 0
    const resent = await build(() => ({document: answers}))
    const recalled = await build((call) => (call === FIRST_CALL ? {document: answers} : {recall: true}))

    expect(resent.sent.length, 'the CTA run made eleven calls and each of them carried the whole document').toBe(11)
    expect(
      recalled.total,
      'the same eleven calls send the document once instead, which is a fraction of what re-sending it costs',
    ).toBeLessThan(resent.total / 5)
    expect(
      Math.max(...recalled.sent.slice(1)),
      'and every call after the first carries no document at all, so what it sends is the call and not the design',
    ).toBeLessThan(Math.min(...resent.sent) / 10)
  })
})
