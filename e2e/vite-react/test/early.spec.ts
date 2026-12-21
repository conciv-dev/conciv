import {spawn} from 'node:child_process'
import {readFileSync} from 'node:fs'
import {join} from 'node:path'
import {text} from 'node:stream/consumers'
import {e2eConfigDir, e2eServerLog} from '@internal/e2e-utils/config'
import {expect, test} from '@internal/e2e-utils/fixtures'
import {collectFailures, loginWidget} from '@internal/e2e-utils/widget'
import type {Page} from '@playwright/test'

function runConciv(args: readonly string[]): Promise<string> {
  const project = join(import.meta.dirname, '..')
  const conciv = join(project, '.conciv', 'bin', 'conciv')
  const env = {PATH: process.env.PATH, HOME: process.env.HOME, CONCIV_HOME: process.env.CONCIV_HOME}
  return text(spawn(process.execPath, [conciv, ...args], {cwd: project, env}).stdout)
}

async function tabOf(page: Page): Promise<string> {
  await expect
    .poll(async () => JSON.parse(await runConciv(['tools', 'tabs'])))
    .toMatchObject({data: {tabs: expect.arrayContaining([expect.objectContaining({href: page.url()})])}})
  const listed = await runConciv(['tools', 'tabs'])
  return new RegExp(`"(?:tab|id)":"(tab_[^"]+)"[^{}]*"href":"${page.url()}"`).exec(listed)?.[1] ?? ''
}

test.describe('the viewport plugin showing the vite react host page at a phone size', () => {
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

test.describe('overriding a prop of a live React component of the vite react host page', () => {
  test('the agent overrides the prop and the page shows the new value', async ({page}) => {
    await expect(page.getByRole('heading', {name: 'Featured plant: Fern'})).toBeVisible()
    const tab = await tabOf(page)

    const overridden = await runConciv([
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

test.describe('a plugin whose early half throws on the vite react host page', () => {
  test.use({signedIn: false})

  test('the page still works, the widget still opens, the other plugins still set up, and the failure is reported', async ({
    page,
  }) => {
    const failures = collectFailures(page)

    await loginWidget(page, '/?early=boom')

    await expect(page.getByRole('heading', {name: 'Get started'})).toBeVisible()
    await page.getByRole('button', {name: 'Count is 0'}).click()
    await expect(page.getByRole('button', {name: 'Count is 1'})).toBeVisible()

    await page.getByRole('button', {name: /conciv chat$/}).click()

    await expect(page.getByRole('textbox', {name: 'Message the conciv agent'})).toBeVisible()
    await expect(page.getByText('live line first')).toBeVisible()
    await expect(page.getByText('early boom still set up')).toBeVisible()

    const log = e2eServerLog(e2eConfigDir(test.info().config.configFile), Number(new URL(page.url()).port))
    const reported = () => readFileSync(log, 'utf8').replaceAll(/\u001b\[\d+m/gu, '')
    await expect.poll(reported).toContain('the plugin could not start early')
    expect(reported()).toContain('plugin: early-boom')
    expect(failures.pageErrors).toEqual([])
  })
})
