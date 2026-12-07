import {expect} from '@playwright/test'
import {test} from '@internal/e2e-utils/fixtures'
import {collectFailures, expectWidgetBoots, loginWidget} from '@internal/e2e-utils/widget'

test.describe('the widget on a next page', () => {
  test.use({signedIn: false})

  test('the user signs in by magic link while the page is still loading its own code, and the widget opens on a next page with no error', async ({
    page,
  }) => {
    const failures = collectFailures(page)
    const pageCode = Promise.withResolvers<void>()
    await page.route('**/_next/static/chunks/**', async (route) => {
      const response = await route.fetch()
      const body = await response.text()
      if (body.includes('Page hydrated')) await pageCode.promise
      await route.fulfill({response, body})
    })
    await loginWidget(page)

    pageCode.resolve()
    await expect(page.getByText('Page hydrated')).toBeVisible()
    await page.unrouteAll({behavior: 'wait'})
    await expect(page).not.toHaveURL(/conciv_otp=/)
    await expectWidgetBoots(page, failures)
  })
})
