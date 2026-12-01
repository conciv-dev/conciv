import {createContext, lazy, Suspense, use, useState, type ReactNode} from 'react'
import {ClientOnly, getRouteApi} from '@tanstack/react-router'
import type {LiveWidgetState} from '@/lib/mount-live-widget'
import {useIsMobile} from '@/lib/use-is-mobile'
import {useMediaQuery} from '@/lib/use-media-query'

const LiveWidget = lazy(() => import('@/lib/live-widget'))
const rootRoute = getRouteApi('__root__')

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

export function LiveWidgetMount() {
  const isMobile = useIsMobile()
  const narrow = useMediaQuery('(width < 48rem)')
  const {playgroundFrame, docsPage} = rootRoute.useRouteContext()
  if (isMobile || playgroundFrame || (docsPage && narrow)) return null
  return (
    <ClientOnly>
      <Suspense fallback={null}>
        <LiveWidget key={docsPage ? 'docs' : 'site'} docs={docsPage} />
      </Suspense>
    </ClientOnly>
  )
}
