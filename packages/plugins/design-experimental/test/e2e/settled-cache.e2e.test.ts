import {describe, expect, test} from 'vitest'
import {contentMoved} from '../../src/model/mapping.js'
import {readPairedElements, readSides, recordRun} from '../utils/design-run.js'
import {renderPricing} from '../utils/pricing-fixture.js'

describe('a settled page is read back after an insertion and paired again after an edit', () => {
  const stillNames = (
    before: readonly (HTMLElement | null)[],
    after: readonly (HTMLElement | null)[],
  ): readonly boolean[] => after.map((element, at) => element === before[at])

  test('an element inserted above a stamped card leaves every stored edge naming the element it named before, and the page still reads as settled', () => {
    const page = renderPricing()
    const mapping = recordRun(page.host)
    const before = readPairedElements(mapping, page.host)
    const [plan] = page.plans

    const banner = document.createElement('div')
    banner.textContent = 'Save 20% yearly'
    plan?.card.parentElement?.insertBefore(banner, plan.card)
    const after = readPairedElements(mapping, page.host)

    expect(before).not.toHaveLength(0)
    expect(before).not.toContain(null)
    expect(stillNames(before, after)).not.toContain(false)
    expect(contentMoved({mapping, ...readSides(page.host)})).toBe(false)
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
