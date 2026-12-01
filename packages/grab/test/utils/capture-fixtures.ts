import type {Capture} from '../../src/capture/schema.js'

export const validCaptures = import.meta.glob<unknown>('../fixtures/i-04/valid/*.json', {
  eager: true,
  import: 'default',
})
export const invalidCaptures = import.meta.glob<unknown>('../fixtures/i-04/invalid/*.json', {
  eager: true,
  import: 'default',
})

export function baseCapture(): Capture {
  return {
    v: 1,
    siteKey: 'example.com',
    urlPath: '/',
    title: 'Example',
    viewport: {w: 1280, h: 800},
    outline: '<main></main>',
    redactions: [],
  }
}
