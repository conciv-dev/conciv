import {describe, expect, it} from 'vitest'
import {scorePlacement, scoreSpacing} from '../../src/check/spacing-scorer.js'

describe('the scorer reads spacing as grouping, not as pixels', () => {
  it('agrees when a spacing changes without flipping which grouping wins', () => {
    const design = {inside: 8, around: 40, contained: false}
    const page = {inside: 12, around: 40, contained: false}
    expect(scoreSpacing(design, page)).toBe('agrees')
  })

  it('differs when the change flips the grouping', () => {
    const design = {inside: 8, around: 40, contained: false}
    const page = {inside: 36, around: 40, contained: false}
    expect(scoreSpacing(design, page)).toBe('differs')
  })

  it('lets a container outrank the spacing inside it', () => {
    const design = {inside: 8, around: 40, contained: true}
    const page = {inside: 36, around: 40, contained: true}
    expect(scoreSpacing(design, page)).toBe('agrees')
  })
})

describe('the scorer reads position in two regimes', () => {
  it('holds edges that are meant to line up to about a pixel', () => {
    expect(scorePlacement({design: 100, page: 101, apart: 0})).toBe('agrees')
    expect(scorePlacement({design: 100, page: 104, apart: 0})).toBe('differs')
  })

  it('lets a placement drift with the separation it is judged against', () => {
    expect(scorePlacement({design: 100, page: 112, apart: 800})).toBe('agrees')
    expect(scorePlacement({design: 100, page: 160, apart: 800})).toBe('differs')
  })
})
