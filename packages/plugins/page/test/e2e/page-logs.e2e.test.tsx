import {describe, expect} from 'vitest'
import {page, userEvent as realInput} from 'vitest/browser'
import {render, screen} from '@solidjs/testing-library'
import userEvent from '@testing-library/user-event'
import {test} from '@conciv/backend-test-utils'
import type {EngineClient} from '@conciv/client'
import {widgetClient} from '../utils/page-attachment.js'
import {openPage} from '../utils/widget-page.js'

describe('the page plugin in the widget', () => {
  async function widgetEvents(rpc: EngineClient, filter: {text?: string; where?: string}) {
    const where = `source == "client" && (${filter.where ?? 'true'})`
    const {events} = await rpc.logs.query({where, text: filter.text, limit: 50})
    return events.map(({level, message, status, durationMs, data}) => ({
      level,
      message,
      status,
      durationMs,
      ...data,
    }))
  }

  describe('the agent works on a page that is open', () => {
    test('the agent reads what the page logged, at the call site in the app that logged it, and waits for a toast the user brings up, and the page requests and vitals reach the log store', async ({
      createEngine,
    }) => {
      performance.clearResourceTimings()
      const user = userEvent.setup()
      const engine = await openPage(createEngine, {config: {logLevel: 'debug'}})
      const rpc = widgetClient(engine)
      render(() => (
        <main>
          <button
            type="button"
            onClick={(event) => {
              console.info('Fern added to cart')
              event.currentTarget.nextElementSibling?.removeAttribute('hidden')
            }}
          >
            Add the fern
          </button>
          <p id="toast" hidden>
            Added to your cart
          </p>
        </main>
      ))

      const waited = engine.session.tool('page_wait').call({selector: '#toast', state: 'visible'})
      await user.click(screen.getByRole('button', {name: 'Add the fern'}))

      expect(screen.getByText('Added to your cart')).toBeVisible()
      expect(await waited).toEqual({ok: true, state: 'visible'})
      expect(await engine.session.tool('page_console').call({})).toMatchObject({
        entries: expect.arrayContaining([
          expect.objectContaining({
            level: 'info',
            text: 'Fern added to cart',
            source: expect.objectContaining({file: expect.stringContaining('page-logs.e2e.test.tsx')}),
          }),
        ]),
      })

      expect(
        await engine.session.tool('page_eval').call({
          code: [
            'const seen = new Promise((resolve) => new PerformanceObserver((list, observer) => {',
            '  observer.disconnect()',
            '  resolve()',
            "}).observe({type: 'resource'}))",
            "const response = await fetch('/fern-stock.json', {headers: {accept: 'application/json'}})",
            'await response.text()',
            'await seen',
            'return response.status',
          ].join('\n'),
        }),
      ).toEqual({result: 404})
      await expect
        .poll(() => widgetEvents(rpc, {text: 'fern-stock.json'}))
        .toContainEqual(
          expect.objectContaining({
            level: 'warn',
            kind: 'request',
            initiatorType: 'fetch',
            url: expect.stringMatching(/\/fern-stock\.json$/),
            status: 404,
            durationMs: expect.any(Number),
            toolCallId: expect.any(String),
          }),
        )
      expect(
        await widgetEvents(rpc, {
          where: `data.kind == "request" && data.url.startsWith(${JSON.stringify(engine.address.apiBase)})`,
        }),
      ).toEqual([])

      await realInput.click(page.getByText('Added to your cart'))
      await expect
        .poll(() => widgetEvents(rpc, {where: 'data.kind == "vital"'}))
        .toContainEqual(
          expect.objectContaining({
            kind: 'vital',
            message: 'the page measured a web vital',
            formatted: expect.stringMatching(/^[\d,]+ ms$/),
            name: expect.stringMatching(/^(LCP|FCP)$/),
            value: expect.any(Number),
            rating: expect.stringMatching(/^(good|needs-improvement|poor)$/),
          }),
        )
      expect(await widgetEvents(rpc, {where: 'data.kind == "vital"'})).toContainEqual(
        expect.not.objectContaining({toolCallId: expect.anything()}),
      )
    })
  })
})
