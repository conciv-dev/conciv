import {describe, expect, onTestFinished} from 'vitest'
import {page, userEvent as realInput} from 'vitest/browser'
import {render, screen, within} from '@solidjs/testing-library'
import userEvent from '@testing-library/user-event'
import {Dynamic} from 'solid-js/web'
import {z} from 'zod'
import {MAGIC_LINK_PARAM} from '@conciv/protocol/magic-link'
import {BrowserTabList} from '@conciv/protocol/schema/browser-tab'
import {BrowserTabId, SessionId} from '@conciv/types/chat-types'
import {test, TestLLM} from '@conciv/backend-test-utils'
import {aiErrors} from '@conciv/errors'
import {renderTestApp} from '@internal/frontend-test-utils/app'
import {pageTestPlugin} from '../../src/test-utils.js'
import {actingNow, widgetClient} from '../utils/page-attachment.js'
import {openPage} from '../utils/widget-page.js'
import basketReader from '../fixtures/plugins/basket-reader.js'
import pageComment from '../fixtures/plugins/page-comment.js'

describe('the page plugin in the widget', () => {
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
      await engine.reply(
        pageCall('c1', 'click', {selector: '#buy'}),
        pageCall('c2', 'setstyle', {selector: '#buy', prop: 'color', value: 'red'}),
        pageCall('c3', 'hover', {selector: '#shipping'}),
        pageCall('c4', 'fill', {selector: '#search', value: 'ferns'}),
        pageCall('c5', 'press', {selector: '#search', key: 'Enter'}),
        pageCall('c6', 'scroll', {selector: '#reviews'}),
        pageCall('c7', 'addclass', {selector: '#fern', class: 'sold-out'}),
        pageCall('c8', 'settext', {selector: '#title', text: 'Fern shop'}),
        pageCall('c9', 'css', {text: '#promo { display: none }'}),
        pageCall('c10', 'screenshot', {}),
        pageCall('c11', 'screenshot', {dpr: 2}),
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
        </main>
      ))
      const reviews = page.getByRole('heading', {name: 'Reviews'})
      await expect.element(reviews).not.toBeInViewport()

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
      const sharp = Screenshot.parse(JSON.parse(String((await toolAnswer(engine, 'c11'))?.content))).result
      expect([sharp.width, sharp.height, sharp.warnings]).toEqual([plain.width * 2, plain.height * 2, undefined])
      await page.viewport(375, 800)
      expect([window.innerWidth, window.innerHeight]).toEqual([375, 800])
    })
  })

  describe('the user stops the agent from the page', () => {
    test('two clicks on the page while the agent works stop the reply, in a test that starts at the configured 1280x800 again after one that shrank the viewport', async ({
      createEngine,
    }) => {
      expect([window.innerWidth, window.innerHeight]).toEqual([1280, 800])
      const user = userEvent.setup()
      const engine = await openPage(createEngine)
      const click = await engine.gate()
      await engine.reply(pageCall('c1', 'click', {selector: '#buy'}), TestLLM.text('Never shown'))
      render(() => (
        <button type="button" id="buy">
          Buy the fern
        </button>
      ))

      await user.click(await screen.findByRole('button', {name: 'Explain this page'}))
      await click.started
      const answer = await engine.gate()
      await click.release()
      await answer.started
      const mask = await screen.findByRole('status', {name: 'Agent is using this page'})
      await user.click(mask)
      await user.click(mask)

      expect(await screen.findByRole('separator', {name: 'Stopped'})).toBeVisible()
      await answer.release()
      await engine.reply(TestLLM.text('Back at it'))
      await user.type(screen.getByRole('textbox', {name: 'Message the conciv agent'}), 'Go on')
      await user.click(screen.getByRole('button', {name: 'Send message'}))
      expect(await screen.findByText('Back at it')).toBeVisible()
      expect(screen.queryByText('Never shown')).not.toBeInTheDocument()
    })
  })

  describe("the agent's mask leaves the page", () => {
    test("with a short page task timeout the agent's mask goes away on its own while the reply still waits", async ({
      createEngine,
    }) => {
      const user = userEvent.setup()
      const engine = await openPage(createEngine, {page: {...pageTestPlugin, options: {taskTimeoutMs: 50}}})
      const click = await engine.gate()
      await engine.reply(pageCall('c1', 'click', {selector: '#buy'}), TestLLM.text('The fern is in the cart'))
      render(() => (
        <button type="button" id="buy">
          Buy the fern
        </button>
      ))

      await user.click(await screen.findByRole('button', {name: 'Explain this page'}))
      await click.started
      const answer = await engine.gate()
      const masked = screen.findByRole('status', {name: 'Agent is using this page'})
      await click.release()
      const mask = await masked
      await answer.started

      await expect.element(mask).not.toBeInTheDocument()
      await answer.release()
      const reply = await screen.findByRole('article', {name: /^Reply to:/})
      expect(await within(reply).findByText('The fern is in the cart')).toBeVisible()
    })

    test("an outside agent's script types, pauses and clicks under one agent's mask, which goes once the call has answered; an agent acting from its own session raises a notice with its name whose Stop ends that call and the notice goes, on its next call Open shows its session and the notice goes, and with the panel closed the launcher raises the alert until another client stops the call, and a call still running when the engine restarts leaves nothing acting on the page once the engine is back, with no notice and no launcher alert left, and is answered with the engine-stopped error", async ({
      createEngine,
    }) => {
      const engine = await openPage(createEngine)
      render(() => (
        <form>
          <label>
            Name
            <input id="name" />
          </label>
          <button type="button" id="buy">
            Buy the fern
          </button>
        </form>
      ))
      const masked = screen.findByRole('status', {name: 'Agent is using this page'})
      const script = [
        `await external_page_fill({selector: '#name', value: 'Ada'})`,
        `try { await external_page_wait({selector: '#never', state: 'visible', timeout: 1500}) } catch {}`,
        `await external_page_click({selector: '#buy'})`,
        `return 'bought'`,
      ].join('\n')
      const answered = engine.outside({session: SessionId.parse(engine.session.id)}).execute(script)
      const mask = await masked
      await expect.element(screen.getByRole('textbox', {name: 'Name'})).toHaveValue('Ada')
      expect(mask).toBeInTheDocument()
      const answer = await answered
      expect(answer.isError).not.toBe(true)
      await expect.element(mask).not.toBeInTheDocument()
      expect(screen.queryByRole('status', {name: /is acting on this page$/})).not.toBeInTheDocument()
      const user = userEvent.setup()
      const [{tab}] = z.tuple([z.object({tab: BrowserTabId}).loose()]).parse(await engine.outside().tabs())
      const agent = engine.outside({client: 'Claude Code', tab})
      const waitOnPage = `await external_page_wait({selector: '#never', state: 'visible', timeout: 30000})`
      const acting = page.getByRole('status', {name: 'Claude Code is acting on this page'})
      const alerted = 'Open conciv chat, Claude Code is acting on this page'
      const first = agent.execute(waitOnPage)
      const notice = await screen.findByRole('status', {name: 'Claude Code is acting on this page'})
      await user.click(within(notice).getByRole('button', {name: 'Stop'}))
      await first
      await expect.element(acting).not.toBeInTheDocument()
      const second = agent.execute(waitOnPage)
      const reraised = await screen.findByRole('status', {name: 'Claude Code is acting on this page'})
      await user.click(within(reraised).getByRole('button', {name: 'Open'}))
      const agentSession = (await actingNow(engine, tab))[0]?.sessionId
      expect(agentSession).not.toBe(engine.session.id)
      await expect.element(acting).not.toBeInTheDocument()

      await user.click(screen.getByRole('button', {name: 'Close chat'}))
      expect(await screen.findByRole('button', {name: alerted})).toBeVisible()
      await widgetClient(engine).chat.stop({sessionId: SessionId.parse(agentSession)})
      await second
      expect(await screen.findByRole('button', {name: 'Open conciv chat'})).toBeVisible()
      const third = agent.execute(waitOnPage)
      await screen.findByRole('button', {name: alerted})
      await engine.restart()
      expect(await actingNow(engine, tab)).toEqual([])
      await expect.element(acting).not.toBeInTheDocument()
      await expect.element(page.getByRole('button', {name: /is acting on this page$/})).not.toBeInTheDocument()
      const ended = JSON.parse((await third).content.map((part) => (part.type === 'text' ? part.text : '')).join(''))
      expect(ended).toEqual({error: {message: aiErrors.ENGINE_STOPPED({name: 'execute_typescript'}).message}})
    })
  })

  describe('the agent fills in a form on the page', () => {
    test('the agent reads the controls, types, picks, ticks, fills a whole form and a note, and submits by selector and by ref, and the page captures it keeps hold no card number, password or tracker url', async ({
      createEngine,
    }) => {
      const user = userEvent.setup()
      const engine = await openPage(createEngine)
      await engine.reply(
        pageCall('c1', 'snapshot', {selector: '#signup'}),
        pageCall('c2', 'fill', {ref: 'v1', value: 'ada@example.com'}),
        pageCall('c3', 'click', {ref: 'v2'}),
        pageCall('c4', 'fill', {selector: '#name', value: 'Ada'}),
        pageCall('c5', 'select', {selector: '#size', value: 'Large'}),
        pageCall('c6', 'check', {selector: '#gift'}),
        pageCall('c7', 'uncheck', {selector: '#news'}),
        pageCall('c8', 'submit', {selector: '#name'}),
        pageCall('c9', 'fill_form', {
          fields: [
            {type: 'text', selector: '#street', value: '12 Fern Lane'},
            {type: 'select', selector: '#day', value: 'Tuesday'},
            {type: 'check', selector: '#door', checked: true},
          ],
        }),
        pageCall('c10', 'fill', {selector: '#note', value: 'Happy birthday'}),
        pageCall('c11', 'fill', {selector: '#card', value: '4242 4242 4242 4242'}),
        pageCall('c12', 'fill', {selector: '#password', value: 'hunter2'}),
        TestLLM.text('The order is placed'),
      )
      render(() => (
        <main>
          <form
            id="signup"
            onSubmit={(event) => {
              event.preventDefault()
              event.currentTarget.append(
                `Thanks for joining, ${String(new FormData(event.currentTarget).get('email'))}`,
              )
            }}
          >
            <input name="email" aria-label="Email" />
            <button type="submit">Join</button>
          </form>
          <form
            onSubmit={(event) => {
              event.preventDefault()
              const order = new FormData(event.currentTarget)
              event.currentTarget.append(
                `Order placed for ${String(order.get('name'))}, ${String(order.get('size'))} pot, ${order.get('gift') ? 'gift wrapped' : 'no wrap'}, ${order.get('news') ? 'with news' : 'no news'}`,
              )
            }}
          >
            <label>
              Your name
              <input id="name" name="name" />
            </label>
            <label>
              Pot size
              <select id="size" name="size">
                <option value="small">Small</option>
                <option value="large">Large</option>
              </select>
            </label>
            <label>
              <input id="gift" name="gift" type="checkbox" />
              Gift wrap
            </label>
            <label>
              <input id="news" name="news" type="checkbox" checked />
              Send me news
            </label>
          </form>
          <form>
            <label>
              Street
              <input id="street" />
            </label>
            <label>
              Delivery day
              <select id="day">
                <option value="monday">Monday</option>
                <option value="tuesday">Tuesday</option>
              </select>
            </label>
            <label>
              <input id="door" type="checkbox" />
              Leave at the door
            </label>
            <div id="note" role="textbox" aria-label="Gift note" contentEditable />
            <input
              id="card"
              aria-label="Card number"
              autocomplete="cc-number"
              style={{'background-image': 'url(https://tracker.example.com/card.gif)'}}
            />
            <input id="password" type="password" aria-label="Password" />
          </form>
        </main>
      ))

      const finished = await engine.event('session.execution.succeeded')
      await user.click(await screen.findByRole('button', {name: 'Explain this page'}))

      await finished.arrived
      expect(await screen.findByText('The order is placed')).toBeVisible()
      expect(screen.getByText('Thanks for joining, ada@example.com')).toBeVisible()
      expect(screen.getByRole('textbox', {name: 'Your name'})).toHaveValue('Ada')
      expect(screen.getByRole('combobox', {name: 'Pot size'})).toHaveValue('large')
      expect(screen.getByRole('checkbox', {name: 'Gift wrap'})).toBeChecked()
      expect(screen.getByRole('checkbox', {name: 'Send me news'})).not.toBeChecked()
      expect(screen.getByText('Order placed for Ada, large pot, gift wrapped, no news')).toBeVisible()
      expect(screen.getByRole('textbox', {name: 'Street'})).toHaveValue('12 Fern Lane')
      expect(screen.getByRole('combobox', {name: 'Delivery day'})).toHaveValue('tuesday')
      expect(screen.getByRole('checkbox', {name: 'Leave at the door'})).toBeChecked()
      expect(screen.getByRole('textbox', {name: 'Gift note'})).toHaveTextContent('Happy birthday')
      const reply = screen.getByRole('article', {name: 'Reply to: Explain this page'})
      expect(within(reply).getByText('Captured a snapshot')).toBeVisible()
      expect(within(reply).getByText('11 actions')).toBeVisible()
      expect(within(reply).getAllByText('Typed into')).toHaveLength(5)
      expect(within(reply).getByText('Clicked')).toBeVisible()
      expect(within(reply).getByText('Selected')).toBeVisible()
      expect(within(reply).getByText('Checked')).toBeVisible()
      expect(within(reply).getByText('Unchecked')).toBeVisible()
      expect(within(reply).getByText('Submitted')).toBeVisible()
      expect(within(reply).getByText('Filled the form')).toBeVisible()
      const captures = JSON.stringify(
        await engine.rpc.call('experimental.page', 'captures.list', {sessionId: engine.session.id}),
      )
      expect(captures).toContain('Card number')
      expect(captures).toContain('Password')
      expect(captures).not.toContain('4242 4242 4242 4242')
      expect(captures).not.toContain('hunter2')
      expect(captures).not.toContain('tracker.example.com')
    })
  })

  describe('the agent plays a list of actions on the page', () => {
    test('a played list answers each action in the reply, and a queued list answers at once and the page plays it after', async ({
      createEngine,
    }) => {
      const user = userEvent.setup()
      const engine = await openPage(createEngine)
      await engine.reply(
        pageCall('c1', 'queue', {
          actions: [
            {tool: 'page_fill', selector: '#name', value: 'Ada'},
            {tool: 'page_click', selector: '#save'},
          ],
        }),
        pageCall('c2', 'queue_async', {
          actions: [
            {tool: 'page_fill', selector: '#name', value: 'Grace'},
            {tool: 'page_click', selector: '#save'},
          ],
        }),
        TestLLM.text('Saving your names'),
        TestLLM.text('Grace is saved too'),
      )
      render(() => (
        <form
          onSubmit={(event) => {
            event.preventDefault()
            const saved = document.createElement('p')
            saved.textContent = `Saved ${String(new FormData(event.currentTarget).get('name'))}`
            event.currentTarget.append(saved)
          }}
        >
          <input id="name" name="name" aria-label="Your name" />
          <button id="save" type="submit">
            Save
          </button>
        </form>
      ))

      const finished = await engine.event('session.execution.succeeded')
      await user.click(await screen.findByRole('button', {name: 'Explain this page'}))

      await finished.arrived
      expect(await screen.findByText('Saving your names')).toBeVisible()
      expect(screen.getByText('Saved Ada')).toBeVisible()
      const reply = screen.getByRole('article', {name: 'Reply to: Explain this page'})
      expect(within(reply).getByText('Played page actions')).toBeVisible()
      expect(await screen.findByText('Saved Grace')).toBeVisible()
      await expect.element(page.getByText('Queued page actions finished', {exact: true})).toBeVisible()
      await expect.element(page.getByText('Grace is saved too', {exact: true})).toBeVisible()
      expect(within(reply).getAllByText('Queued page actions', {exact: true})).toHaveLength(1)
      expect(JSON.stringify((await engine.requests()).at(-1)?.messages)).toContain('finished: 2 played, 0 failed')
    })
  })

  describe('the element inspector', () => {
    test('the user holds Alt to inspect the page and Esc leaves it', async ({createEngine}) => {
      await page.viewport(1280, 800)
      const user = userEvent.setup()
      await openPage(createEngine)
      render(() => (
        <button type="button" id="buy">
          Buy the fern
        </button>
      ))
      const buy = screen.getByRole('button', {name: 'Buy the fern'})
      await user.click(buy)
      expect(buy).toHaveFocus()

      await user.keyboard('{Alt>}')
      await expect
        .element(page.getByText('Inspecting · click to open source · Esc to exit', {exact: true}))
        .toBeVisible()
      await user.keyboard('{Escape}')

      await expect
        .element(page.getByText('Inspecting · click to open source · Esc to exit', {exact: true}))
        .not.toBeInTheDocument()
      await user.keyboard('{/Alt}')
      expect(buy).toHaveFocus()
      expect(page.getByText('Inspecting · click to open source · Esc to exit', {exact: true}).query()).toBeNull()
    })

    test('the agent turns the highlight effect on and the inspector opens on the page, it reports itself on, and Esc leaves it and the effect is listed off', async ({
      createEngine,
    }) => {
      const user = userEvent.setup()
      const engine = await openPage(createEngine)
      const effect = engine.session.tool('page_effect')
      await engine.reply(
        pageCall('c1', 'effect', {action: 'enable', effect: 'highlight'}),
        TestLLM.text('The highlight is on'),
      )

      const finished = await engine.event('session.execution.succeeded')
      await user.click(await screen.findByRole('button', {name: 'Explain this page'}))

      await finished.arrived
      expect(await screen.findByText('The highlight is on')).toBeVisible()
      await expect
        .element(page.getByText('Inspecting · click to open source · Esc to exit', {exact: true}))
        .toBeVisible()
      const reply = screen.getByRole('article', {name: 'Reply to: Explain this page'})
      expect(within(reply).getByText('Drove an effect')).toBeVisible()
      expect(await effect.call({action: 'report', effect: 'highlight'})).toEqual({effect: 'highlight', enabled: true})

      await user.click(screen.getByRole('textbox', {name: 'Message the conciv agent'}))
      await realInput.keyboard('{Escape}')
      await expect
        .element(page.getByText('Inspecting · click to open source · Esc to exit', {exact: true}))
        .not.toBeInTheDocument()
      expect(await effect.call({action: 'list'})).toEqual({
        effects: [
          {
            name: 'highlight',
            description: 'outline the element under the pointer and open its source on click',
            enabled: false,
          },
        ],
      })
      expect(screen.getByRole('textbox', {name: 'Message the conciv agent'})).toBeVisible()
      expect(screen.queryByRole('button', {name: 'Open conciv chat'})).not.toBeInTheDocument()
    })
  })

  describe('the page stays one page while the user switches chats', () => {
    test('after a switch the page answers the chat the user picked, and the chat they left still reaches the page', async ({
      createEngine,
    }) => {
      const user = userEvent.setup()
      const engine = await createEngine({}, {plugins: ['@internal/plugin-page']})
      const alpha = await engine.newSession('Alpha')
      const bravo = await engine.newSession('Bravo')
      const opened = await engine.event('tab.opened')
      await renderTestApp({engine, plugins: [pageTestPlugin], initialEntries: [`/panel/${bravo.id}?open=true`]})
      await opened.arrived
      expect(await bravo.tool('page_route').call({})).toMatchObject({pathname: '/'})

      await user.click(await screen.findByRole('button', {name: 'Session options', description: 'Bravo'}))
      await user.click(await screen.findByRole('button', {name: 'Session: Bravo'}))
      await user.click(await screen.findByRole('option', {name: /^Alpha, Edited/}))
      expect(await screen.findByText('Switched to Alpha')).toBeVisible()

      expect(await alpha.tool('page_route').call({})).toMatchObject({pathname: '/'})
      expect(await bravo.tool('page_route').call({})).toMatchObject({pathname: '/'})
    })
  })

  describe('the user grabs an element for the agent', () => {
    async function pictureCorner(webp: string): Promise<number[]> {
      const bitmap = await createImageBitmap(await (await fetch(`data:image/webp;base64,${webp}`)).blob())
      const canvas = new OffscreenCanvas(1, 1)
      const context = canvas.getContext('2d')
      context?.drawImage(bitmap, 0, 0)
      return [...(context?.getImageData(0, 0, 1, 1).data ?? [])]
    }

    test('the picked element is a note drawn with its picture in the composer, which takes focus, the agent gets its sentence and its picture with the message, and one sent alone reads as a note', async ({
      createEngine,
    }) => {
      await page.viewport(1280, 800)
      const user = userEvent.setup()
      const engine = await openPage(createEngine)
      await engine.reply(TestLLM.text('That button buys the fern'), TestLLM.text('That is the same button'))
      render(() => (
        <section style={{'background-color': 'rgb(17, 17, 17)', color: 'white'}}>
          <button type="button" id="buy" style={{background: 'transparent', color: 'inherit'}}>
            Buy the fern
          </button>
        </section>
      ))

      await user.click(await screen.findByRole('button', {name: 'More composer actions'}))
      await user.click(await screen.findByRole('menuitem', {name: 'Select an element from the page'}))
      // oxlint-disable-next-line conciv/no-forced-click -- the picker turns page pointer events off while it picks; approved by the maintainer
      await realInput.click(screen.getByRole('button', {name: 'Buy the fern'}), {force: true})
      const notes = await screen.findByRole('list', {name: 'Notes'})
      expect(await within(notes).findByRole('button', {name: 'Open grabbed element'})).toBeVisible()
      await expect.element(screen.getByRole('textbox', {name: 'Message the conciv agent'})).toHaveFocus()
      await user.keyboard('What does this do?')
      await user.click(screen.getByRole('button', {name: 'Send message'}))

      expect(await screen.findByText('That button buys the fern')).toBeVisible()
      const sent = screen.getByRole('list', {name: 'Notes on this message'})
      expect(await within(sent).findByRole('button', {name: 'Open grabbed element'})).toBeVisible()
      expect((await engine.requests()).at(-1)?.messages.at(-1)).toMatchObject({
        role: 'user',
        content: [
          {
            type: 'text',
            content: expect.stringMatching(
              /^What does this do\?\n+The user referenced the grabbed element \[<button id="buy" type="button">Buy the fern<\/button>/,
            ),
          },
          {type: 'image', source: {type: 'data', mimeType: 'image/webp', value: expect.any(String)}},
        ],
      })
      const content = (await engine.requests()).at(-1)?.messages.at(-1)?.content
      const picture = Array.isArray(content) ? content.find((part) => part.type === 'image') : undefined
      const corner = await pictureCorner(picture?.type === 'image' ? picture.source.value : '')
      expect(corner.slice(0, 3).every((channel) => channel < 40)).toBe(true)
      expect(corner[3]).toBe(255)

      await user.click(screen.getByRole('button', {name: 'More composer actions'}))
      await user.click(await screen.findByRole('menuitem', {name: 'Select an element from the page'}))
      // oxlint-disable-next-line conciv/no-forced-click -- the picker turns page pointer events off while it picks; approved by the maintainer
      await realInput.click(screen.getByRole('button', {name: 'Buy the fern'}), {force: true})
      const staged = await screen.findByRole('list', {name: 'Notes'})
      expect(await within(staged).findByRole('button', {name: 'Open grabbed element'})).toBeVisible()
      await user.click(screen.getByRole('button', {name: 'Send message'}))
      expect(await screen.findByText('That is the same button')).toBeVisible()
      expect(screen.getByRole('article', {name: 'You: 1 note'})).toBeVisible()
    })
  })

  describe('a composer note from a page comment', () => {
    test('the user picks an element of the page to comment on, the note lands in the composer, and the agent gets the comment on that element', async ({
      createEngine,
    }) => {
      const user = userEvent.setup({delay: null})
      const engine = await openPage(createEngine, {plugins: [{id: 'page-comment', plugin: pageComment}]})
      await engine.reply(TestLLM.text('It is green now'))
      render(() => (
        <button type="button" id="buy">
          Buy the fern
        </button>
      ))

      const input = await screen.findByRole('textbox', {name: 'Message the conciv agent'})
      await user.click(await screen.findByRole('button', {name: 'Comment on the page'}))
      await realInput.keyboard('{Escape}')
      await realInput.click(screen.getByRole('button', {name: 'Buy the fern'}))
      expect(screen.queryByRole('list', {name: 'Notes'})).not.toBeInTheDocument()
      expect(screen.queryByRole('button', {name: 'Open conciv chat'})).not.toBeInTheDocument()
      expect(input).toBeVisible()

      await user.click(await screen.findByRole('button', {name: 'Comment on the page'}))
      // oxlint-disable-next-line conciv/no-forced-click -- the picker turns page pointer events off while it picks; approved by the maintainer
      await realInput.click(screen.getByRole('button', {name: 'Buy the fern'}), {force: true})
      const notes = await screen.findByRole('list', {name: 'Notes'})
      expect(within(notes).getByText('Make this button green')).toBeVisible()
      expect(within(notes).getByText('Page comment')).toBeVisible()
      await expect.element(input).toHaveFocus()

      await user.keyboard('Do it')
      await user.keyboard('{Enter}')
      const reply = await screen.findByRole('article', {name: 'Reply to: Do it'})
      expect(await within(reply).findByText('It is green now')).toBeVisible()
      expect(
        within(screen.getByRole('list', {name: 'Notes on this message'})).getByText('Make this button green'),
      ).toBeVisible()
      const sent = JSON.stringify((await engine.requests())[0]?.messages.at(-1))
      expect(sent).toContain('The user made the following comment regarding')
      expect(sent).toContain('Buy the fern')
      expect(sent).toContain('Make this button green')
    })
  })

  describe('the agent reads a page with shadow roots of its own', () => {
    test('the agent reads into the host shadow root and never into the widget overlay', async ({createEngine}) => {
      const engine = await openPage(createEngine)
      render(() => (
        <section
          id="card"
          ref={(card) => {
            card
              .attachShadow({mode: 'open'})
              .append(Object.assign(document.createElement('p'), {id: 'inside', textContent: 'Water once a week'}))
          }}
        />
      ))
      expect(await engine.session.tool('page_effect').call({action: 'enable', effect: 'highlight'})).toMatchObject({
        enabled: true,
      })
      await expect
        .element(page.getByText('Inspecting · click to open source · Esc to exit', {exact: true}))
        .toBeVisible()

      expect(await engine.session.tool('page_text').call({selector: '#inside'})).toEqual({text: 'Water once a week'})
      expect(await engine.session.tool('page_exists').call({selector: 'kbd'})).toEqual({exists: false, count: 0})
    })
  })

  describe('the agent reads the address of a tab with secrets in it', () => {
    test('with the panel never opened and no router to vouch for the path, the tab the page reports and the route the page plugin answers both keep the redacted query and the hash route as the page wrote it and lose only the path, so the token in the query, the token in the hash and the login code a magic link carries reach neither', async ({
      createEngine,
    }) => {
      const address = new URL(location.href)
      onTestFinished(() => history.replaceState(null, '', address.href))
      const engine = await openPage(createEngine, {panelClosed: true})
      expect(await screen.findByRole('button', {name: 'Open conciv chat', expanded: false})).toBeVisible()

      const search = '?plant=fern&token=%5Bredacted%5D'
      const vouched = `${address.origin}/${search}#/dashboard?jwt=%5Bredacted%5D`
      const reported = await engine.event('tab.updated', {data: {tab: {url: vouched}}})
      history.replaceState(
        null,
        '',
        `${address.pathname}?plant=fern&token=abc123#/dashboard?jwt=xyz789&${MAGIC_LINK_PARAM}=654321`,
      )
      expect(new URL(location.href).hash).toContain(`${MAGIC_LINK_PARAM}=654321`)
      await reported.arrived
      const listed = await engine.session.tool('browser_tabs_list').call({})
      expect(listed).toMatchObject({tabs: [{url: vouched, focused: true, visible: true}]})
      const route = await engine.session.tool('page_route').call({})
      expect(route).toEqual({
        pathname: '/',
        search,
        href: vouched,
        title: document.title,
        state: 'visible',
      })
      const answers = JSON.stringify({listed, route})
      expect(answers).not.toContain(MAGIC_LINK_PARAM)
      expect(answers).not.toContain('654321')
      expect(answers).not.toContain('abc123')
      expect(answers).not.toContain('xyz789')
    })
  })

  describe('a plugin adds its own page operation', () => {
    test('the operation reads the page, and a name no plugin registered is refused', async ({createEngine}) => {
      const engine = await openPage(createEngine, {plugins: [{id: 'basket-reader', plugin: basketReader}]})
      await expect.element(page.getByText('Basket reader ready')).toBeVisible()
      render(() => (
        <ul id="basket">
          <li>Boston fern</li>
          <li>Snake plant</li>
        </ul>
      ))

      const listed = BrowserTabList.parse(await engine.session.tool('browser_tabs_list').call({}))
      const basket = {sessionId: engine.session.id, tabId: listed.tabs[0]?.id, input: {}, reading: true}
      expect(await engine.rpc.call('experimental.page', 'operate', {...basket, name: 'basket.read'})).toEqual({
        plants: ['Boston fern', 'Snake plant'],
      })
      expect(await engine.rpc.failure('experimental.page', 'operate', {...basket, name: 'basket.empty'})).toMatchObject(
        {
          message: expect.stringContaining('This page does not support the requested page operation'),
        },
      )
    })
  })

  describe('the agent reads the controls of a page', () => {
    test('the snapshot lists only the real controls, once each: an element named after a built-in is skipped, a labelled control stands for its label, and a label with no control stays', async ({
      createEngine,
    }) => {
      const engine = await openPage(createEngine)
      render(() => (
        <section id="sale">
          <Dynamic component="constructor">Spring sale</Dynamic>
          <button type="button">Buy</button>
          <label>
            <input type="checkbox" />
            Gift wrap
          </label>
          <label for="coupon">Coupon</label>
          <input id="coupon" />
          <label>Delivery</label>
        </section>
      ))

      expect(screen.getByRole('button', {name: 'Buy'})).toBeVisible()
      expect(screen.getByRole('checkbox', {name: 'Gift wrap'})).toBeVisible()
      expect(screen.getByRole('textbox', {name: 'Coupon'})).toBeVisible()
      expect(await engine.session.tool('page_snapshot').call({selector: '#sale'})).toMatchObject({
        nodes: [
          {role: 'button', name: 'Buy'},
          {role: 'checkbox', name: 'Gift wrap'},
          {role: 'textbox', name: 'Coupon'},
          {role: 'label', name: 'Delivery'},
        ],
      })
    })
  })

  describe('the agent reads host content', () => {
    test('exists, query, text and markup answer for the host section, and a selector that also matches the widget picks the host element only', async ({
      createEngine,
    }) => {
      const engine = await openPage(createEngine)
      render(() => (
        <section id="plants">
          <h2>Ferns</h2>
          <button type="button" id="buy">
            Buy the fern
          </button>
        </section>
      ))

      expect(screen.getByRole('heading', {name: 'Ferns'})).toBeVisible()
      expect(await engine.session.tool('page_exists').call({selector: '#plants button'})).toEqual({
        exists: true,
        count: 1,
      })
      expect(await engine.session.tool('page_query').call({selector: '#plants button'})).toMatchObject({
        count: 1,
        elements: [{tagName: 'button', id: 'buy'}],
      })
      expect(await engine.session.tool('page_text').call({selector: '#plants'})).toEqual({text: 'FernsBuy the fern'})
      expect(await engine.session.tool('page_dom').call({selector: '#plants'})).toEqual({
        html: '<section id="plants"><h2>Ferns</h2><button type="button" id="buy">Buy the fern</button></section>',
      })
      expect(await screen.findByRole('button', {name: 'Send message'})).toBeVisible()
      expect(await engine.session.tool('page_text').call({selector: 'button'})).toEqual({text: 'Buy the fern'})
    })
  })

  describe('the agent reads the page during a reply', () => {
    test('the thread shows a card for the read and one for the read that failed', async ({createEngine}) => {
      const user = userEvent.setup()
      const engine = await openPage(createEngine)
      await engine.reply(
        pageCall('c1', 'text', {selector: '#plants'}),
        pageCall('c2', 'text', {selector: '#sold-out'}),
        TestLLM.text('The fern is in stock'),
      )
      render(() => (
        <section id="plants">
          <h2>Ferns</h2>
        </section>
      ))

      const finished = await engine.event('session.execution.succeeded')
      await user.click(await screen.findByRole('button', {name: 'Explain this page'}))

      await finished.arrived
      expect(await screen.findByText('The fern is in stock')).toBeVisible()
      const reply = screen.getByRole('article', {name: 'Reply to: Explain this page'})
      const read = within(reply).getByRole('button', {name: /Read the text/})
      expect(within(read).getByText('Read the text')).toBeVisible()
      expect(within(read).getByText('#plants')).toBeVisible()
      expect(within(read).getByRole('img', {name: 'succeeded'})).toBeVisible()
      const failed = within(reply).getByRole('button', {name: /Page text/})
      expect(within(failed).getByText('[page.invalid-args] no element for selector #sold-out')).toBeVisible()
    })
  })

  describe('the agent works on a page that is open', () => {
    test('the agent reads a plain attribute while a password and a one-time code stay masked in every read', async ({
      createEngine,
    }) => {
      const engine = await openPage(createEngine)
      render(() => (
        <form id="login">
          <label>
            City <input id="city" name="city" placeholder="Lisbon" />
          </label>
          <label>
            Password <input id="password" name="password" type="password" value="hunter2" />
          </label>
          <label>
            Code <input id="code" name="code" autocomplete="one-time-code" value="123456" />
          </label>
        </form>
      ))

      expect(screen.getByRole('textbox', {name: 'Code'})).toHaveValue('123456')

      expect(await engine.session.tool('page_attr').call({selector: '#city', attribute: 'placeholder'})).toEqual({
        value: 'Lisbon',
      })
      expect(await engine.session.tool('page_value').call({selector: '#password'})).toEqual({value: '***'})
      expect(await engine.session.tool('page_value').call({selector: '#code'})).toEqual({value: '***'})
      expect(await engine.session.tool('page_attr').call({selector: '#password', attribute: 'value'})).toEqual({
        value: '***',
      })
      const markup = await engine.session.tool('page_dom').call({selector: '#login'})
      expect(markup).not.toMatchObject({html: expect.stringContaining('hunter2')})
      expect(markup).not.toMatchObject({html: expect.stringContaining('123456')})
      expect(await engine.session.tool('page_snapshot').call({selector: '#login'})).toMatchObject({
        nodes: expect.arrayContaining([
          expect.objectContaining({role: 'textbox', name: 'Password', value: '***'}),
          expect.objectContaining({role: 'textbox', name: 'Code', value: '***'}),
        ]),
      })
    })
  })

  describe('the page plugin is configured with an element as its root', () => {
    test('the agent finds, reads and edits only what is inside the root, and the page outside stays as it was', async ({
      createEngine,
    }) => {
      const engine = await openPage(createEngine, {config: {plugins: [['conciv.page', {root: '#shop'}]]}})
      render(() => (
        <main>
          <section id="shop">
            <h2>Ferns</h2>
            <button type="button">Buy the fern</button>
          </section>
          <section id="garden">
            <h2>Cacti</h2>
            <button type="button">Buy the cactus</button>
          </section>
        </main>
      ))

      expect(screen.getByRole('button', {name: 'Buy the cactus'})).toBeVisible()
      expect(await engine.session.tool('page_query').call({selector: 'button'})).toMatchObject({
        count: 1,
        elements: [{tagName: 'button'}],
      })
      expect(await engine.session.tool('page_exists').call({selector: '#garden'})).toEqual({exists: false, count: 0})
      expect(await engine.session.tool('page_dom').call({})).toEqual({
        html: '<section id="shop"><h2>Ferns</h2><button type="button">Buy the fern</button></section>',
      })
      expect(await engine.session.tool('page_settext').call({selector: 'h2', text: 'Sold out'})).toEqual({ok: true})
      expect(screen.getByRole('heading', {name: 'Sold out'})).toBeVisible()
      expect(screen.getByRole('heading', {name: 'Cacti'})).toBeVisible()
    })
  })

  describe('the page plugin is configured with a same-origin frame as its root', () => {
    test('the agent reads the frame address, runs code in the frame, reads what it logs, styles it, inspects it and reloads it', async ({
      createEngine,
    }) => {
      const user = userEvent.setup()
      const engine = await openPage(createEngine, {
        config: {plugins: [['conciv.page', {root: '#preview'}]]},
      })
      render(() => (
        <main>
          <p>Outside the preview</p>
          <iframe
            id="preview"
            sandbox="allow-same-origin allow-scripts"
            title="Shop preview"
            srcdoc={[
              '<title>Fern shop</title><h1>Ferns</h1>',
              `<button type='button' onclick="console.info('Fern added in the frame')">Buy the fern</button>`,
              '<script>',
              "addEventListener('load', () => setTimeout(() => {",
              "console.info('Fern shop loaded');",
              "document.body.insertAdjacentHTML('beforeend', '<p>Shop ready</p>')",
              '}))',
              '</script>',
            ].join('')}
          />
        </main>
      ))
      const frame = page.frameLocator(page.getByTitle('Shop preview'))
      await expect.element(frame.getByText('Shop ready')).toBeVisible()
      await frame.getByRole('button', {name: 'Buy the fern'}).click()

      expect(await engine.session.tool('page_console').call({})).toMatchObject({
        entries: [
          expect.objectContaining({level: 'info', text: 'Fern shop loaded'}),
          expect.objectContaining({level: 'info', text: 'Fern added in the frame'}),
        ],
      })
      expect(await engine.session.tool('page_route').call({})).toMatchObject({href: 'about:srcdoc', title: 'Fern shop'})
      expect(await engine.session.tool('page_text').call({selector: 'h1'})).toEqual({text: 'Ferns'})
      expect(await engine.session.tool('page_eval').call({code: 'document.title'})).toEqual({result: 'Fern shop'})

      expect(await engine.session.tool('page_effect').call({action: 'enable', effect: 'highlight'})).toMatchObject({
        enabled: true,
      })
      await frame.getByRole('heading', {name: 'Ferns'}).hover({force: true})
      await expect.element(page.getByText('<h1>', {exact: true})).toBeVisible()
      await user.hover(screen.getByText('Outside the preview'))
      await expect.element(page.getByText('<h1>', {exact: true})).not.toBeInTheDocument()
      expect(page.getByText('<p>', {exact: true}).query()).toBeNull()
      expect(await engine.session.tool('page_effect').call({action: 'disable', effect: 'highlight'})).toMatchObject({
        enabled: false,
      })

      expect(await engine.session.tool('page_css').call({text: 'button { display: none }'})).toEqual({ok: true})
      await expect.element(frame.getByText('Buy the fern')).not.toBeVisible()
      expect(await screen.findByRole('button', {name: 'Send message'})).toBeVisible()
      expect(await engine.session.tool('page_settext').call({selector: 'h1', text: 'Sold out'})).toEqual({ok: true})
      await expect.element(frame.getByRole('heading', {name: 'Sold out'})).toBeVisible()

      expect(await engine.session.tool('page_reload').call({})).toMatchObject({initiated: true})
      await expect.element(frame.getByRole('heading', {name: 'Ferns'})).toBeVisible()
      await expect.element(frame.getByText('Shop ready')).toBeVisible()
      await frame.getByRole('button', {name: 'Buy the fern'}).click()
      expect(await engine.session.tool('page_console').call({})).toMatchObject({
        entries: [
          expect.objectContaining({level: 'info', text: 'Fern shop loaded'}),
          expect.objectContaining({level: 'info', text: 'Fern added in the frame'}),
        ],
      })
    })
  })

  describe('the page plugin is configured with a root that matches nothing', () => {
    test('a page tool fails at once naming the root, and works once the page renders it', async ({createEngine}) => {
      const engine = await openPage(createEngine, {config: {plugins: [['conciv.page', {root: '#shop'}]]}})

      expect(await engine.session.tool('page_text').failure({selector: 'h2'})).toMatchObject({
        message: expect.stringContaining('No element on the page matches the page root #shop'),
      })
      render(() => (
        <section id="shop">
          <h2>Ferns</h2>
        </section>
      ))
      expect(await engine.session.tool('page_text').call({selector: 'h2'})).toEqual({text: 'Ferns'})
    })
  })
})
