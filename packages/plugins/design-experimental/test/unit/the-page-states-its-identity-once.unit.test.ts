// @vitest-environment happy-dom
import {describe, expect, it} from 'vitest'
import {mintCssomIdentity, mintDomIdentity, type StatedCascade, type StatedElement} from '../../src/model/nodes.js'
import {readCssom} from '../../src/page/cssom-reader.js'
import {readDom} from '../../src/page/dom-reader.js'

describe('what the page states is hashed once, in one order, with no fact left out', () => {
  const CARD = 'card'

  const PAD = '--pad'

  const NARROW = '8px'

  const WIDER = '24px'

  const STYLED = `.${CARD} { padding: var(${PAD}); color: rgb(10, 20, 30) }`

  const SAID: StatedElement = {
    tag: 'p',
    text: 'Per seat',
    rendered: 'Per seat',
    marks: [],
    role: 'note',
    label: 'price',
  }

  const SPELLED_THE_OTHER_WAY: StatedElement = {
    label: 'price',
    role: 'note',
    marks: [],
    rendered: 'Per seat',
    text: 'Per seat',
    tag: 'p',
  }

  const OTHERWISE: Readonly<Record<keyof StatedElement, StatedElement>> = {
    tag: {...SAID, tag: 'span'},
    text: {...SAID, text: 'Per month'},
    rendered: {...SAID, rendered: 'Per seat and up'},
    marks: {
      ...SAID,
      marks: [{kind: 'image', source: 'https://example.test/seat.png', natural: {w: 16, h: 16}, decorative: false}],
    },
    role: {...SAID, role: 'status'},
    label: {...SAID, label: 'cost'},
  }

  const CASCADED: StatedCascade = {
    declarations: [
      {
        property: 'padding',
        value: `var(${PAD})`,
        authored: `var(${PAD})`,
        specificity: [0, 1, 0],
        order: 0,
        sheet: 'a style element of this document, number 0',
        selector: `.${CARD}`,
      },
    ],
    container: null,
  }

  const CASCADED_THE_OTHER_WAY: StatedCascade = {
    container: null,
    declarations: CASCADED.declarations,
  }

  const CASCADED_OTHERWISE: Readonly<Record<keyof StatedCascade, StatedCascade>> = {
    declarations: {
      ...CASCADED,
      declarations: CASCADED.declarations.map((declaration) => ({...declaration, value: 'var(--room)'})),
    },
    container: {...CASCADED, container: {name: CARD, type: 'inline-size'}},
  }

  type Opened = {readonly root: HTMLElement; readonly card: HTMLElement}

  const onThePage = <A>(read: (opened: Opened) => A): A => {
    const sheet = document.createElement('style')
    sheet.textContent = STYLED
    const root = document.createElement('section')
    root.style.setProperty(PAD, NARROW)
    const card = document.createElement(SAID.tag)
    card.className = CARD
    card.textContent = SAID.text
    card.setAttribute('role', SAID.role ?? '')
    card.setAttribute('aria-label', SAID.label ?? '')
    root.replaceChildren(card)
    document.body.replaceChildren(sheet, root)
    try {
      return read({root, card})
    } finally {
      document.body.replaceChildren()
    }
  }

  it('prints an element as the facts the element shape declares, and reads every one of them', () => {
    expect(mintDomIdentity(SPELLED_THE_OTHER_WAY)).toBe(mintDomIdentity(SAID))

    for (const [fact, otherwise] of Object.entries(OTHERWISE))
      expect(mintDomIdentity(otherwise), fact).not.toBe(mintDomIdentity(SAID))

    const read = onThePage(({root}) => readDom({root}).root.children[0])
    if (read === undefined) throw new Error('the fixture section holds no element')

    expect(read).toMatchObject(SAID)
    expect(read.fingerprint).toBe(mintDomIdentity(SAID))
  })

  it('prints a cascade as what is declared at the element, and alike when its padding resolves wider', () => {
    expect(mintCssomIdentity(CASCADED_THE_OTHER_WAY)).toBe(mintCssomIdentity(CASCADED))

    for (const [fact, otherwise] of Object.entries(CASCADED_OTHERWISE))
      expect(mintCssomIdentity(otherwise), fact).not.toBe(mintCssomIdentity(CASCADED))

    const read = onThePage(({root, card}) => {
      const narrow = readCssom({element: card}).root
      root.style.setProperty(PAD, WIDER)
      const wider = readCssom({element: card}).root
      card.style.setProperty('margin-top', '2px')
      return {narrow, wider, declaringMore: readCssom({element: card}).root}
    })

    expect(read.narrow.properties['padding']).toBe(NARROW)
    expect(read.wider.properties['padding']).toBe(WIDER)
    expect(read.wider.declarations).toEqual(read.narrow.declarations)
    expect(read.wider.fingerprint).toBe(read.narrow.fingerprint)

    expect(read.declaringMore.declarations.length).toBeGreaterThan(read.narrow.declarations.length)
    expect(read.declaringMore.fingerprint).not.toBe(read.narrow.fingerprint)
  })
})
