import type {Capture} from '@conciv/grab/capture'

export const TWIN = 'css-routes-essential.json'
export const HEADER_LINE = "import type {Overlay} from '@internal/overlay'"
export const FIXED_OVERLAY = {
  v: 1,
  ops: [
    {id: 'hide-banner', kind: 'hide', target: {css: '.promo-banner', role: 'banner'}},
    {id: 'add-note', kind: 'insert', target: {css: 'footer'}, position: 'prepend', html: '<p>Prices include tax.</p>'},
  ],
}
export const FIXED_HASH = '6a88040d19012a42992090620707d1cd5304d0a6d69b167ae2700d8001b2d240'
export const PERMUTED_OVERLAY = {
  ops: [
    {target: {role: 'banner', css: '.promo-banner'}, kind: 'hide', id: 'hide-banner'},
    {html: '<p>Prices include tax.</p>', position: 'prepend', target: {css: 'footer'}, kind: 'insert', id: 'add-note'},
  ],
  v: 1,
}
export const LANDMARKS = ['banner', 'navigation', 'main', 'contentinfo', 'complementary', 'search', 'form', 'region']
export const SENSITIVE_REASONS = [
  ['password', 'input[type=password]', 'sensitive-block'],
  ['cc', '#card-number', 'sensitive-block'],
  ['otp', 'input.otp', 'sensitive-block'],
  ['payment-frame', 'iframe.pay', 'sensitive-block'],
  ['amount', '.order-total', 'ok+warn'],
  ['alert', '[role=alert]', 'ok+warn'],
] as const

export function insertOp(html: string, id = 'add') {
  return {id, kind: 'insert', target: {css: 'main'}, position: 'append', html}
}

export const MAX_BRACKETS = 2048

export function moveOp(index: number) {
  return {
    id: `move-${index}`,
    kind: 'move',
    target: {css: `.from-${index}`, alt: ['.first', '.second', '.third']},
    to: {css: `.into-${index}`, alt: ['.first', '.second', '.third']},
    position: 'append',
  }
}

export function hideOp(index: number) {
  return {id: `op-${index}`, kind: 'hide', target: {css: `.item-${index}`}}
}

export function captureWith(sensitive: Capture['sensitive']): Capture {
  return {
    v: 1,
    siteKey: 'shop.test',
    urlPath: '/checkout',
    title: 'Checkout',
    viewport: {w: 1280, h: 800},
    outline: 'main',
    sensitive,
    redactions: [],
  }
}

export function inlineSource(body: string): string {
  return `${HEADER_LINE}\nexport const overlay: Overlay = ${body}\n`
}
