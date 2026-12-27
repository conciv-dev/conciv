import {spawn, type ChildProcess} from 'node:child_process'
import open, {type Options} from 'open'

type BrowserChoice =
  | {kind: 'none'}
  | {kind: 'script'; path: string}
  | {kind: 'app'; name: string; args: string[]}
  | {kind: 'platform'}

const SCRIPT_SUFFIX = /\.[cm]?js$/

function readChoice(env: NodeJS.ProcessEnv): BrowserChoice {
  const browser = env.BROWSER ?? ''
  if (browser.toLowerCase() === 'none') return {kind: 'none'}
  if (SCRIPT_SUFFIX.test(browser.toLowerCase())) return {kind: 'script', path: browser}
  if (browser === '' || (process.platform === 'darwin' && browser === 'open')) return {kind: 'platform'}
  const given = env.BROWSER_ARGS ?? ''
  return {kind: 'app', name: browser, args: given === '' ? [] : given.split(' ')}
}

function spawned(child: ChildProcess): Promise<void> {
  return new Promise((resolve, reject) => {
    child.once('error', reject)
    child.once('spawn', () => {
      child.off('error', reject)
      resolve()
    })
  })
}

function settled(child: ChildProcess): Promise<void> {
  return new Promise((resolve, reject) => {
    child.once('error', reject)
    child.once('close', (code) => {
      if (code === null || code === 0) resolve()
      else reject(new Error(`the browser launcher exited with code ${code}`))
    })
  })
}

async function runScript(path: string, url: string, env: NodeJS.ProcessEnv): Promise<void> {
  const child = spawn(process.execPath, [path, url], {detached: true, stdio: 'ignore', env})
  child.unref()
  await spawned(child)
}

async function openWith(url: string, options: Options): Promise<void> {
  const child = await open(url, options)
  if (process.platform !== 'darwin') return
  child.ref()
  await settled(child)
}

export async function openBrowser(url: string, env: NodeJS.ProcessEnv): Promise<void> {
  const choice = readChoice(env)
  if (choice.kind === 'none') return
  if (choice.kind === 'script') return runScript(choice.path, url, env)
  if (choice.kind === 'app') return openWith(url, {app: {name: choice.name, arguments: choice.args}})
  return openWith(url, {})
}
