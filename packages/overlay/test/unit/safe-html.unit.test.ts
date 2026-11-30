import {describe, expect, test} from 'vitest'
import {compileHtml, readOutcome} from '../utils/compile-fixtures.js'
import {DENIED_ATTRIBUTE_HTML, DENIED_TAG_HTML, SAFE_HTML} from '../utils/html-cases.js'
import {findMarkupViolations, generateHtml, makeRandom} from '../utils/html-generator.js'

describe('the markup rules', () => {
  const cases = [
    ...DENIED_TAG_HTML.map(([label, html]) => [label, html, 'unsafe-html'] as const),
    ...DENIED_ATTRIBUTE_HTML.map(([label, html]) => [label, html, 'unsafe-html'] as const),
    ...SAFE_HTML.map(([label, html]) => [label, html, 'ok'] as const),
    ['10000 nested divs', `${'<div>'.repeat(10000)}x`, 'ok'],
    ['10000 nested divs ending in a forbidden tag', `${'<div>'.repeat(10000)}<b>`, 'unsafe-html'],
  ]

  test.for(cases)('%s is %s', ([, html, outcome]) => {
    const result = compileHtml(html)
    expect(readOutcome(result)).toBe(outcome)
    expect(result.ok ? '' : result.errors[0]?.path).toBe(outcome === 'ok' ? '' : 'overlay.ops[0].html')
  })

  test('every one of 400 generated fragments is either refused or free of denied markup', () => {
    const random = makeRandom(20260711)
    const results = Array.from({length: 400}, () => {
      const html = generateHtml(random)
      const result = compileHtml(html)
      return {html, accepted: result.ok, violations: result.ok ? findMarkupViolations(html) : []}
    })
    expect(results.filter((entry) => entry.violations.length > 0)).toEqual([])
    const accepted = results.filter((entry) => entry.accepted).length
    expect([accepted >= 40, accepted <= 360]).toEqual([true, true])
  })
})
