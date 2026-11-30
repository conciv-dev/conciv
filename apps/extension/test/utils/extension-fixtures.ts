import {fileURLToPath} from 'node:url'
import type {Variant} from '../../src/types.js'
import type {Frame} from './extension-test.js'

export const DIST = fileURLToPath(new URL('../../dist/', import.meta.url))
export const LOADS = 10
export const MAX_ATTEMPTS = 40
export const ORIGINAL_COLOR = 'rgb(0, 0, 255)'
export const SHIPPED_FILES = [
  'manifest.json',
  'service-worker.js',
  'content.js',
  'sidepanel.js',
  'overlay-runtime.global.js',
]

export function isShown(frame: Frame): boolean {
  return frame.visibility === 'visible' && frame.opacity !== '0'
}

export const CSS_VARIANT: Variant = {
  variantId: 'spring-calm',
  name: 'Calmer spring sale',
  enabled: true,
  match: ['*://css.test/*'],
  overlay: {v: 1, css: 'h1 { color: rgb(200, 0, 0); } .promo { display: none; }', ops: []},
}

export const DOM_VARIANT: Variant = {
  variantId: 'store-tidy',
  name: 'Tidier store',
  enabled: true,
  match: ['*://dom.test/*'],
  overlay: {
    v: 1,
    ops: [
      {id: 'hide-promo', kind: 'hide', target: {css: '.dismiss'}},
      {id: 'rename-buy', kind: 'setText', target: {css: '.cta'}, text: 'Add to cart'},
      {id: 'gamma-first', kind: 'move', target: {css: 'li', nth: 2}, to: {css: 'li'}, position: 'before'},
    ],
  },
}

export const SPA_VARIANT: Variant = {
  variantId: 'spa-rename',
  name: 'Friendlier checkout',
  enabled: true,
  match: ['*://spa.test/*'],
  overlay: {v: 1, ops: [{id: 'rename-buy', kind: 'setText', target: {css: 'button.buy'}, text: 'Add to cart'}]},
}
