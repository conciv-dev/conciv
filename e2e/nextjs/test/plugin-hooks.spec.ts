import {readFileSync} from 'node:fs'
import {join} from 'node:path'
import {readTabId, runConciv} from '@internal/e2e-utils/cli'
import {e2eConfigDir, e2eServerLog} from '@internal/e2e-utils/config'
import {expect, test} from '@internal/e2e-utils/fixtures'
import {collectFailures, loginWidget} from '@internal/e2e-utils/widget'

test.describe('the viewport plugin showing the next host page at a phone size', () => {
  test('a media query the page took at module scope matches and fires once when the user picks Phone', async ({
    page,
  }) => {
    await expect(page.getByText('Page media query: desktop after 0 changes')).toBeVisible()

    await page.getByRole('tab', {name: 'Viewport'}).click()
    const panel = page.getByRole('tabpanel', {name: 'Viewport'})
    await panel.getByRole('radiogroup', {name: 'Device'}).getByText('Phone', {exact: true}).click()

    await expect(panel.getByRole('radio', {name: 'Phone'})).toBeChecked()

    await expect(page.getByText('Page media query: phone after 1 change')).toBeVisible()
  })
})

test.describe('overriding a prop of a live React component of the next host page', () => {
  test('the agent overrides the prop and the page shows the new value', async ({page}) => {
    await expect(page.getByRole('heading', {name: 'Featured plant: Fern'})).toBeVisible()
    await expect(page.getByText(/React devtools hook at load: installed, [1-9]\d* renderers?/)).toBeVisible()
    const project = join(import.meta.dirname, '..')
    const tab = await readTabId(project, page)

    const overridden = await runConciv(project, [
      'tools',
      'page',
      'override',
      'props',
      '--selector',
      '#center h2',
      '--path',
      'name',
      '--json',
      '"Moss"',
      '--tab',
      tab,
    ])

    expect(JSON.parse(overridden)).toMatchObject({ok: true, data: {ok: true, target: 'props', path: 'name'}})
    await expect(page.getByRole('heading', {name: 'Featured plant: Moss'})).toBeVisible()
  })
})

test.describe('a plugin whose hook throws on the next host page', () => {
  test.use({signedIn: false})

  test('the page still hydrates, the widget still opens, the other plugins still set up, and the failure is reported', async ({
    page,
  }) => {
    const failures = collectFailures(page)

    await loginWidget(page, '/?hook=boom')

    await expect(page.getByText('Page hydrated')).toBeVisible()

    await page.getByRole('button', {name: /conciv chat$/}).click()

    await expect(page.getByRole('textbox', {name: 'Message the conciv agent'})).toBeVisible()
    await expect(page.getByText('live line first')).toBeVisible()
    await expect(page.getByText('hook boom still set up')).toBeVisible()

    const log = e2eServerLog(e2eConfigDir(test.info().config.configFile), Number(new URL(page.url()).port))
    const ansi = new RegExp(`${String.fromCodePoint(27)}\\[\\d+m`, 'gu')
    const reported = () => readFileSync(log, 'utf8').replaceAll(ansi, '')
    await expect.poll(reported).toContain("the plugin's hooks failed on the page")
    expect(reported()).toContain('plugin: hook-boom')
    expect(failures.pageErrors).toEqual([])
  })
})
