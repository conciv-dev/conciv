// @vitest-environment happy-dom
import {expect, test} from 'vitest'
import {
  CAPTURE_MAX_BYTES,
  CAPTURE_OUTLINE_MAX_BYTES,
  CaptureSchema,
  captureDocument,
} from '../../src/capture/capture.js'
import {
  byteLength,
  fixturePages,
  outlineTextNodes,
  SITE_KEY,
  TEXT_NODE_MAX,
  visibleTextNodes,
  withPage,
} from '../utils/sanitiser-pages.js'

test.for(fixturePages.map((page) => [page.name, page] as const))(
  'the %s page is captured valid, within its caps, with every seed gone and counted',
  ([, page]) => {
    const capture = withPage(page, () => captureDocument(document, {siteKey: SITE_KEY}))
    const serialised = JSON.stringify(capture)
    const counted = (kind: string) => capture.redactions.find((entry) => entry.kind === kind)?.count ?? 0
    const kinds = new Set(page.seeds.map((seed) => seed.kind))
    expect({
      valid: CaptureSchema.safeParse(capture).success,
      leaks: page.seeds.filter((seed) => serialised.includes(seed.value)).map((seed) => seed.value),
      uncounted: [...kinds].filter(
        (kind) => kind !== 'ambient' && counted(kind) < page.seeds.filter((seed) => seed.kind === kind).length,
      ),
      oversize: [byteLength(serialised) > CAPTURE_MAX_BYTES, byteLength(capture.outline) > CAPTURE_OUTLINE_MAX_BYTES],
      longText: outlineTextNodes(capture.outline).filter((text) => text.length > TEXT_NODE_MAX),
      urlPath: capture.urlPath.startsWith('/') && !/[?#]/.test(capture.urlPath),
    }).toEqual({valid: true, leaks: [], uncounted: [], oversize: [false, false], longText: [], urlPath: true})
  },
)

test('the fixture set has at least ten pages and seeds every kind the contract names', () => {
  const kinds = new Set(fixturePages.flatMap((page) => page.seeds.map((seed) => seed.kind)))
  expect([fixturePages.length >= 10, [...kinds].toSorted()]).toEqual([
    true,
    ['ambient', 'card', 'email', 'form-value', 'hidden-input', 'password', 'query'],
  ])
})

test('a picked element carries an anchor that finds it again and html free of seeds', () => {
  const login = fixturePages.find((page) => page.name === 'login')
  if (login === undefined) throw new Error('the login fixture is missing')
  const picked = withPage(login, () => {
    const form = document.querySelector('#login-form')
    if (form === null) throw new Error('the login form is missing')
    const capture = captureDocument(document, {siteKey: SITE_KEY, pick: form})
    return {capture, found: capture.pick ? document.querySelector(capture.pick.anchor.css) === form : false}
  })
  const serialised = JSON.stringify(picked.capture)
  expect({
    found: picked.found,
    leaks: login.seeds.filter((seed) => serialised.includes(seed.value)).map((seed) => seed.value),
    pickBytes: byteLength(picked.capture.pick?.html ?? '') <= 51200,
    hasForm: picked.capture.pick?.html.startsWith('<form') ?? false,
  }).toEqual({found: true, leaks: [], pickBytes: true, hasForm: true})
})

test('a page far larger than the caps is truncated to fit and still validates', () => {
  const capture = withPage({html: '<!doctype html><title>Big</title><body></body>', url: '/big'}, () => {
    for (let section = 0; section < 4000; section++) {
      const block = document.createElement('section')
      const paragraph = document.createElement('p')
      paragraph.textContent = `Section ${section} ${'lorem ipsum dolor sit amet '.repeat(8)}`
      block.append(paragraph)
      document.body.append(block)
    }
    let nested: Element = document.body
    for (let depth = 0; depth < 200; depth++) nested = nested.appendChild(document.createElement('div'))
    return captureDocument(document, {siteKey: SITE_KEY, pick: document.body})
  })
  expect({
    valid: CaptureSchema.safeParse(capture).success,
    outlineBytes: byteLength(capture.outline) <= CAPTURE_OUTLINE_MAX_BYTES,
    captureBytes: byteLength(JSON.stringify(capture)) <= CAPTURE_MAX_BYTES,
    kept: byteLength(capture.outline) > 150000,
  }).toEqual({valid: true, outlineBytes: true, captureBytes: true, kept: true})
})

test('the visible non-seed text the sanitiser changes across the fixture set is recorded', () => {
  const tally = fixturePages.map((page) => {
    const seeds = page.seeds.map((seed) => seed.value)
    return withPage(page, () => {
      const capture = captureDocument(document, {siteKey: SITE_KEY})
      const remaining = outlineTextNodes(capture.outline)
      const original = visibleTextNodes(document.body).filter((text) => !seeds.some((seed) => text.includes(seed)))
      const changed = original.filter((text) => {
        const at = remaining.indexOf(text)
        if (at >= 0) remaining.splice(at, 1)
        return at < 0
      })
      const truncated = changed.filter((text) => text.length > TEXT_NODE_MAX)
      return {
        page: page.name,
        visible: original.length,
        changed: changed.length - truncated.length,
        truncated: truncated.length,
      }
    })
  })
  const total = (field: 'visible' | 'changed' | 'truncated') => tally.reduce((sum, row) => sum + row[field], 0)
  console.info(
    `P7 RECORDED visible_non_seed_text_nodes=${total('visible')} changed_by_redaction=${total('changed')} truncated_at_120=${total('truncated')} detail=${JSON.stringify(tally)}`,
  )
  expect(total('visible')).toBeGreaterThan(0)
})
