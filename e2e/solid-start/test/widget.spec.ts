import {test} from '@internal/e2e-utils/fixtures'
import {collectFailures, expectConcivRanBeforeHost, expectWidgetBoots, loginWidget} from '@internal/e2e-utils/widget'

test.describe('signing in to the widget', () => {
  test.use({signedIn: false})

  test('the user signs in by magic link and the widget opens on a solid start page with no error, with conciv already present when the app ran its own first module', async ({
    page,
  }) => {
    const failures = collectFailures(page)
    await loginWidget(page)
    await expectWidgetBoots(page, failures)
    await expectConcivRanBeforeHost(page)
  })
})
