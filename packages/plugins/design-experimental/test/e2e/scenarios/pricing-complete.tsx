import {render} from '@solidjs/testing-library'
import {For, Show} from 'solid-js'
import {onTestFinished} from 'vitest'

export const PRICING_CSS = [
  'body {margin: 0}',
  '.dx-pricing {width: 390px; background: #ffffff; display: flex; flex-direction: column; gap: 48px; padding: 80px 24px; font-family: Inter, sans-serif}',
  '.dx-pricing, .dx-pricing * {box-sizing: border-box}',
  '.dx-header {display: flex; flex-direction: column; gap: 16px; align-items: center}',
  '.dx-badge {background: #f7f7f7; padding: 2px 8px; font-size: 12px; font-weight: 500; line-height: 16px; color: #252525}',
  '.dx-headline {margin: 0; width: 100%; font-size: 40px; font-weight: 600; line-height: 48px; letter-spacing: -1px; color: #252525}',
  '.dx-plans {display: flex; flex-direction: column; gap: 24px}',
  '.dx-card {background: #ffffff; border: 1px solid #ebebeb; display: flex; flex-direction: column; gap: 24px; padding: 24px}',
  '.dx-card-wide-inset {padding-left: 48px; padding-right: 48px}',
  '.dx-card-header {display: flex; flex-direction: column; gap: 6px}',
  '.dx-title-row {display: flex; gap: 16px; justify-content: space-between; align-items: baseline}',
  '.dx-title {margin: 0; font-size: 20px; font-weight: 500; line-height: 28px; color: #252525}',
  '.dx-price {display: flex; gap: 4px; align-items: baseline}',
  '.dx-amount {font-size: 40px; font-weight: 600; line-height: 48px; letter-spacing: -1px; color: #252525}',
  '.dx-period {font-size: 14px; font-weight: 400; line-height: 24px; color: #8e8e8e}',
  '.dx-blurb {margin: 0; font-size: 14px; font-weight: 400; line-height: 20px; color: #8e8e8e}',
  '.dx-highlights {margin: 0; padding: 0; list-style: none; display: flex; flex-wrap: wrap; column-gap: 16px; row-gap: 8px}',
  '.dx-separator {height: 1px; background: #ebebeb}',
  '.dx-features {margin: 0; padding: 0; list-style: none; display: flex; flex-direction: column; gap: 12px}',
  '.dx-feature {display: flex; gap: 8px; align-items: flex-start}',
  '.dx-check {width: 16px; height: 16px; flex: none; background: #ffffff}',
  '.dx-check path {fill: none; stroke: #252525; stroke-width: 1.3333333}',
  '.dx-feature-text {font-size: 14px; font-weight: 400; line-height: 24px; color: #252525}',
  '.dx-button {width: 100%; height: 48px; padding: 0; border: none; background: #252525; display: flex; align-items: center; justify-content: center}',
  '.dx-button-label {font-size: 14px; font-weight: 500; line-height: 20px; color: #ffffff}',
].join('\n')

export type PricingScenario = {readonly badge: boolean; readonly css: string}

type Plan = {
  readonly name: string
  readonly amount: string
  readonly blurb: string
  readonly highlights: readonly string[]
  readonly features: readonly string[]
  readonly wideInset: boolean
}

const PERIOD = '/month'

const HEADLINE = 'Pick the plan that fits your start-up'

const BADGE = 'Pricing'

const PLANS: readonly Plan[] = [
  {
    name: 'Starter',
    amount: '$29',
    blurb: 'One designer, one request at a time, for a team finding its shape.',
    highlights: ['Brand kit', 'Landing pages', 'Email support', 'Figma handoff', 'Two revisions'],
    features: ['1 active request', 'Mid-level designer', '48-hour turnaround', 'Monthly analytics'],
    wideInset: true,
  },
  {
    name: 'Growth',
    amount: '$79',
    blurb: 'Two parallel requests and a senior eye on everything that ships.',
    highlights: [
      'Brand kit',
      'Landing pages',
      'Design system',
      'Motion',
      'SEO audit',
      'Slack channel',
      'Unlimited revisions',
    ],
    features: ['2 active requests', 'Senior designer', '24-hour turnaround', 'Weekly analytics'],
    wideInset: false,
  },
  {
    name: 'Scale',
    amount: '$149',
    blurb: 'A standing design team for companies shipping every week.',
    highlights: [
      'Brand kit',
      'Landing pages',
      'Design system',
      'Motion',
      'SEO audit',
      'Slack channel',
      'Illustration',
      'Research calls',
      'Quarterly roadmap',
    ],
    features: ['4 active requests', 'Design lead', 'Same-day turnaround', 'Live dashboard'],
    wideInset: false,
  },
]

function CheckMark() {
  return (
    <svg class="dx-check" viewBox="0 0 16 16" aria-hidden="true">
      <path d="M2.667 8 L6 11.333 L13.333 4" stroke-linecap="round" stroke-linejoin="round" />
    </svg>
  )
}

function PlanCard(props: {readonly plan: Plan}) {
  return (
    <section class={props.plan.wideInset ? 'dx-card dx-card-wide-inset' : 'dx-card'}>
      <div class="dx-card-header">
        <div class="dx-title-row">
          <h2 class="dx-title">{props.plan.name}</h2>
          <div class="dx-price">
            <span class="dx-amount">{props.plan.amount}</span>
            <span class="dx-period">{PERIOD}</span>
          </div>
        </div>
        <p class="dx-blurb">{props.plan.blurb}</p>
      </div>
      <ul class="dx-highlights">
        <For each={props.plan.highlights}>{(highlight) => <li class="dx-badge">{highlight}</li>}</For>
      </ul>
      <div class="dx-separator" />
      <ul class="dx-features">
        <For each={props.plan.features}>
          {(feature) => (
            <li class="dx-feature">
              <CheckMark />
              <span class="dx-feature-text">{feature}</span>
            </li>
          )}
        </For>
      </ul>
      <button class="dx-button" type="button">
        <span class="dx-button-label">Start with {props.plan.name}</span>
      </button>
    </section>
  )
}

function PricingPage(props: {readonly badge: boolean}) {
  return (
    <main class="dx-pricing">
      <header class="dx-header">
        <Show when={props.badge}>
          <span class="dx-badge dx-badge-pricing">{BADGE}</span>
        </Show>
        <h1 class="dx-headline">{HEADLINE}</h1>
      </header>
      <div class="dx-plans">
        <For each={PLANS}>{(plan) => <PlanCard plan={plan} />}</For>
      </div>
    </main>
  )
}

export function buildPricingPage(scenario: PricingScenario): HTMLElement {
  const style = document.createElement('style')
  style.textContent = scenario.css
  document.head.append(style)
  const rendered = render(() => <PricingPage badge={scenario.badge} />)
  onTestFinished(() => {
    rendered.unmount()
    style.remove()
  })
  const page = rendered.container.querySelector('.dx-pricing')
  if (!(page instanceof HTMLElement)) throw new Error('the pricing scenario rendered no page element')
  return page
}

export function buildCompletePricing(): HTMLElement {
  return buildPricingPage({badge: true, css: PRICING_CSS})
}
