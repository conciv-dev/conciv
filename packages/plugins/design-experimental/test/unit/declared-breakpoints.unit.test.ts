import {describe, expect, it} from 'vitest'
import {harvestCss} from '../../src/vocabulary/css-harvest.js'
import {readDeclaredBreakpoints} from '../../src/vocabulary/declared-breakpoints.js'

describe('the widths a stylesheet states its layout changes at', () => {
  const readBreakpointsHarvestedFrom = (css: string) =>
    readDeclaredBreakpoints(harvestCss({source: 'app/app.css', css, from: 'parsed'}))

  it('reads a boundary stated from either side as one width', () => {
    const read = readBreakpointsHarvestedFrom(`
      @media (max-width: 767px) {
        :root { --gutter: 16px; }
      }
      @media (min-width: 768px) {
        :root { --gutter: 32px; }
      }
    `)

    expect(read.viewport.map((boundary) => boundary.px)).toEqual([768])
    expect(read.viewport[0]?.condition).toBe('@media (max-width: 767px)')
    expect(read.viewport[0]?.source).toBe('app/app.css')
  })

  it('resolves a boundary written in rem against the root font size', () => {
    const read = readBreakpointsHarvestedFrom(`
      @media (min-width: 48rem) {
        .gap-6 { gap: 24px; }
      }
      @media (min-width: 64em) {
        .gap-8 { gap: 32px; }
      }
    `)

    expect(read.viewport.map((boundary) => boundary.px)).toEqual([768, 1024])
  })

  it('reads both ends of a range condition', () => {
    const read = readBreakpointsHarvestedFrom(`
      @media (48rem <= width < 64rem) {
        :root { --gutter: 24px; }
      }
      @media (width >= 90rem) {
        :root { --gutter: 40px; }
      }
    `)

    expect(read.viewport.map((boundary) => boundary.px)).toEqual([768, 1024, 1440])
  })

  it('contributes nothing for a condition that names no width', () => {
    const read = readBreakpointsHarvestedFrom(`
      @media (prefers-color-scheme: dark) {
        :root { --ink: #fff; }
      }
      @media (orientation: landscape) {
        .gap-2 { gap: 8px; }
      }
      :root { --ink: #000; }
    `)

    expect(read).toEqual({viewport: [], container: []})
  })

  it('keeps a container width out of the viewport widths', () => {
    const read = readBreakpointsHarvestedFrom(`
      @container card (min-width: 30rem) {
        .gap-4 { gap: 16px; }
      }
      @media (min-width: 1024px) {
        .gap-10 { gap: 40px; }
      }
    `)

    expect(read.viewport.map((boundary) => boundary.px)).toEqual([1024])
    expect(read.container.map((boundary) => boundary.px)).toEqual([480])
    expect(read.container[0]?.condition).toBe('@container card (min-width: 30rem)')
  })
})
