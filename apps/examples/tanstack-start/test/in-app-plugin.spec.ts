import {expect, test} from '@internal/e2e-utils/fixtures'
import {loginWidget} from '@internal/e2e-utils/widget'

test.describe('the deploy plugin that lives in this app', () => {
  test.use({signedIn: false})

  test('the hook its engine part declares has already run when the app reads the global, and the widget of the same engine opens on that page', async ({
    page,
  }) => {
    await loginWidget(page)

    await expect(page.getByText('Deploy environment at load: staging')).toBeVisible()
    await expect(page.getByRole('button', {name: /conciv chat$/})).toBeVisible()
  })
})
