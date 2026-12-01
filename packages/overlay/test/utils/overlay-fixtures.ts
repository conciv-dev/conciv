import type {Overlay} from '../../src/schema.js'

export const validOverlays = import.meta.glob<unknown>('../fixtures/i-01/valid/*.json', {
  eager: true,
  import: 'default',
})
export const invalidOverlays = import.meta.glob<unknown>('../fixtures/i-01/invalid/*.json', {
  eager: true,
  import: 'default',
})

export function hideOps(count: number): Overlay['ops'] {
  return Array.from({length: count}, (_, index) => ({
    id: `op-${index}`,
    kind: 'hide' as const,
    target: {css: `.item-${index}`},
  }))
}

export function insertOverlay(count: number, htmlBytes: number): unknown {
  return {
    v: 1,
    ops: Array.from({length: count}, (_, index) => ({
      id: `add-${index}`,
      kind: 'insert',
      target: {css: 'main'},
      position: 'append',
      html: 'x'.repeat(htmlBytes),
    })),
  }
}
