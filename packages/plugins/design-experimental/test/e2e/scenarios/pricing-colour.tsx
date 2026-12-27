import {buildPricingPage, PRICING_CSS} from './pricing-complete.js'

const COLOUR_CSS = [PRICING_CSS, '.dx-badge-pricing {background: #c7e0ff}'].join('\n')

export function buildColourPricing(): HTMLElement {
  return buildPricingPage({badge: true, css: COLOUR_CSS})
}
