import {buildPricingPage, PRICING_CSS} from './pricing-complete.js'

const TYPE_CSS = [PRICING_CSS, '.dx-headline {font-family: Georgia, serif}'].join('\n')

export function buildTypePricing(): HTMLElement {
  return buildPricingPage({badge: true, css: TYPE_CSS})
}
