import {expect, test} from '@internal/e2e-utils/fixtures'

test.describe('a plugin that is a folder inside the tanstack start host app', () => {
  test("the hook it declares has already run when the app's own module is evaluated, and the engine serves that plugin too", async ({
    page,
  }) => {
    await expect(page.getByText('Page stamp at load: hooked')).toBeVisible()
    await expect(page.getByRole('button', {name: /conciv chat$/})).toBeVisible()
  })
})
