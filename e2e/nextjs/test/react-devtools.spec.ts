import {expect, test} from '@internal/e2e-utils/fixtures'

test.describe('React DevTools on Next.js', () => {
  test('editing a hook in the React tab changes the Next.js page counter', async ({page}) => {
    await expect(page.getByText('Page hydrated')).toBeVisible()
    const counter = page.getByRole('button', {name: /Count is/u})
    await expect(counter).toHaveText('Count is 0')
    await page.getByRole('tab', {name: 'React'}).click()
    const devtools = page.getByTitle('React DevTools').contentFrame()
    const rows = devtools.locator('[data-testname="ComponentTreeListItem"]')
    const rowTimeout = 20_000
    await rows.first().waitFor({state: 'visible', timeout: rowTimeout})
    await devtools.getByPlaceholder('Search (text or /regex/)').fill('PageCounter')
    const component = rows.filter({hasText: 'PageCounter'})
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
