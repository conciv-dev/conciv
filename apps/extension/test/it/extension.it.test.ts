import {readFile} from 'node:fs/promises'
import {describe, expect} from 'vitest'
import {GUARD_CAP_MS} from '../../src/content/run.js'
import {test} from '../utils/extension-test.js'
import {
  CSS_VARIANT,
  DIST,
  DOM_VARIANT,
  LOADS,
  MAX_ATTEMPTS,
  ORIGINAL_COLOR,
  SHIPPED_FILES,
  SPA_VARIANT,
  isShown,
} from '../utils/extension-fixtures.js'

describe('the built extension keeps its store shape', () => {
  test('no install-time host access, optional access, a side panel and no code generation', async () => {
    const manifest: unknown = JSON.parse(await readFile(`${DIST}manifest.json`, 'utf8'))
    expect(manifest).toMatchObject({
      manifest_version: 3,
      optional_host_permissions: ['https://*/*', 'http://*/*'],
      side_panel: {default_path: 'sidepanel.html'},
    })
    expect(manifest).not.toHaveProperty('host_permissions')
    const texts = await Promise.all(SHIPPED_FILES.map((file) => readFile(`${DIST}${file}`, 'utf8')))
    expect(texts.filter((text) => text.includes('<all_urls>'))).toEqual([])
    expect(texts.filter((text) => /eval\(|new Function/.test(text))).toEqual([])
  })
})

describe('a stored overlay applies on the next page load', () => {
  test('a CSS-only overlay is in place before the first frame in every load and a DOM overlay reports applied', async ({
    extension,
  }) => {
    await extension.putVariant(CSS_VARIANT)
    await extension.putVariant(DOM_VARIANT)
    const counted: number[] = []
    let capped = 0
    let previous = -1
    for (let attempt = 0; counted.length < LOADS && attempt < MAX_ATTEMPTS; attempt++) {
      const page = await extension.context.newPage()
      await page.goto(extension.siteUrl('css.test'), {waitUntil: 'load'})
      const frames = await extension.readFrames(page)
      const timing = await extension.readTiming('spring-calm', previous)
      previous = timing.appliedAtMs
      await page.close()
      if (timing.storageReadMs >= GUARD_CAP_MS) capped++
      else counted.push(frames.filter((frame) => isShown(frame) && frame.color === ORIGINAL_COLOR).length)
      expect(frames.some(({color}) => color === 'rgb(200, 0, 0)')).toBe(true)
    }
    expect(counted).toEqual(Array.from({length: LOADS}, () => 0))
    expect(capped).toBeLessThan(MAX_ATTEMPTS - LOADS)

    const dom = await extension.context.newPage()
    await dom.goto(extension.siteUrl('dom.test'), {waitUntil: 'load'})
    await dom.getByRole('button', {name: 'Add to cart'}).waitFor()
    await dom.getByRole('listitem').first().filter({hasText: 'Gamma'}).waitFor()
    const hidden = await dom.getByRole('button', {name: 'Dismiss'}).count()
    expect(hidden).toBe(0)
    await expect
      .poll(async () => (await extension.readHealth()).find(({variantId}) => variantId === 'store-tidy')?.health)
      .toEqual([
        {opId: 'hide-promo', status: 'applied', strategy: 'css'},
        {opId: 'rename-buy', status: 'applied', strategy: 'css'},
        {opId: 'gamma-first', status: 'applied', strategy: 'css'},
      ])
    const domFrames = await extension.readFrames(dom)
    const domTiming = await extension.readTiming('store-tidy', -1)
    if (domTiming.storageReadMs < GUARD_CAP_MS) {
      expect(domFrames.filter((frame) => isShown(frame) && frame.text === 'Buy now')).toEqual([])
    }
  })
})

describe('an overlay follows a single-page app', () => {
  test('the op applies once the app renders and again when a route change replaces the element', async ({
    extension,
  }) => {
    await extension.putVariant(SPA_VARIANT)
    const page = await extension.context.newPage()
    await page.goto(extension.siteUrl('spa.test'), {waitUntil: 'load'})
    await page.getByRole('button', {name: 'Add to cart'}).waitFor()
    await page.getByRole('link', {name: 'Shop'}).click()
    await page.getByRole('heading', {name: 'Shop'}).waitFor()
    await page.getByRole('button', {name: 'Add to cart'}).waitFor()
    await expect
      .poll(async () => (await extension.readHealth()).find(({variantId}) => variantId === 'spa-rename')?.health)
      .toEqual([{opId: 'rename-buy', status: 'applied', strategy: 'css'}])
  })
})
