import {expect} from '@playwright/test'
import {test} from '@internal/e2e-utils/fixtures'
import {collectFailures, expectWidgetBoots, loginWidget} from '@internal/e2e-utils/widget'

test.describe('signing in to the widget', () => {
  test.use({signedIn: false})

  test('the user signs in by magic link and the widget opens on a next <ConcivWidget/> page with no error, and the code stays out of the URL after the page refreshes from the server', async ({
    page,
  }) => {
    const failures = collectFailures(page)
    await loginWidget(page)
    await expectWidgetBoots(page, failures)

    const host = page.getByRole('main')
    await host.getByRole('button', {name: 'Refresh', exact: true}).click()
    await expect(host.getByText('Server refreshes: 1')).toBeVisible()
    expect(page.url()).not.toMatch(/conciv_otp=/)
  })
})
