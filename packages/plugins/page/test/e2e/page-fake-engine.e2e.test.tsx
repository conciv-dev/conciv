import {describe, expect, test} from 'vitest'
import {render, screen, within} from '@solidjs/testing-library'
import userEvent from '@testing-library/user-event'
import {createFakeEngine, FakeLLM} from '@internal/test-utils'
import {useFakeEngine} from '@internal/frontend-test-utils'
import {renderTestApp} from '@internal/frontend-test-utils/app'
import page from '../../src/page.js'
import {builtins} from '../../src/builtins.js'

describe('the scripted agent works the page through the page plugin on the fake engine', () => {
  test('the agent reads the page, clicks Save draft, the button reads Saved, and the reply says so', async () => {
    const user = userEvent.setup()
    const engine = useFakeEngine(await createFakeEngine({plugins: [page]}))
    engine.reply(
      FakeLLM.execute('c1', 'page_snapshot', {}),
      FakeLLM.execute('c2', 'page_click', {selector: '#save-draft'}),
      FakeLLM.text('Saved your draft.'),
    )
    render(() => (
      <button
        type="button"
        id="save-draft"
        onClick={(event) => {
          event.currentTarget.textContent = 'Saved'
        }}
      >
        Save draft
      </button>
    ))
    await renderTestApp({engine, plugins: [...builtins]})

    await user.click(await screen.findByRole('button', {name: 'Explain this page'}))

    const reply = await screen.findByRole('article', {name: 'Reply to: Explain this page'})
    expect(await within(reply).findByText('Saved your draft.')).toBeVisible()
    expect(within(reply).getByText('Clicked')).toBeVisible()
    expect(await within(reply).findByText('button “Save draft”')).toBeVisible()
    expect(screen.getByRole('button', {name: 'Saved'})).toBeVisible()
  })
})
