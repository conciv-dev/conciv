import {expect} from '@playwright/test'
import {test} from '@internal/e2e-utils/fixtures'
import {collectFailures, expectConcivRanBeforeHost, expectWidgetBoots, loginWidget} from '@internal/e2e-utils/widget'

test.describe('the widget on a next page', () => {
  test.use({signedIn: false})

  test('the user signs in by magic link while the page is still loading its own code, the widget opens on a next page with no error, and on a reload with nothing held back conciv was already present when the page ran its own first module', async ({
    page,
  }) => {
    const failures = collectFailures(page)
    const pageCode = Promise.withResolvers<void>()
    await page.route('**/_next/static/chunks/*hydration-mark*', async (route) => {
      await pageCode.promise
      await route.continue()
    })
    await loginWidget(page)

    pageCode.resolve()
    await expect(page.getByText('Page hydrated')).toBeVisible()
    await page.unrouteAll({behavior: 'wait'})
    await expect(page).not.toHaveURL(/conciv_otp=/)
    await expectWidgetBoots(page, failures)

    await page.reload()
    await expectConcivRanBeforeHost(page)
  })
})
