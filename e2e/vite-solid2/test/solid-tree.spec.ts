import {expect, test} from '@internal/e2e-utils/fixtures'
import {locateThroughPageTool, treeThroughPageTool} from '@internal/e2e-utils/page-tools'
import {collectFailures, expectWidgetBoots, loginWidget} from '@internal/e2e-utils/widget'

test.describe('reading a Solid 2 host through the page tools', () => {
  test.use({signedIn: false})

  test('the page plugin reads this host exactly, down to a For row, and never reads the widget', async ({page}) => {
    const failures = collectFailures(page)
    await loginWidget(page)
    await expectWidgetBoots(page, failures)
    await page.getByRole('button', {name: 'Add a row'}).click()

    const located = await locateThroughPageTool(page, '[data-testid="row-b"]')
    expect(located.component).toBe('<Row>')
    expect(located.exact).toBe(true)
    expect(located.source).toMatchObject({file: expect.stringMatching(/App\.tsx$/)})
    expect(located.source?.line ?? 0).toBeGreaterThan(0)

    const tree = await treeThroughPageTool(page)
    expect(tree.map((node) => node.component)).toEqual(expect.arrayContaining(['<App>', '<Panel>', '<Row>']))
    expect(tree.some((node) => /conciv/i.test(node.component))).toBe(false)

    const panel = await treeThroughPageTool(page, '[data-testid="panel"]')
    expect(panel.map((node) => node.component)).toEqual(expect.arrayContaining(['<Panel>', '<Row>']))
    expect(panel.map((node) => node.component)).not.toContain('<Banner>')
  })
})
