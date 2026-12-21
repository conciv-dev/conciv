import {describe, expect, test} from 'vitest'
import {readCssom} from '../../src/page/cssom-reader.js'
import {readDom} from '../../src/page/dom-reader.js'
import {createMirrorSlot, openMirror, releaseMirror, type MirrorReading} from '../../src/page/mirror.js'

describe('a page is re-laid-out beside itself rather than resized under the user', () => {
  const SHEET = `
  .mirror-case { margin: 0 }
  .mirror-case .card { display: block }
  @media (min-width: 700px) { .mirror-case .card { display: flex } }`

  const mount = (): {readonly host: HTMLElement; readonly id: string} => {
    const id = `mirror-case-${Math.random().toString(36).slice(2)}`
    const sheet = document.createElement('style')
    sheet.textContent = SHEET
    const host = document.createElement('div')
    host.id = id
    host.className = 'mirror-case'
    const card = document.createElement('div')
    card.className = 'card'
    card.textContent = 'Spring sale'
    host.append(card)
    document.body.append(sheet, host)
    return {host, id}
  }

  const reading = (served: Awaited<ReturnType<typeof openMirror>>): MirrorReading => {
    if (!('root' in served)) throw new Error(`the mirror refused the width: ${served.reason}`)
    return served
  }

  const mirroredCase = (served: MirrorReading, id: string): HTMLElement => {
    const found = served.root.ownerDocument.getElementById(id)
    if (found === null) throw new Error('the mirror did not carry the case over')
    return found
  }

  const cardDisplay = (root: HTMLElement): string | undefined => {
    const dom = readDom({root})
    const cssom = readCssom({element: root})
    const card = dom.root.children[0]?.key ?? ''
    return cssom.byKey[card]?.properties['display']
  }

  const cardWidth = (root: HTMLElement): number | undefined => readDom({root}).root.children[0]?.box.w

  const sheetsHolding = (doc: Document, needle: string): number =>
    Array.from(doc.styleSheets).filter((sheet) => {
      try {
        return Array.from(sheet.cssRules, (rule) => rule.cssText)
          .join('\n')
          .includes(needle)
      } catch {
        return false
      }
    }).length

  const linked = (href: string, rel: string): HTMLLinkElement => {
    const link = document.createElement('link')
    link.setAttribute('rel', rel)
    link.setAttribute('href', href)
    document.head.append(link)
    return link
  }

  const settled = (link: HTMLLinkElement): Promise<void> =>
    new Promise((resolve) => {
      const done = () => {
        resolve()
      }
      link.addEventListener('load', done, {once: true})
      link.addEventListener('error', done, {once: true})
    })

  const beside = (path: string): string => {
    const url = new URL(path, location.href)
    url.hostname = url.hostname === 'localhost' ? '127.0.0.1' : 'localhost'
    return url.href
  }

  test('one offscreen frame serves a narrow width and then a wide one, the readers read it unchanged, the live viewport never moves, and the frame is never part of what it measures', async () => {
    const signal = new AbortController().signal
    const slot = createMirrorSlot()
    const route = '/mirror-case'
    const live = document.documentElement.clientWidth
    const mounted = mount()

    try {
      const narrow = reading(await openMirror({slot, route, width: 390, height: 800, signal}))
      const frame = slot.current?.frame
      const narrowCase = mirroredCase(narrow, mounted.id)
      const narrowDisplay = cardDisplay(narrowCase)
      const narrowWidth = cardWidth(narrowCase)
      const wide = reading(await openMirror({slot, route, width: 900, height: 800, signal}))
      const wideCase = mirroredCase(wide, mounted.id)

      expect(narrowDisplay).toBe('block')
      expect(cardDisplay(wideCase)).toBe('flex')
      expect(cardWidth(wideCase) ?? 0).toBeGreaterThan(narrowWidth ?? 0)
      expect(slot.current?.frame).toBe(frame)
      expect(document.documentElement.clientWidth).toBe(live)
      expect(document.querySelector('[data-conciv-mirror]')).not.toBeNull()
      expect(Object.values(readDom({root: document.body}).byKey).some((node) => node.tag === 'iframe')).toBe(false)
      expect(wide.limits).toMatchObject({canvases: expect.any(Number), fonts: expect.any(Array)})
    } finally {
      releaseMirror(slot)
      mounted.host.remove()
    }
  })

  test('a mirrored reading at the width the page already has reports the boxes the live page reports', async () => {
    const signal = new AbortController().signal
    const slot = createMirrorSlot()
    const mounted = mount()

    try {
      const width = document.documentElement.clientWidth
      const liveCard = readDom({root: mounted.host}).root.children[0]?.box
      const served = reading(await openMirror({slot, route: '/mirror-case', width, height: 800, signal}))
      const mirroredCard = readDom({root: mirroredCase(served, mounted.id)}).root.children[0]?.box

      expect(mirroredCard?.w).toBe(liveCard?.w)
      expect(mirroredCard?.h).toBe(liveCard?.h)
    } finally {
      releaseMirror(slot)
      mounted.host.remove()
    }
  })

  test('the page is laid out without being run, so the frame holds its markup and none of its scripts, keeps a stylesheet link whose rules it could not read while dropping every other link and applying each sheet once, and the reading says how many it did not run', async () => {
    const signal = new AbortController().signal
    const slot = createMirrorSlot()
    const mounted = mount()
    const marker = `mirror-marker-${Math.random().toString(36).slice(2)}`
    const blob = URL.createObjectURL(new Blob([`.${marker} { color: rgb(1, 2, 3) }`], {type: 'text/css'}))
    const own = linked(blob, 'stylesheet')
    const foreign = linked(beside(`/${marker}.css`), 'stylesheet')
    const preload = linked(`/${marker}.js`, 'preload')

    try {
      await Promise.all([settled(own), settled(foreign)])
      const served = reading(await openMirror({slot, route: '/mirror-case', width: 390, height: 800, signal}))
      const doc = served.root.ownerDocument
      const kept = Array.from(doc.querySelectorAll('link'), (link) => link.getAttribute('href'))

      expect(mirroredCase(served, mounted.id).textContent).toBe('Spring sale')
      expect(doc.querySelectorAll('script, iframe')).toHaveLength(0)
      expect(kept).toEqual([foreign.getAttribute('href')])
      expect(sheetsHolding(doc, marker)).toBe(1)
      expect(served.limits.scripts).toBeGreaterThan(0)
      expect(served.limits.stylesheets).toBe(0)
    } finally {
      releaseMirror(slot)
      mounted.host.remove()
      own.remove()
      foreign.remove()
      preload.remove()
      URL.revokeObjectURL(blob)
    }
  })

  test('a page that never stops changing is given up on with its reason rather than waited on forever, and is still read', async () => {
    const signal = new AbortController().signal
    const slot = createMirrorSlot()
    const mounted = mount()
    const churn = setInterval(() => {
      mounted.host.append(document.createElement('span'))
    }, 0)

    try {
      const served = reading(await openMirror({slot, route: '/mirror-case', width: 390, height: 800, signal}))

      expect(served.limits.unsettled).toContain('never stopped changing')
      expect(mirroredCase(served, mounted.id).textContent).toContain('Spring sale')
    } finally {
      clearInterval(churn)
      releaseMirror(slot)
      mounted.host.remove()
    }
  })
})
