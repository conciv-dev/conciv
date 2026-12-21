import {describe, expect, test} from 'vitest'
import {contentMoved, keysKnown, printsMoved} from '../../src/model/mapping.js'
import {readElementKey, readPairedElements, readSides, recordKeys, recordRun, recordSeen} from '../utils/design-run.js'
import {makePlan, renderPricing} from '../utils/pricing-fixture.js'

describe('the keys a run recorded survive an insertion and an edit, and both send the page back to pairing', () => {
  const stillNames = (
    before: readonly (HTMLElement | null)[],
    after: readonly (HTMLElement | null)[],
  ): readonly boolean[] => after.map((element, at) => element === before[at])

  test('a plan inserted above the plans a run paired leaves every stamped edge naming the element it named before and the moved boxes send the page back to pairing, while an edge onto an unstamped node keeps its key and is caught by the fingerprint the run stored at it', () => {
    const page = renderPricing()
    const [plan] = page.plans
    const head = plan?.head ?? page.host
    const stamped = recordRun(page.host)
    const onHead = recordKeys([readElementKey(page.host, head)])
    const before = readPairedElements(stamped, page.host)
    const seen = recordSeen(page.host)

    expect(before).not.toHaveLength(0)
    expect(before).not.toContain(null)
    expect(readPairedElements(onHead, page.host)[0]).toBe(head)

    page.grid.insertBefore(makePlan({name: 'Yearly', price: '$290'}).card, page.grid.firstChild)
    const afterPlan = readPairedElements(stamped, page.host)
    const banner = document.createElement('div')
    banner.textContent = 'Save 20% yearly'
    plan?.card.insertBefore(banner, head)
    const afterBanner = readPairedElements(stamped, page.host)

    expect(stillNames(before, afterPlan)).not.toContain(false)
    expect(stillNames(before, afterBanner)).not.toContain(false)
    expect(readPairedElements(onHead, page.host)[0]).toBe(banner)
    expect(keysKnown({mapping: onHead, ...readSides(page.host)})).toBe(true)
    expect(printsMoved({mapping: onHead, ...readSides(page.host), seen})).toBe(true)
    expect(contentMoved({mapping: stamped, ...readSides(page.host)})).toBe(true)
  })

  test('an edit to one node is seen even though every edge still names the element it named before', () => {
    const page = renderPricing()
    const mapping = recordRun(page.host)
    const before = readPairedElements(mapping, page.host)
    const [plan] = page.plans

    if (plan !== undefined) plan.title.textContent = 'Starter plus'
    const after = readPairedElements(mapping, page.host)

    expect(stillNames(before, after)).not.toContain(false)
    expect(contentMoved({mapping, ...readSides(page.host)})).toBe(true)
  })
})

describe('a page that only changed how it looks is sent back to pairing', () => {
  test('a page measured twice with nothing changed reads as unchanged, a repainted card reads as moved, and a retyped title reads as moved even though its box is pinned and its text is the one it had', () => {
    const page = renderPricing()
    const [plan] = page.plans
    const card = plan?.card ?? page.host
    const title = plan?.title ?? page.host
    title.style.width = '200px'
    title.style.height = '40px'
    title.style.overflow = 'hidden'
    const settled = recordRun(page.host)

    expect(contentMoved({mapping: settled, ...readSides(page.host)})).toBe(false)

    card.style.backgroundColor = 'rgb(255, 0, 0)'

    expect(contentMoved({mapping: settled, ...readSides(page.host)})).toBe(true)

    const repainted = recordRun(page.host)
    const before = title.getBoundingClientRect()
    title.style.fontSize = '30px'

    expect(title.getBoundingClientRect()).toEqual(before)
    expect(contentMoved({mapping: repainted, ...readSides(page.host)})).toBe(true)
  })
})
