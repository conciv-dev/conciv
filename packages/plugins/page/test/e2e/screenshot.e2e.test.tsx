import {describe, expect, onTestFinished} from 'vitest'
import {page} from 'vitest/browser'
import {render, screen, within} from '@solidjs/testing-library'
import userEvent from '@testing-library/user-event'
import {z} from 'zod'
import {test, TestLLM} from '@conciv/backend-test-utils'
import {openTab} from '../utils/page-attachment.js'
import {openPage} from '../utils/widget-page.js'

describe('the page plugin captures the page', () => {
  function pageCall(id: string, tool: string, input: object) {
    return TestLLM.toolCall(id, 'execute_typescript', {
      typescriptCode: `return await external_page_${tool}(${JSON.stringify(input)})`,
    })
  }

  const Picture = z.object({
    type: z.literal('image'),
    source: z.object({type: z.literal('data'), mimeType: z.literal('image/webp'), value: z.string()}),
  })
  const Shot = z.object({
    width: z.number(),
    height: z.number(),
    warnings: z.array(z.string()).optional(),
    files: z.tuple([z.object({mime: z.literal('image/webp'), bytes: z.number()})]),
  })
  const Screenshot = z.object({result: Shot, files: z.array(z.unknown())})

  async function toolAnswer(engine: Awaited<ReturnType<typeof openPage>>, toolCallId: string) {
    const requests = await engine.requests()
    return requests.flatMap((request) => request.messages).find((message) => message.toolCallId === toolCallId)
  }

  describe('the agent acts on the page during a reply', () => {
    test('the agent clicks, restyles, hovers, presses, scrolls and edits the page in one card, and the screenshot reaches the agent as an image', async ({
      createEngine,
    }) => {
      const user = userEvent.setup()
      const engine = await openPage(createEngine)
      const tabId = await openTab(engine)
      await engine.reply(
        pageCall('c1', 'click', {tabId, selector: '#buy'}),
        pageCall('c2', 'setstyle', {tabId, selector: '#buy', prop: 'color', value: 'red'}),
        pageCall('c3', 'hover', {tabId, selector: '#shipping'}),
        pageCall('c4', 'fill', {tabId, selector: '#search', value: 'ferns'}),
        pageCall('c5', 'press', {tabId, selector: '#search', key: 'Enter'}),
        pageCall('c6', 'scroll', {tabId, selector: '#reviews'}),
        pageCall('c7', 'addclass', {tabId, selector: '#fern', class: 'sold-out'}),
        pageCall('c8', 'settext', {tabId, selector: '#title', text: 'Fern shop'}),
        pageCall('c9', 'css', {tabId, text: '#promo { display: none }'}),
        pageCall('c10', 'screenshot', {tabId}),
        pageCall('c11', 'screenshot', {tabId, dpr: 2}),
        TestLLM.text('The shop is updated'),
      )
      const host = render(() => (
        <main>
          <style>{'.sold-out { display: none }'}</style>
          <h1 id="title">Plant shop</h1>
          <p id="promo">Spring sale</p>
          <p id="fern">Boston fern</p>
          <p>Snake plant</p>
          <button type="button" id="buy">
            Buy the fern
          </button>
          <button
            id="shipping"
            type="button"
            onMouseEnter={(event) => event.currentTarget.nextElementSibling?.removeAttribute('hidden')}
          >
            Shipping
          </button>
          <p hidden>Free shipping over $50</p>
          <input
            id="search"
            aria-label="Search plants"
            onKeyDown={(event) => {
              if (event.key === 'Enter') event.currentTarget.nextElementSibling?.removeAttribute('hidden')
            }}
          />
          <p hidden>Results for ferns</p>
          <div style={{height: '300vh'}} />
          <h2 id="reviews">Reviews</h2>
          <div style={{height: '100vh'}} />
        </main>
      ))
      const reviews = page.getByRole('heading', {name: 'Reviews'})
      await expect.element(reviews).not.toBeInViewport()
      const floating = document.createElement('div')
      floating.style.cssText = 'position:fixed;inset:0;z-index:2147483000'
      document.body.append(floating)
      onTestFinished(() => floating.remove())
      const floatingRoot = floating.attachShadow({mode: 'open'})
      const entryStyle = new CSSStyleSheet()
      const spot = 'position:fixed;inset-block:40px;width:160px'
      entryStyle.replaceSync(`
        .panel { ${spot};inset-inline-end:0;background:rgb(0,120,220);opacity:1;transition:opacity 200ms linear }
        @starting-style { .panel { opacity: 0 } }
        .effect { ${spot};inset-inline-start:0;background:rgb(240,0,0) }
      `)
      floatingRoot.adoptedStyleSheets = [entryStyle]
      const panel = document.createElement('div')
      panel.className = 'panel'
      const effect = document.createElement('div')
      effect.className = 'effect'
      effect.dataset.capture = 'exclude'
      floatingRoot.append(panel, effect)
      await Promise.all(panel.getAnimations().map((entry) => entry.finished))

      const finished = await engine.event('session.execution.succeeded')
      await user.click(await screen.findByRole('button', {name: 'Explain this page'}))

      await finished.arrived
      expect(await screen.findByText('The shop is updated')).toBeVisible()
      expect(within(host.container).getByRole('heading', {name: 'Fern shop'})).toBeVisible()
      expect(within(host.container).getByText('Boston fern')).not.toBeVisible()
      expect(within(host.container).getByText('Spring sale')).not.toBeVisible()
      expect(within(host.container).getByText('Snake plant')).toBeVisible()
      expect(screen.getByText('Free shipping over $50')).toBeVisible()
      expect(screen.getByText('Results for ferns')).toBeVisible()
      await expect.element(reviews).toBeInViewport()
      const reply = screen.getByRole('article', {name: 'Reply to: Explain this page'})
      expect(within(reply).getByText('Edited the page')).toBeVisible()
      expect(within(reply).getByText('9 actions')).toBeVisible()
      expect(within(reply).getByText('Clicked')).toBeVisible()
      expect(await within(reply).findAllByText('button “Buy the fern”')).toHaveLength(2)
      expect(within(reply).getByText('Styled')).toBeVisible()
      expect(within(reply).getByText('Hovered')).toBeVisible()
      expect(within(reply).getByText('Pressed a key in')).toBeVisible()
      expect(within(reply).getByText('Scrolled')).toBeVisible()
      expect(within(reply).getByText('Added a class to')).toBeVisible()
      expect(within(reply).getByText('Set the text of')).toBeVisible()
      expect(within(reply).getByText('Injected CSS')).toBeVisible()
      expect(within(reply).getAllByRole('img', {name: 'Took a screenshot'})).toHaveLength(2)
      const shot = Screenshot.parse(JSON.parse(String((await toolAnswer(engine, 'c10'))?.content)))
      const plain = shot.result
      const picture = Picture.parse(shot.files.find((part) => Picture.safeParse(part).success))
      const sent = await (await fetch(`data:image/webp;base64,${picture.source.value}`)).blob()
      const seen = await createImageBitmap(sent)
      expect([seen.width, seen.height, sent.size]).toEqual([plain.width, plain.height, plain.files[0].bytes])
      const drawn = document.createElement('canvas')
      drawn.width = seen.width
      drawn.height = seen.height
      const paint = drawn.getContext('2d')
      if (!paint) throw new Error('the test needs a 2d canvas')
      paint.drawImage(seen, 0, 0)
      const colour = (channels: readonly number[]) => channels.slice(0, 3).map((channel) => Math.round(channel / 8))
      const drawnAt = (element: Element) => {
        // oxlint-disable-next-line conciv/no-geometry-in-tests -- the screenshot tool is handed the region it must capture, so the region is the subject rather than a detail
        const box = element.getBoundingClientRect()
        const read = paint.getImageData(Math.round(box.x + box.width / 2), Math.round(box.y + box.height / 2), 1, 1)
        return colour([...read.data])
      }
      expect(drawnAt(panel)).toEqual(colour([0, 120, 220]))
      expect(drawnAt(effect)).not.toEqual(colour([240, 0, 0]))
      const sharp = Screenshot.parse(JSON.parse(String((await toolAnswer(engine, 'c11'))?.content))).result
      expect([sharp.width, sharp.height, sharp.warnings]).toEqual([plain.width * 2, plain.height * 2, undefined])
      await page.viewport(375, 800)
      expect([window.innerWidth, window.innerHeight]).toEqual([375, 800])
    })
  })
})
