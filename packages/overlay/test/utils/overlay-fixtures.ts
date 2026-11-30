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
