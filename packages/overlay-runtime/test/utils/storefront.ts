import {expect} from 'vitest'
import {page, utils} from 'vitest/browser'
import type {Overlay} from '../../src/types.js'

export const STOREFRONT = `
<style>.collapsed { display: none }</style>
<header><nav aria-label="Main"><a href="/home">Home</a><a href="/shop">Shop</a></nav></header>
<main>
  <h1>Welcome back</h1>
  <section aria-label="Promo"><p>Save 20 percent today</p><button type="button" class="dismiss">Dismiss</button></section>
  <button type="button" class="cta">Buy now</button>
  <input type="search" aria-label="Search" class="search">
  <ul aria-label="Products"><li>Alpha</li><li>Beta</li><li>Gamma</li></ul>
  <p class="collapsed">Fine print</p>
</main>`

export function mountPage(html: string): void {
  const parsed = new DOMParser().parseFromString(html, 'text/html')
  document.head.append(...Array.from(parsed.head.childNodes, (node) => document.importNode(node, true)))
  document.body.replaceChildren(...Array.from(parsed.body.childNodes, (node) => document.importNode(node, true)))
}

export function readAccessibleTree(): string {
  return utils.aria.renderAriaTree(utils.aria.generateAriaTree(document.body))
}

export type OpCase = {kind: string; overlay: Overlay; expectApplied: () => Promise<void>}

const target = (css: string) => ({css})

export const OP_CASES: OpCase[] = [
  {
    kind: 'hide',
    overlay: {v: 1, ops: [{id: 'hide-dismiss', kind: 'hide', target: target('.dismiss')}]},
    expectApplied: async () => {
      await expect.element(page.getByRole('button', {name: 'Dismiss'})).not.toBeInTheDocument()
    },
  },
  {
    kind: 'setText',
    overlay: {v: 1, ops: [{id: 'rename-cta', kind: 'setText', target: target('.cta'), text: 'Add to cart'}]},
    expectApplied: async () => {
      await expect.element(page.getByRole('button', {name: 'Add to cart'})).toBeVisible()
      await expect.element(page.getByRole('button', {name: 'Buy now'})).not.toBeInTheDocument()
    },
  },
  {
    kind: 'setAttr',
    overlay: {
      v: 1,
      ops: [{id: 'label-search', kind: 'setAttr', target: target('.search'), name: 'aria-label', value: 'Find items'}],
    },
    expectApplied: async () => {
      await expect.element(page.getByRole('searchbox', {name: 'Find items'})).toBeVisible()
    },
  },
  {
    kind: 'addClass',
    overlay: {
      v: 1,
      css: '.gone { display: none }',
      ops: [{id: 'drop-promo', kind: 'addClass', target: target('section'), class: 'gone'}],
    },
    expectApplied: async () => {
      await expect.element(page.getByRole('region', {name: 'Promo'})).not.toBeInTheDocument()
    },
  },
  {
    kind: 'removeClass',
    overlay: {v: 1, ops: [{id: 'reveal-print', kind: 'removeClass', target: target('.collapsed'), class: 'collapsed'}]},
    expectApplied: async () => {
      await expect.element(page.getByText('Fine print')).toBeVisible()
    },
  },
  {
    kind: 'setStyle',
    overlay: {v: 1, ops: [{id: 'quiet-title', kind: 'setStyle', target: target('h1'), props: {display: 'none'}}]},
    expectApplied: async () => {
      await expect.element(page.getByRole('heading', {name: 'Welcome back'})).not.toBeInTheDocument()
    },
  },
  {
    kind: 'insert',
    overlay: {
      v: 1,
      ops: [
        {
          id: 'add-help',
          kind: 'insert',
          target: target('nav'),
          position: 'append',
          html: '<a href="/help" rel="noopener">Help</a>',
        },
      ],
    },
    expectApplied: async () => {
      await expect.element(page.getByRole('link', {name: 'Help'})).toBeVisible()
    },
  },
  {
    kind: 'move',
    overlay: {
      v: 1,
      ops: [
        {
          id: 'gamma-first',
          kind: 'move',
          target: {css: 'li', text: 'Gamma', nth: 2},
          to: target('li'),
          position: 'before',
        },
      ],
    },
    expectApplied: async () => {
      await expect.element(page.getByRole('listitem').first()).toHaveTextContent('Gamma')
    },
  },
]
