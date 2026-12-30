import {For, Show} from 'solid-js'
import {onTestFinished} from 'vitest'
import {render} from '@solidjs/testing-library'

export const PRICING_CSS = [
  'body {--space: 2px}',
  'body {--radius-badge: 8px}',
  'body {margin: 0; width: 390px; background: #ffffff; display: flex; flex-direction: column; font-family: Inter, sans-serif; align-items: flex-start}',
  'body, body * {box-sizing: border-box}',
  '.dx-gap-24 {gap: calc(var(--space) * 24)}',
  '.dx-gap-12 {gap: calc(var(--space) * 12)}',
  '.dx-gap-8 {gap: calc(var(--space) * 8)}',
  '.dx-gap-across-8 {column-gap: calc(var(--space) * 8)}',
  '.dx-gap-down-4 {row-gap: calc(var(--space) * 4)}',
  '.dx-gap-6 {gap: calc(var(--space) * 6)}',
  '.dx-gap-4 {gap: calc(var(--space) * 4)}',
  '.dx-gap-3 {gap: calc(var(--space) * 3)}',
  '.dx-gap-2 {gap: calc(var(--space) * 2)}',
  '.dx-pt-40 {padding-top: calc(var(--space) * 40)}',
  '.dx-pb-40 {padding-bottom: calc(var(--space) * 40)}',
  '.dx-pt-12 {padding-top: calc(var(--space) * 12)}',
  '.dx-pb-12 {padding-bottom: calc(var(--space) * 12)}',
  '.dx-pt-1 {padding-top: calc(var(--space) * 1)}',
  '.dx-pb-1 {padding-bottom: calc(var(--space) * 1)}',
  '.dx-pl-24 {padding-left: calc(var(--space) * 24)}',
  '.dx-pr-24 {padding-right: calc(var(--space) * 24)}',
  '.dx-pl-12 {padding-left: calc(var(--space) * 12)}',
  '.dx-pr-12 {padding-right: calc(var(--space) * 12)}',
  '.dx-pl-4 {padding-left: calc(var(--space) * 4)}',
  '.dx-pr-4 {padding-right: calc(var(--space) * 4)}',
  '.dx-header {width: 100%; display: flex; flex-direction: column; align-items: center}',
  '.dx-badge {background: #f7f7f7; display: flex; align-items: flex-start}',
  '.dx-badge-text {font-size: 12px; font-weight: 500; line-height: 16px; color: #252525}',
  '.dx-badge-pricing {border-radius: var(--radius-badge)}',
  '.dx-headline {margin: 0; width: 100%; font-size: 40px; font-weight: 600; line-height: 48px; letter-spacing: -1px; color: #252525}',
  '.dx-plans {width: 100%; display: flex; flex-direction: column; align-items: flex-start}',
  '.dx-card {width: 100%; background: #ffffff; border: 1px solid #ebebeb; display: flex; flex-direction: column; align-items: flex-start}',
  '.dx-card-header {width: 100%; display: flex; flex-direction: column; align-items: flex-start}',
  '.dx-title-row {width: 100%; display: flex; justify-content: space-between; align-items: baseline}',
  '.dx-title {margin: 0; font-size: 20px; font-weight: 500; line-height: 28px; color: #252525}',
  '.dx-price {display: flex; align-items: baseline}',
  '.dx-amount {font-size: 40px; font-weight: 600; line-height: 48px; letter-spacing: -1px; color: #252525}',
  '.dx-period {font-size: 14px; font-weight: 400; line-height: 24px; color: #8e8e8e}',
  '.dx-blurb {width: 100%; margin: 0; font-size: 14px; font-weight: 400; line-height: 20px; color: #8e8e8e}',
  '.dx-highlights {width: 100%; margin: 0; padding: 0; list-style: none; display: flex; flex-wrap: wrap; align-items: flex-start}',
  '.dx-separator {width: 100%; height: 1px; background: #ebebeb}',
  '.dx-features {width: 100%; margin: 0; padding: 0; list-style: none; display: flex; flex-direction: column; align-items: flex-start}',
  '.dx-feature {width: 100%; display: flex; align-items: flex-start}',
  '.dx-check {width: 16px; height: 16px; flex: none; background: #ffffff; display: block}',
  '.dx-check path {fill: none; stroke: #252525; stroke-width: 1.3333333}',
  '.dx-feature-text {font-size: 14px; font-weight: 400; line-height: 24px; color: #252525}',
  '.dx-button {width: 100%; height: 48px; padding: 0; border: none; background: #252525; display: flex; align-items: center; justify-content: center}',
  '.dx-button-label {font-size: 14px; font-weight: 500; line-height: 20px; color: #ffffff}',
].join('\n')

export type PricingScenario = {readonly badge: boolean; readonly css: string; readonly built?: boolean}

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

const BADGE_INSET = 'dx-badge dx-pt-1 dx-pb-1 dx-pl-4 dx-pr-4'

const CARD_INSET = 'dx-card dx-gap-12 dx-pt-12 dx-pb-12'

const PAGE_FRAME: readonly string[] = ['dx-gap-24', 'dx-pt-40', 'dx-pb-40', 'dx-pl-12', 'dx-pr-12']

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
    <section class={props.plan.wideInset ? `${CARD_INSET} dx-pl-24 dx-pr-24` : `${CARD_INSET} dx-pl-12 dx-pr-12`}>
      <div class="dx-card-header dx-gap-3">
        <div class="dx-title-row dx-gap-8">
          <h2 class="dx-title">{props.plan.name}</h2>
          <div class="dx-price dx-gap-2">
            <span class="dx-amount">{props.plan.amount}</span>
            <span class="dx-period">{PERIOD}</span>
          </div>
        </div>
        <p class="dx-blurb">{props.plan.blurb}</p>
      </div>
      <ul class="dx-highlights dx-gap-across-8 dx-gap-down-4">
        <For each={props.plan.highlights}>
          {(highlight) => (
            <li class={BADGE_INSET}>
              <span class="dx-badge-text">{highlight}</span>
            </li>
          )}
        </For>
      </ul>
      <div class="dx-separator" />
      <ul class="dx-features dx-gap-6">
        <For each={props.plan.features}>
          {(feature) => (
            <li class="dx-feature dx-gap-4">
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

function PricingPage(props: {readonly badge: boolean; readonly built: boolean}) {
  return (
    <Show when={props.built}>
      <header class="dx-header dx-gap-8">
        <Show when={props.badge}>
          <span class={`${BADGE_INSET} dx-badge-pricing`}>
            <span class="dx-badge-text">{BADGE}</span>
          </span>
        </Show>
        <h1 class="dx-headline">{HEADLINE}</h1>
      </header>
      <div class="dx-plans dx-gap-12">
        <For each={PLANS}>{(plan) => <PlanCard plan={plan} />}</For>
      </div>
    </Show>
  )
}

export function buildPricingPage(scenario: PricingScenario): HTMLElement {
  const style = document.createElement('style')
  style.textContent = scenario.css
  document.head.append(style)
  document.body.classList.add(...PAGE_FRAME)
  const rendered = render(() => <PricingPage badge={scenario.badge} built={scenario.built !== false} />, {
    container: document.body,
  })
  onTestFinished(() => {
    rendered.unmount()
    style.remove()
    document.body.classList.remove(...PAGE_FRAME)
  })
  return document.body
}

export function buildUnbuiltPricing(): HTMLElement {
  return buildPricingPage({badge: true, built: false, css: PRICING_CSS})
}

export function buildCompletePricing(): HTMLElement {
  return buildPricingPage({badge: true, css: PRICING_CSS})
}
