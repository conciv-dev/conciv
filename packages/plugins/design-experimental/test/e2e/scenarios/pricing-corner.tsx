import {buildPricingPage, PRICING_CSS} from './pricing-complete.js'

const CORNER_CSS = [PRICING_CSS, '.dx-badge-pricing {border-radius: 2px}'].join('\n')

export function buildCornerPricing(): HTMLElement {
  return buildPricingPage({badge: true, css: CORNER_CSS})
}
