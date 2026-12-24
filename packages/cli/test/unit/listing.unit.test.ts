import {describe, expect, it} from 'vitest'
import {aiErrors} from '@conciv/errors'
import {gatherTabs, readTabsAnswer, serverRow, type TabsListing} from '../../src/engine-read.js'

describe('the servers a listing names', () => {
  const ROOT = '/work/app'

  const OTHER_ROOT = '/work/shop'

  const ADDRESS = 'http://localhost:3000/'

  const OTHER_ADDRESS = 'http://localhost:5273/'

  const answered = (structuredContent: unknown) => ({
    content: [{type: 'text', text: JSON.stringify(structuredContent)}],
    structuredContent,
  })

  const pageRow = {
    tab: 'tab_00000000-0000-4000-8000-000000000001',
    project: 'app',
    branch: 'main',
    root: ROOT,
    address: ADDRESS,
    href: `${ADDRESS}pricing`,
    pageTitle: 'Pricing',
    state: 'visible',
  }

  const unauthorizedRow = {
    project: 'app',
    root: ROOT,
    address: ADDRESS,
    href: `${ADDRESS}checkout`,
    pageTitle: 'Checkout',
    state: 'unauthorized',
    authorize: 'ask the user for the code',
  }

  const readListing = (answer: unknown, root = ROOT): TabsListing => {
    const read = readTabsAnswer(answer)
    if (read.tabs === null) throw new Error(`the answer was unreadable: ${read.failure}`)
    return {tabs: read.tabs, servers: [serverRow({root, rows: read.tabs, server: read.server})], unreachable: []}
  }

  const readServer = (answer: unknown) => readListing(answer).servers[0]

  it('takes the snapshot the engine answers, whether or not that server holds a page, keeps it over what the pages say, and falls back to those pages for an older engine that answers no server of its own', () => {
    const snapshot = {root: ROOT, project: 'app', branch: 'main', address: ADDRESS, pages: 0, unauthorized: 0}
    expect(readServer(answered({tabs: [], server: snapshot}))).toEqual(snapshot)

    const holding = {...snapshot, pages: 1, unauthorized: 1}
    expect(readServer(answered({tabs: [pageRow, unauthorizedRow], server: holding}))).toEqual(holding)

    const moved = {...pageRow, address: 'http://localhost:4000/', project: 'renamed'}
    expect(readServer(answered({tabs: [moved], server: holding}))).toEqual(holding)

    expect(readServer(answered({tabs: [], server: {...snapshot, address: null}}))).toEqual({...snapshot, address: null})

    expect(readServer(answered({tabs: [pageRow, unauthorizedRow]}))).toEqual({
      root: ROOT,
      project: 'app',
      branch: 'main',
      address: ADDRESS,
      pages: 1,
      unauthorized: 1,
    })
    expect(readServer(answered({tabs: []}))).toEqual({root: ROOT, address: null, pages: 0, unauthorized: 0})
  })

  it('tells a caller to open a page when the servers hold none, and to name one of them when more than one is listed', () => {
    const pageless = readListing(
      answered({tabs: [], server: {root: ROOT, address: ADDRESS, pages: 0, unauthorized: 0}}),
    )
    expect(gatherTabs([pageless], []).guidance).toBe(aiErrors.NO_PAGE_OPEN.fix)

    const held = readListing(
      answered({tabs: [pageRow], server: {root: ROOT, project: 'app', address: ADDRESS, pages: 1, unauthorized: 0}}),
    )
    expect(gatherTabs([held], []).guidance).toBeUndefined()

    const other = readListing(
      answered({tabs: [], server: {root: OTHER_ROOT, address: OTHER_ADDRESS, pages: 0, unauthorized: 0}}),
      OTHER_ROOT,
    )
    const twoPageless = gatherTabs([pageless, other], [])
    expect(twoPageless.servers.map((server) => server.root)).toEqual([ROOT, OTHER_ROOT])
    expect(twoPageless.guidance).toContain(aiErrors.NO_PAGE_OPEN.fix)
    expect(twoPageless.guidance).toContain('More than one dev server is listed')

    const twoHolding = gatherTabs([held, other], [])
    expect(twoHolding.guidance).toContain('More than one dev server is listed')
    expect(twoHolding.guidance).not.toContain(aiErrors.NO_PAGE_OPEN.fix)
  })
})
