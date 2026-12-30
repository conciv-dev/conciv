import {errors} from '@playwright/test'
import {expect, test} from '@internal/e2e-utils/fixtures'

test.describe('React DevTools on Next.js', () => {
  test('editing a hook in the React tab changes the Next.js page counter', async ({page}) => {
    // oxlint-disable-next-line conciv/max-test-timeout -- on cold Turbopack builds this test waits for hydration, the DevTools tree and host components after scrolling. It exceeded 30s in all three runs (suite times 46.1s, 43.8s and 41.5s).
    test.setTimeout(60_000)
    await expect(page.getByText('Page hydrated')).toBeVisible()
    const counter = page.getByRole('button', {name: /Count is/u})
    await expect(counter).toHaveText('Count is 0')
    await page.getByRole('tab', {name: 'React'}).click()
    const devtools = page.getByTitle('React DevTools').contentFrame()
    const rows = devtools.locator('[data-testname="ComponentTreeListItem"]')
    const firstRow = rows.first()
    const rowTimeout = 20_000
    await firstRow.waitFor({state: 'visible', timeout: rowTimeout})
    await firstRow.hover()
    const component = rows.filter({hasText: 'PageCounter'})
    // oxlint-disable-next-line conciv/no-geometry-in-tests -- wheel takes pixels, so use the DevTools row height to scroll 20 of the 21 visible rows with one row of overlap
    const rowHeight = await firstRow.evaluate((row) => row.getBoundingClientRect().height)
    const rowsPerScroll = 20
    for (let scroll = 0; scroll < 20; scroll++) {
      if (await component.isVisible()) break
      await page.mouse.wheel(0, rowsPerScroll * rowHeight)
      try {
        await component.waitFor({state: 'visible', timeout: 500})
        break
      } catch (error) {
        if (!(error instanceof errors.TimeoutError)) throw error
      }
    }
    await component.waitFor({state: 'visible', timeout: rowTimeout})
    await component.click()

    const hooks = devtools.locator('[data-testname="InspectedElementHooksTree"]')
    const value = hooks.locator('[data-testname="EditableValue"]').first()
    await value.click()
    await value.fill('7')
    await value.press('Enter')
    await expect(counter).toHaveText('Count is 7')
  })
})
