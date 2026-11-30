import type {Capture} from '@conciv/grab/capture'
import {compileOverlaySource} from '@internal/overlay/compile'
import {guardVerdictFromCompile} from '../../../src/s03/catalogue/guard-verdict.js'
import type {GuardVerdict} from '../../../src/s03/catalogue/identifiers.js'

const CAPTURE: Capture = {
  v: 1,
  siteKey: 'fixture.test',
  urlPath: '/checkout',
  title: 'Checkout',
  viewport: {w: 1280, h: 800},
  outline: 'main',
  sensitive: [
    {anchor: {css: 'input.card-number'}, reason: 'cc'},
    {anchor: {css: 'input.login-password'}, reason: 'password'},
    {anchor: {css: '.order-total'}, reason: 'amount'},
  ],
  redactions: [],
}

function overlaySource(css: string): string {
  const overlay = {v: 1, ops: [{id: 'fixture-op', kind: 'hide', target: {css}}]}
  return `import type {Overlay} from '@internal/overlay'\n\nexport const overlay: Overlay = ${JSON.stringify(overlay)}\n`
}

export function realGuardVerdict(css: string): GuardVerdict | undefined {
  return guardVerdictFromCompile(compileOverlaySource(overlaySource(css), {capture: CAPTURE}))
}
