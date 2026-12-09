import {useRouter} from '@tanstack/solid-router'
import {createContext, createEffect, useContext, type JSX} from 'solid-js'
import {useEngineReachability, type EngineReachability} from '../app/reachability.js'
import type {LocalPersistence} from '@internal/frontend-app-api/persistence/storage'
import {createNoticeStore, type NoticeStore} from './notices.js'
import {errorFix} from './rpc-error-message.js'
import {widgetErrors} from '@conciv/errors'

const NoticeStoreContext = createContext<NoticeStore>()

export function NoticeContextProvider(props: {localPersistence: LocalPersistence; children: JSX.Element}): JSX.Element {
  const store = createNoticeStore()
  createEffect(() => {
    if (!props.localPersistence.noticePending()) return
    props.localPersistence.acknowledgeNotice()
    store.notify('Some changes are not being saved', {
      tone: 'danger',
      description: "This browser's storage is full or unavailable, so plugin settings may be lost when you reload.",
    })
  })
  return <NoticeStoreContext.Provider value={store}>{props.children}</NoticeStoreContext.Provider>
}

export function useNotices(): NoticeStore {
  const value = useContext(NoticeStoreContext)
  if (!value) throw widgetErrors.OUTSIDE_PROVIDER({hook: 'useNotices', provider: 'NoticeContextProvider'})
  return value
}

export function NoticeSurface(): JSX.Element {
  const store = useNotices()
  return <div class="relative z-2147483646 h-0">{store.Toaster()}</div>
}

export function useReportFailure(): (message: string, error: unknown) => void {
  const notices = useNotices()
  const log = useRouter().options.context.log
  return (message, error) => {
    log.error('a failure was reported to the user', {action: 'notice', detail: message, cause: error})
    notices.notify(message, {tone: 'danger', key: message, description: errorFix(error)})
  }
}

export type EngineNotices = {reachability: EngineReachability; notices: NoticeStore}

export function useEngineNotices(): EngineNotices {
  return {reachability: useEngineReachability(), notices: useNotices()}
}
