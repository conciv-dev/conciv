import {createContext, use, useState, type ReactNode} from 'react'
import type {LiveWidgetState} from '@/lib/mount-live-widget'

const UNMOUNTED: LiveWidgetState = {starting: false, widget: undefined, connected: false}

const LiveWidgetContext = createContext<{
  readonly state: LiveWidgetState
  readonly report: (state: LiveWidgetState) => void
}>({state: UNMOUNTED, report: () => {}})

export function LiveWidgetProvider({children}: {children: ReactNode}) {
  const [state, report] = useState(UNMOUNTED)
  return <LiveWidgetContext value={{state, report}}>{children}</LiveWidgetContext>
}

export function useLiveWidget(): LiveWidgetState {
  return use(LiveWidgetContext).state
}

export function useReportLiveWidget(): (state: LiveWidgetState) => void {
  return use(LiveWidgetContext).report
}
