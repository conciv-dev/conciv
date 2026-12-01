import {describe, expect, test} from 'vitest'
import {page} from 'vitest/browser'
import {applyOverlay, resolveAnchor, type Overlay} from '../../src/overlay-runtime.js'
import {OP_CASES, STOREFRONT, mountPage, readAccessibleTree} from '../utils/storefront.js'

describe('an overlay is applied to a live page and leaves with dispose', () => {
  test.for(OP_CASES)('$kind: the op applies through its public effect and dispose restores the page', async (op) => {
    mountPage(STOREFRONT)
    const before = readAccessibleTree()
    const handle = applyOverlay(document, op.overlay, {mode: 'live'})
    expect(handle.health().map(({status}) => status)).toEqual(['applied'])
    await op.expectApplied()
    handle.dispose()
    expect(readAccessibleTree()).toBe(before)
    expect(handle.health()).toEqual([])
  })
})

describe('an anchor falls back from css to alternates to a text fingerprint', () => {
  test('each strategy resolves, a vanished target is missing, and the op health says so', async () => {
    mountPage(STOREFRONT)
    const overlay: Overlay = {
      v: 1,
      ops: [
        {id: 'by-css', kind: 'setText', target: {css: '.cta'}, text: 'One'},
        {id: 'by-alt', kind: 'setText', target: {css: '.gone-a', alt: ['.gone-b', 'input.search']}, text: 'Two'},
        {id: 'by-role-text', kind: 'setText', target: {css: '.gone-c', role: 'listitem', text: 'Beta'}, text: 'Three'},
        {id: 'by-text', kind: 'setText', target: {css: '.gone-d', text: 'Fine print'}, text: 'Four'},
        {id: 'by-nothing', kind: 'hide', target: {css: '.gone-e', text: 'No such words anywhere'}},
      ],
    }
    const handle = applyOverlay(document, overlay, {mode: 'live'})
    expect(handle.health()).toEqual([
      {opId: 'by-css', status: 'applied', strategy: 'css'},
      {opId: 'by-alt', status: 'moved', strategy: 'alt'},
      {opId: 'by-role-text', status: 'moved', strategy: 'role-text'},
      {opId: 'by-text', status: 'moved', strategy: 'text'},
      {opId: 'by-nothing', status: 'missing'},
    ])
    await expect.element(page.getByRole('button', {name: 'One'})).toBeVisible()
    await expect.element(page.getByRole('listitem').nth(1)).toHaveTextContent('Three')
    expect(resolveAnchor(document, {css: 'ul > li', nth: 2}).element?.textContent).toBe('Gamma')
    expect(resolveAnchor(document, {css: ':::not a selector'})).toEqual({element: null, status: 'missing'})
    handle.dispose()
  })
})

describe('an overlay will not touch a credential, a card field or a foreign frame', () => {
  const TRAPS = [
    '<form aria-label="Sign in"><input type="password" aria-label="Password"></form>',
    '<form aria-label="Pay"><input autocomplete="cc-number" aria-label="Card number"></form>',
    '<section aria-label="Pay"><iframe title="Payment" src="https://pay.example.test/frame"></iframe></section>',
  ]

  test.for(TRAPS)('%s is blocked and the page is unchanged', (trap) => {
    mountPage(`<main>${trap}</main>`)
    const before = readAccessibleTree()
    const overlay: Overlay = {v: 1, ops: [{id: 'hide-trap', kind: 'hide', target: {css: 'form, section'}}]}
    const handle = applyOverlay(document, overlay, {mode: 'live'})
    expect(handle.health()).toEqual([
      {opId: 'hide-trap', status: 'blocked', strategy: 'css', detail: 'sensitive-target'},
    ])
    expect(readAccessibleTree()).toBe(before)
    handle.dispose()
  })
})

