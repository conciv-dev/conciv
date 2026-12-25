import {buildPricingPage, PRICING_CSS} from './pricing-complete.js'

const RADIUS_CSS = [PRICING_CSS, '.dx-card {border-radius: 14px}'].join('\n')

export function buildRadiusPricing(): HTMLElement {
  return buildPricingPage({badge: true, css: RADIUS_CSS})
}
