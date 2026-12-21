import {spawn} from 'node:child_process'
import {join} from 'node:path'
import {text} from 'node:stream/consumers'
import {expect, type Page} from '@playwright/test'

export function runConciv(projectDir: string, args: readonly string[]): Promise<string> {
  const conciv = join(projectDir, '.conciv', 'bin', 'conciv')
  const env = {PATH: process.env.PATH, HOME: process.env.HOME, CONCIV_HOME: process.env.CONCIV_HOME}
  return text(spawn(process.execPath, [conciv, ...args], {cwd: projectDir, env}).stdout)
}

export async function readTabId(projectDir: string, page: Page): Promise<string> {
  await expect
    .poll(async () => JSON.parse(await runConciv(projectDir, ['tools', 'tabs'])))
    .toMatchObject({data: {tabs: expect.arrayContaining([expect.objectContaining({href: page.url()})])}})
  const listed = await runConciv(projectDir, ['tools', 'tabs'])
  return new RegExp(`"(?:tab|id)":"(tab_[^"]+)"[^{}]*"href":"${page.url()}"`).exec(listed)?.[1] ?? ''
}
