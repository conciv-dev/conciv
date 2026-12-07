import {readFileSync, writeFileSync} from 'node:fs'
import {join} from 'node:path'
import {expect} from '@playwright/test'
import {test} from '@internal/e2e-utils/fixtures'
import {collectFailures, expectWidgetBoots, loginWidget} from '@internal/e2e-utils/widget'

test.describe('signing in to the widget', () => {
  test.use({signedIn: false})

  test('the user signs in by magic link and the widget opens on a next <ConcivWidget/> page with no error, and the code stays out of the URL after the user edits the page', async ({
    page,
  }) => {
    const failures = collectFailures(page)
    await loginWidget(page)
    await expectWidgetBoots(page, failures)

    const pageFile = join(import.meta.dirname, '..', 'app', 'page.tsx')
    const served = readFileSync(pageFile, 'utf8')
    try {
      writeFileSync(pageFile, served.replace('To get started, edit the page.tsx file.', 'The page was edited.'))
      await expect(page.getByRole('heading', {name: 'The page was edited.'})).toBeVisible()
      expect(page.url()).not.toMatch(/conciv_otp=/)
    } finally {
      writeFileSync(pageFile, served)
    }
  })
})
