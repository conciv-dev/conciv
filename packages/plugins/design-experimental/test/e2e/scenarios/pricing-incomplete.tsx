import {buildPricingPage, PRICING_CSS} from './pricing-complete.js'

export function buildIncompletePricing(): HTMLElement {
  return buildPricingPage({badge: false, css: PRICING_CSS})
}
