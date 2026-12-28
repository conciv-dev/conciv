import {useLog} from '@conciv/frontend-plugin-api/host'
import type {JSX, ParentProps} from 'solid-js'
import {createStore} from 'solid-js/store'
import {useEngineReachability} from '../app/engine-provider.js'
import type {EngineReachability} from '../app/reachability.js'
import {createAttention, type Attention} from '../app/attention.js'
import {createSimpleContext} from '@conciv/frontend-plugin-api'
import {createNoticeStore, type NoticeStore} from './notices.js'
import {errorFix} from './rpc-error-message.js'
import {useTitleBar} from './title-bar/title-bar.js'

type Announce = (message: string, assertive?: boolean) => void

const BELOW_TITLE_BAR = 'col-start-1 row-start-1 z-raised top-$titlebar-edge'

function createNotices() {
  const [messages, setMessages] = createStore({polite: '', assertive: ''})
  const announce: Announce = (message, assertive = false) => setMessages(assertive ? 'assertive' : 'polite', message)
  return {notices: createNoticeStore(), announce, attention: createAttention(), messages}
}

const {use: useNoticesContext, provider: NoticesContextProvider} = createSimpleContext({
  name: 'Notices',
  gate: false,
  init: createNotices,
})

function LiveRegion(): JSX.Element {
  const {messages} = useNoticesContext()
  return (
    <>
      <div class="sr-only" role="status" aria-live="polite" aria-label="conciv announcements">
        {messages.polite}
      </div>
      <div class="sr-only" role="alert" aria-live="assertive" aria-label="conciv alerts">
        {messages.assertive}
      </div>
    </>
  )
}

export function NoticesProvider(props: ParentProps): JSX.Element {
  return (
    <NoticesContextProvider>
      {props.children}
      <LiveRegion />
    </NoticesContextProvider>
  )
}

export function useNotices(): NoticeStore {
  return useNoticesContext().notices
}

export function useAnnounce(): Announce {
  return useNoticesContext().announce
}

export function useAttention(): Attention {
  return useNoticesContext().attention
}

export function NoticeSurface(): JSX.Element {
  const store = useNotices()
  const layer = useTitleBar() ? BELOW_TITLE_BAR : 'z-toast'
  return <div class={`relative h-0 ${layer}`}>{store.Toaster()}</div>
}

export function useReportFailure(): (message: string, error: unknown) => void {
  const log = useLog()
  const notices = useNotices()
  return (message, error) => {
    log.error({message: 'a failure was reported to the user', action: 'notice', detail: message, error})
    notices.notify(message, {tone: 'danger', key: message, description: errorFix(error)})
  }
}

export type EngineNotices = {reachability: EngineReachability; notices: NoticeStore}

export function useEngineNotices(): EngineNotices {
  return {reachability: useEngineReachability(), notices: useNotices()}
}