describe('an overlay follows a single-page app', () => {
  test('ops wait for their target, re-apply when it is replaced, block a form that arrives and obey routes', async () => {
    mountPage('<main><div class="slot"></div></main>')
    const overlay: Overlay = {
      v: 1,
      css: '.banner { display: none }',
      ops: [
        {id: 'rename-buy', kind: 'setText', target: {css: 'button.buy'}, text: 'Add to cart'},
        {id: 'hide-offer', kind: 'hide', target: {css: '.offer'}},
        {id: 'only-checkout', kind: 'hide', target: {css: '.slot'}, route: '/checkout'},
      ],
    }
    const handle = applyOverlay(document, overlay, {mode: 'live', observe: true})
    expect(handle.health().map(({opId, status}) => [opId, status])).toEqual([
      ['rename-buy', 'missing'],
      ['hide-offer', 'missing'],
    ])
    const view = document.createElement('section')
    view.setAttribute('aria-label', 'Cart')
    const buy = view.appendChild(document.createElement('button'))
    buy.type = 'button'
    buy.className = 'buy'
    buy.textContent = 'Buy'
    document.querySelector('.slot')?.append(view)
    await expect.element(page.getByRole('button', {name: 'Add to cart'})).toBeVisible()
    const replacement = document.createElement('button')
    replacement.type = 'button'
    replacement.className = 'buy'
    replacement.textContent = 'Buy'
    buy.replaceWith(replacement)
    await expect.element(page.getByRole('button', {name: 'Add to cart'})).toBeVisible()
    expect(handle.health().find(({opId}) => opId === 'rename-buy')?.status).toBe('applied')
    const form = view.appendChild(document.createElement('form'))
    form.setAttribute('aria-label', 'Late form')
    const pin = form.appendChild(document.createElement('input'))
    pin.type = 'password'
    pin.setAttribute('aria-label', 'PIN')
    const late: Overlay = {v: 1, ops: [{id: 'hide-cart', kind: 'hide', target: {css: 'section[aria-label=Cart]'}}]}
    handle.dispose()
    const guarded = applyOverlay(document, late, {mode: 'live', observe: true})
    expect(guarded.health().map(({status}) => status)).toEqual(['blocked'])
    pin.remove()
    await expect.element(page.getByRole('region', {name: 'Cart'})).not.toBeInTheDocument()
    expect(guarded.health().map(({status}) => status)).toEqual(['applied'])
    guarded.dispose()
    const scoped = applyOverlay(document, overlay, {mode: 'live', observe: true})
    await expect.element(page.getByRole('region', {name: 'Cart'})).toBeVisible()
    history.pushState(null, '', '/checkout')
    await expect.element(page.getByRole('region', {name: 'Cart'})).not.toBeInTheDocument()
    expect(scoped.health().map(({opId, status}) => [opId, status])).toContainEqual(['only-checkout', 'applied'])
    scoped.dispose()
  })
})

describe('an overlay refuses unsafe input', () => {
  test('html outside the allowlist, a remote url in the css and a preview that ignores routes', () => {
    mountPage(STOREFRONT)
    const overlay: Overlay = {
      v: 1,
      css: 'body { background: url(https://tracker.example.test/pixel.gif) }',
      routes: ['/never'],
      ops: [
        {
          id: 'inject',
          kind: 'insert',
          target: {css: 'main'},
          position: 'append',
          html: '<img src="x" onerror="alert(1)">',
        },
        {id: 'script', kind: 'insert', target: {css: 'main'}, position: 'append', html: '<script>alert(1)</script>'},
      ],
    }
    const live = applyOverlay(document, overlay, {mode: 'live'})
    expect(live.health()).toEqual([])
    live.dispose()
    const preview = applyOverlay(document, overlay, {mode: 'preview'})
    expect(preview.health()).toEqual([
      {opId: ':css', status: 'blocked', detail: 'unsafe-css'},
      {opId: 'inject', status: 'error', strategy: 'css', detail: 'unsafe-html'},
      {opId: 'script', status: 'error', strategy: 'css', detail: 'unsafe-html'},
    ])
    preview.dispose()
    const unterminated = applyOverlay(
      document,
      {v: 1, css: `/*${'a/*'.repeat(50000)} body { background: url(https://tracker.example.test/x) }`, ops: []},
      {mode: 'preview'},
    )
    expect(unterminated.health()).toEqual([{opId: ':css', status: 'blocked', detail: 'unsafe-css'}])
    unterminated.dispose()
  })
})
