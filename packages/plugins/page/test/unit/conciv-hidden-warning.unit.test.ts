import {describe, expect, test} from 'vitest'
import {CONCIV_UI_SELECTOR} from '../../src/conciv-ui.js'
import {CONCIV_HIDDEN_WARNING, concivHiddenWarnings} from '../../src/screenshot.js'

describe('a capture that leaves conciv out', () => {
  const pageWhere = (panelIsOnThePage: boolean) => {
    const asked: string[] = []
    const document_ = {
      querySelector: (selector: string) => {
        asked.push(selector)
        return panelIsOnThePage ? ({} as Element) : null
      },
    } as unknown as Document
    return {page: {document: document_}, asked}
  }

  test('says so when the panel was on the page, and stays quiet when it was not or when the agent may see it', () => {
    const withPanel = pageWhere(true)
    expect(concivHiddenWarnings(withPanel.page, false)).toEqual([CONCIV_HIDDEN_WARNING])
    expect(withPanel.asked).toEqual([CONCIV_UI_SELECTOR])

    const withoutPanel = pageWhere(false)
    expect(concivHiddenWarnings(withoutPanel.page, false)).toEqual([])

    const allowed = pageWhere(true)
    expect(concivHiddenWarnings(allowed.page, true)).toEqual([])
    expect(allowed.asked).toEqual([])

    expect(CONCIV_HIDDEN_WARNING).toContain('Let the agent inspect conciv')
  })
})
