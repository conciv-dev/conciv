import {useLog} from '@conciv/frontend-plugin-api/host'
import {createContext, useContext, type JSX} from 'solid-js'
import {useEngineReachability, type EngineReachability} from '../app/reachability.js'
import {createNoticeStore, type NoticeStore} from './notices.js'
import {errorFix} from './rpc-error-message.js'
import {widgetErrors} from '@conciv/errors'

const NoticeStoreContext = createContext<NoticeStore>()

export function NoticeContextProvider(props: {children: JSX.Element}): JSX.Element {
  const store = createNoticeStore()
  return <NoticeStoreContext.Provider value={store}>{props.children}</NoticeStoreContext.Provider>
}

export function useNotices(): NoticeStore {
  const value = useContext(NoticeStoreContext)
  if (!value) throw widgetErrors.OUTSIDE_PROVIDER({hook: 'useNotices', provider: 'NoticeContextProvider'})
  return value
}

export function NoticeSurface(): JSX.Element {
  const store = useNotices()
  return <div class="relative z-toast h-0">{store.Toaster()}</div>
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
