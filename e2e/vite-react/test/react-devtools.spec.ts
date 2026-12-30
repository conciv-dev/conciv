import {spawn} from 'node:child_process'
import {join} from 'node:path'
import {text} from 'node:stream/consumers'
import {expect, test} from '@internal/e2e-utils/fixtures'

test.describe('the React DevTools tab on the vite react host page', () => {
  test('the React tab draws the host page tree, counted from the list itself rather than from the rows on screen, and selecting a component shows the hooks it read and where it is written while the tree stays', async ({
    page,
  }) => {
    const ROW = '[data-testname="ComponentTreeListItem"]'
    await page.getByRole('tab', {name: 'React'}).click()
    const devtools = page.getByTitle('React DevTools').contentFrame()
    const firstRow = devtools.locator(ROW).first()
    await expect(firstRow).toHaveText('App')

    const treeRows = () =>
      firstRow.evaluate((row) => {
        const list = row.parentElement
        // oxlint-disable-next-line conciv/no-geometry-in-tests -- the tree is a third party's virtualized list with no role, label or count of its own, and counting the rows on screen is the false pass this check exists to prevent
        const rowHeight = row.getBoundingClientRect().height
        // oxlint-disable-next-line conciv/no-geometry-in-tests -- the list's own height is every row it holds, rendered or not; see the reason above
        const listHeight = list === null ? 0 : list.getBoundingClientRect().height
        return rowHeight === 0 ? 0 : Math.round(listHeight / rowHeight)
      })

    const counted = await treeRows()
    expect(counted).toBeGreaterThan(0)
    expect(counted).toBeLessThan(50)

    await firstRow.hover()
    await page.mouse.wheel(0, 4000)
    await expect(firstRow).toHaveText('App')
    expect(await treeRows()).toBe(counted)

    await firstRow.click()
    await expect(devtools.locator('[data-testname="InspectedElementHooksTree"]').visible()).toContainText(
      'SyncExternalStore',
    )
    await expect(devtools.locator('[data-testname="InspectedElementView-FormattedSourceString"]').visible()).toHaveText(
      /App\.tsx:\d+/,
    )
    await expect(firstRow).toHaveText('App')
  })

  test('switched off the panel lists no React tab and leaves nothing of the devtools backend on the page hook, and the page tools answer exactly as they did with it on', async ({
    page,
  }) => {
    const project = join(import.meta.dirname, '..')
    const conciv = join(project, '.conciv', 'bin', 'conciv')
    const env = {PATH: process.env.PATH, HOME: process.env.HOME, CONCIV_HOME: process.env.CONCIV_HOME}
    const run = (args: readonly string[]) =>
      text(spawn(process.execPath, [conciv, ...args], {cwd: project, env}).stdout)
    const openTabId = async () => {
      const listed = await run(['tools', 'tabs'])
      return new RegExp(`"(?:tab|id)":"(tab_[^"]+)"[^{}]*"href":"${page.url()}"`).exec(listed)?.[1] ?? ''
    }
    const field = (value: unknown, ...path: readonly string[]): unknown =>
      path.reduce<unknown>(
        (node, key) => (typeof node === 'object' && node !== null ? Reflect.get(node, key) : undefined),
        value,
      )
    const reactTools = async () => {
      const tab = await openTabId()
      const found: unknown = JSON.parse(await run(['tools', 'page', 'find', 'App', '--tab', tab]))
      const located: unknown = JSON.parse(await run(['tools', 'page', 'locate', '--selector', 'h1', '--tab', tab]))
      return {
        total: field(found, 'data', 'total'),
        component: field(located, 'data', 'component'),
        stack: JSON.stringify(field(located, 'data', 'stack')),
      }
    }
    const backendOnHook = () =>
      page.evaluate(() => {
        const hook: unknown = Reflect.get(globalThis, '__REACT_DEVTOOLS_GLOBAL_HOOK__')
        const member = (name: string): unknown =>
          typeof hook === 'object' && hook !== null ? Reflect.get(hook, name) : undefined
        return {
          subscribes: typeof member('sub') === 'function',
          interfaces: member('rendererInterfaces') !== undefined,
        }
      })
    const settings = page.getByRole('link', {name: 'Settings', exact: true})
    const composer = page.getByRole('textbox', {name: 'Message the conciv agent'})

    await page.getByRole('tab', {name: 'React'}).click()
    await expect(
      page.getByTitle('React DevTools').contentFrame().locator('[data-testname="ComponentTreeListItem"]').first(),
    ).toHaveText('App')
    expect(await backendOnHook()).toEqual({subscribes: true, interfaces: true})
    const attached = await reactTools()
    expect(attached).toMatchObject({total: 1, component: 'App'})

    await settings.click()
    const toggle = page.getByRole('switch', {name: 'React DevTools panel'})
    await expect(toggle).toBeChecked()
    await toggle.press(' ')
    await expect(toggle).not.toBeChecked()
    await settings.click()
    await expect(composer).toBeVisible()
    await expect(page.getByRole('tab', {name: 'Chat'})).toBeVisible()
    await expect(page.getByRole('tab', {name: 'React'})).toHaveCount(0)

    await page.reload({waitUntil: 'domcontentloaded'})
    const launcher = page.getByRole('button', {name: /conciv chat$/})
    await expect(launcher).toBeVisible()
    if ((await launcher.getAttribute('aria-expanded')) !== 'true') await launcher.click()
    if ((await settings.getAttribute('aria-current')) === 'page') await settings.click()
    await expect(composer).toBeVisible()
    await expect(page.getByRole('tab', {name: 'Chat'})).toBeVisible()
    await expect(page.getByRole('tab', {name: 'React'})).toHaveCount(0)
    expect(await backendOnHook()).toEqual({subscribes: false, interfaces: false})
    expect(await reactTools()).toEqual(attached)
  })
})

test.describe('editing a component in the React tab', () => {
  test('changing a hook value in the panel changes what the host page shows', async ({page}) => {
    await page.getByRole('tab', {name: 'React'}).click()
    const devtools = page.getByTitle('React DevTools').contentFrame()
    const firstRow = devtools.locator('[data-testname="ComponentTreeListItem"]').first()
    await expect(firstRow).toHaveText('App')
    await firstRow.click()

    const counter = page.getByRole('button', {name: /Count is/u})
    await expect(counter).toHaveText('Count is 0')

    const hooks = devtools.locator('[data-testname="InspectedElementHooksTree"]')
    const value = hooks.locator('[data-testname="EditableValue"]').first()
    await value.click()
    await value.fill('7')
    await value.press('Enter')

    await expect(counter).toHaveText('Count is 7')
  })
})
