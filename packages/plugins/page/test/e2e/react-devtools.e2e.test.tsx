import {describe, expect} from 'vitest'
import {page} from 'vitest/browser'
import {screen} from '@solidjs/testing-library'
import userEvent from '@testing-library/user-event'
import {test} from '@conciv/backend-test-utils'
import {openPage} from '../utils/widget-page.js'

describe('the React DevTools panel where the page has no React', () => {
  test('the widget lists no React tab and the settings page offers no React row, because the page it sits on renders none', async ({
    createEngine,
  }) => {
    const user = userEvent.setup()
    await openPage(createEngine)

    expect(await screen.findByRole('tab', {name: 'Chat'})).toBeVisible()
    await expect.element(page.getByRole('tab', {name: 'React'})).not.toBeInTheDocument()

    await user.click(await screen.findByRole('link', {name: 'Settings'}))

    expect(await screen.findByRole('heading', {name: 'Settings'})).toBeVisible()
    await expect.element(page.getByRole('switch', {name: 'React DevTools panel'})).not.toBeInTheDocument()
  })
})
