import {describe, expect, it} from 'vitest'
import {readTabsAnswer, serverRow} from '../../src/engine-read.js'

describe('the server a listing names', () => {
  const ROOT = '/work/app'

  const ADDRESS = 'http://localhost:3000/'

  const answered = (structuredContent: unknown) => ({
    content: [{type: 'text', text: JSON.stringify(structuredContent)}],
    structuredContent,
  })

  const pageRow = {
    tab: 'tab_00000000-0000-4000-8000-000000000001',
    project: 'app',
    root: ROOT,
    address: ADDRESS,
    href: `${ADDRESS}pricing`,
    pageTitle: 'Pricing',
    state: 'visible',
  }

  const readServerRow = (answer: unknown) => {
    const read = readTabsAnswer(answer)
    if (read.tabs === null) throw new Error(`the answer was unreadable: ${read.failure}`)
    return serverRow({root: ROOT, rows: read.tabs, server: read.server})
  }

  it('reads the address off the server the engine names, with no page open and with one, falls back to the pages of an engine that names no server, and names none when that engine holds no page either', () => {
    expect(readServerRow(answered({tabs: [], server: {root: ROOT, address: ADDRESS}}))).toEqual({
      root: ROOT,
      address: ADDRESS,
      pages: 0,
      unauthorized: 0,
    })
    expect(readServerRow(answered({tabs: [pageRow], server: {root: ROOT, address: ADDRESS}}))).toEqual({
      root: ROOT,
      project: 'app',
      address: ADDRESS,
      pages: 1,
      unauthorized: 0,
    })
    expect(readServerRow(answered({tabs: [], server: {root: ROOT, address: null}}))).toEqual({
      root: ROOT,
      address: null,
      pages: 0,
      unauthorized: 0,
    })

    expect(readServerRow(answered({tabs: [pageRow]}))).toEqual({
      root: ROOT,
      project: 'app',
      address: ADDRESS,
      pages: 1,
      unauthorized: 0,
    })
    expect(readServerRow(answered({tabs: []}))).toEqual({root: ROOT, address: null, pages: 0, unauthorized: 0})

    const moved = {...pageRow, address: 'http://localhost:4000/'}
    expect(readServerRow(answered({tabs: [moved], server: {root: ROOT, address: ADDRESS}})).address).toBe(ADDRESS)
  })
})
