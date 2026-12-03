import {describe, expect, test} from 'vitest'
import {render, screen, within} from '@solidjs/testing-library'
import userEvent from '@testing-library/user-event'
import {createFakeEngine, FakeLLM} from '@internal/test-utils'
import {useFakeEngine} from '@internal/frontend-test-utils'
import {renderTestApp} from '@internal/frontend-test-utils/app'
import {pageTestPlugin} from '../../src/test-utils.js'

describe('the page plugin on the fake engine', () => {
  test('the scripted agent reads and clicks a real element through the page plugin, as on the real engine', async () => {
    const user = userEvent.setup()
    const engine = useFakeEngine(createFakeEngine())
    engine.reply(
      FakeLLM.execute('c1', 'page_text', {selector: 'button'}),
      FakeLLM.execute('c2', 'page_click', {selector: 'button'}),
      FakeLLM.text('The counter went up'),
    )
    render(() => (
      <button type="button" onClick={(event) => (event.currentTarget.textContent = 'Count is 1')}>
        Count is 0
      </button>
    ))
    await renderTestApp({engine, plugins: [pageTestPlugin]})

    await user.type(await screen.findByRole('textbox', {name: 'Message the conciv agent'}), 'Press the counter')
    await user.click(screen.getByRole('button', {name: 'Send message'}))

    const reply = await screen.findByRole('article', {name: 'Reply to: Press the counter'})
    expect(await within(reply).findByText('The counter went up')).toBeVisible()
    expect(screen.getByRole('button', {name: 'Count is 1'})).toBeVisible()
    expect(within(reply).getByText('Clicked')).toBeVisible()
  })
})
