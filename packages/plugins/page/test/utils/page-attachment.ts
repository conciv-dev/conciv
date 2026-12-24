import {onTestFinished} from 'vitest'
import {z} from 'zod'
import {browserClient, type BrowserClient, type Engine} from '@conciv/backend-test-utils'
import {makeRpcClient, type EngineClient} from '@conciv/client'
import {BrowserTabId} from '@conciv/types/chat-types'
import {Command} from '@conciv/protocol/page'
import {BrowserTabList, type BrowserTabActing} from '@conciv/protocol/schema/browser-tab'

export const TAB = BrowserTabId.parse('tab_11111111-1111-4111-8111-111111111111')

export const SHOT = {
  id: 'file_22222222-2222-4222-8222-222222222222',
  name: 'screenshot.webp',
  mime: 'image/webp',
  data: 'UklGRhoAAABXRUJQVlA4TA0AAAAvAAAAEAcQERGIiP4HAA==',
}

const Asked = z.object({requestId: z.string()})

export const REDACTED_URL = 'http://localhost:3000/checkout?plant=fern&token=%5Bredacted%5D#jwt=%5Bredacted%5D'

export async function openTab(engine: Pick<Engine, 'session'>): Promise<BrowserTabId> {
  const listed = BrowserTabList.parse(await engine.session.tool('browser_tabs_list').call({}))
  return BrowserTabId.parse(listed.tabs[0]?.id)
}

export function widgetClient(engine: Pick<Engine, 'address'>): EngineClient {
  return makeRpcClient(engine.address.apiBase, {token: engine.address.token})
}

export async function actingNow(engine: Pick<Engine, 'address'>, tab: BrowserTabId): Promise<BrowserTabActing[]> {
  const reading = new AbortController()
  const listed = await widgetClient(engine).tabs.acting({tabId: tab}, {signal: reading.signal})
  const first = await listed[Symbol.asyncIterator]().next()
  reading.abort()
  return first.done === true ? [] : first.value
}

type OpenedTab = {
  readonly session: Engine['session']
  readonly id: BrowserTabId
  readonly url: string
  readonly title: string
  readonly visible?: boolean
}

export async function openPage(engine: Engine, opened?: OpenedTab): Promise<BrowserClient> {
  const tab = opened ?? {session: engine.session, id: TAB, url: REDACTED_URL, title: 'Checkout'}
  const page = {id: tab.id, url: tab.url, title: tab.title, focused: true, visible: tab.visible ?? true}
  const shown = await engine.event('tab.opened', {data: {tabId: tab.id}})
  const socket = browserClient(engine.address.apiBase, {token: engine.address.token, page: () => page})
  onTestFinished(() => socket.close())
  await shown.arrived
  return socket
}

type Answered = {value: unknown; files: readonly unknown[]}

type Answer = (command: Command) => Answered | Promise<Answered>

export function nextCommand(engine: Engine) {
  return engine.event('rpc.experimental.page.control', {data: {type: 'command', tabId: TAB}})
}

type Waiting = Awaited<ReturnType<typeof nextCommand>>

export async function answerCommands(engine: Engine, waiting: Waiting, answers: readonly Answer[]): Promise<void> {
  const [answer, ...rest] = answers
  if (answer === undefined) return
  const owner = {tabId: TAB}
  const {requestId} = Asked.parse((await waiting.arrived).data)
  const command = Command.parse(await engine.rpc.call('experimental.page', 'command', {...owner, requestId}))
  const following = rest.length === 0 ? undefined : await nextCommand(engine)
  await engine.rpc.call('experimental.page', 'result', {
    ...owner,
    requestId,
    outcome: {type: 'success', result: await answer(command)},
  })
  if (following !== undefined) await answerCommands(engine, following, rest)
}
