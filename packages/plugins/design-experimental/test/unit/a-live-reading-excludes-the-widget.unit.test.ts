// @vitest-environment happy-dom
import {describe, expect, it} from 'vitest'
import {readDom} from '../../src/page/dom-reader.js'

describe('a live reading of a page that hosts the widget', () => {
  const PAGE_HEADING = 'welcome aboard'

  const PAGE_BODY = 'the page says this and only this'

  const WIDGET_TEXT = 'ask conciv anything'

  const TOAST_TEXT = 'saved'

  const THE_SAME_TEXT =
    'the walk and the mirror both exclude the widget, so a live reading must state the rendered text a mirrored reading of the same page states'

  const labelled = (tag: string, text: string): HTMLElement => {
    const element = document.createElement(tag)
    element.textContent = text
    return element
  }

  const aPageHoldingTheWidget = (): HTMLElement => {
    const toast = labelled('div', TOAST_TEXT)
    toast.setAttribute('data-conciv-toast', '')
    const widget = document.createElement('div')
    widget.setAttribute('data-conciv-root', '')
    widget.append(labelled('p', WIDGET_TEXT), toast)
    const article = document.createElement('article')
    article.append(labelled('p', PAGE_BODY), widget)
    const page = document.createElement('main')
    page.append(labelled('h1', PAGE_HEADING), article)
    return page
  }

  const asTheMirrorStrips = (page: HTMLElement): HTMLElement => {
    const stripped = page.cloneNode(true)
    if (!(stripped instanceof HTMLElement)) throw new Error('this clone is not an element')
    for (const element of stripped.querySelectorAll('script, noscript, template, [data-conciv-root]')) element.remove()
    return stripped
  }

  it('states the same rendered text as a mirrored reading of the same page', () => {
    const live = aPageHoldingTheWidget()
    const mirrored = asTheMirrorStrips(live)
    document.body.replaceChildren(live, mirrored)
    try {
      const liveRead = readDom({root: live})
      const mirroredRead = readDom({root: mirrored})
      expect(Object.keys(liveRead.byKey).toSorted()).toEqual(Object.keys(mirroredRead.byKey).toSorted())
      for (const [key, node] of Object.entries(liveRead.byKey)) {
        expect(node.rendered, THE_SAME_TEXT).toBe(mirroredRead.byKey[key]?.rendered ?? null)
        expect(node.fingerprint, THE_SAME_TEXT).toBe(mirroredRead.byKey[key]?.fingerprint)
      }
      expect(liveRead.root.rendered).not.toContain(WIDGET_TEXT)
      expect(liveRead.root.rendered).not.toContain(TOAST_TEXT)
      expect(liveRead.root.rendered).toContain(PAGE_HEADING)
      expect(liveRead.root.rendered).toContain(PAGE_BODY)
    } finally {
      document.body.replaceChildren()
    }
  })
})
