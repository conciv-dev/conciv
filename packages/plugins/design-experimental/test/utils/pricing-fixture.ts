import {KEY_ATTRIBUTE, LIST_ATTRIBUTE, SITE_ATTRIBUTE} from '../../src/page/stamps.js'

const PLANS: readonly {readonly name: string; readonly price: string}[] = [
  {name: 'Starter', price: '$0'},
  {name: 'Team', price: '$29'},
]

const FEATURES: readonly string[] = [
  'Unlimited projects',
  'Custom domains',
  'Audit log',
  'Single sign-on',
  'Priority support',
  'Usage alerts',
]

const stamped = (input: {
  readonly tag: string
  readonly key: string
  readonly line: number
  readonly list?: string
}): HTMLElement => {
  const element = document.createElement(input.tag)
  element.setAttribute(KEY_ATTRIBUTE, input.key)
  element.setAttribute(SITE_ATTRIBUTE, `src/routes/index.tsx:${String(input.line)}:7`)
  if (input.list !== undefined) element.setAttribute(LIST_ATTRIBUTE, input.list)
  return element
}

const featureItem = (feature: string): HTMLElement => {
  const item = stamped({tag: 'li', key: 'fEaT', line: 61, list: feature})
  const label = stamped({tag: 'span', key: 'lAbL', line: 63})
  label.textContent = feature
  item.append(label)
  return item
}

export type PlanCard = {readonly card: HTMLElement; readonly head: HTMLElement; readonly title: HTMLElement}

export const makePlan = (plan: {readonly name: string; readonly price: string}): PlanCard => {
  const card = stamped({tag: 'article', key: 'cArD', line: 40, list: plan.name})
  const head = document.createElement('div')
  const title = stamped({tag: 'h2', key: 'tItL', line: 44})
  title.textContent = plan.name
  const price = stamped({tag: 'span', key: 'pRiC', line: 50})
  price.textContent = plan.price
  head.append(title, price)
  const list = stamped({tag: 'ul', key: 'lIsT', line: 59})
  list.append(...FEATURES.map(featureItem))
  card.append(head, list)
  return {card, head, title}
}

export type PricingPage = {
  readonly host: HTMLElement
  readonly grid: HTMLElement
  readonly plans: readonly PlanCard[]
}

export const renderPricing = (): PricingPage => {
  const host = document.createElement('div')
  const section = stamped({tag: 'section', key: 'pRiCiNg', line: 75})
  const plans = PLANS.map(makePlan)
  const grid = document.createElement('div')
  grid.append(...plans.map((plan) => plan.card))
  section.append(grid)
  host.append(section)
  document.body.replaceChildren(host)
  return {host, grid, plans}
}
