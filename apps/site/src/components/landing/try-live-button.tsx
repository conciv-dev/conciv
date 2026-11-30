import {useCallback, useRef, useSyncExternalStore} from 'react'
import {Link, useSearch} from '@tanstack/react-router'
import {Button} from '@/components/ui/button'
import {CONNECTION_CHANGED_EVENT, type EventBusClientState} from '@conciv/types/event-bus'
import {panelCommands} from '@/lib/panel-commands'
import {tryButtonLabel} from '@/lib/try-state'

function useConcivConnected(): boolean {
  const connected = useRef(false)
  const subscribe = useCallback((onChange: () => void) => {
    const follow = (event: WindowEventMap[typeof CONNECTION_CHANGED_EVENT]) => {
      connected.current = event.detail.connected
      onChange()
    }
    window.addEventListener(CONNECTION_CHANGED_EVENT, follow)
    return () => window.removeEventListener(CONNECTION_CHANGED_EVENT, follow)
  }, [])
  return useSyncExternalStore(
    subscribe,
    () => connected.current,
    () => false,
  )
}

function useBusState(): EventBusClientState {
  return useSyncExternalStore(panelCommands.subscribe, panelCommands.getState, () => 'idle')
}

export function TryLiveButton() {
  const isConnected = useConcivConnected()
  const busState = useBusState()
  const tryRequested = useSearch({strict: false, select: (search) => search.try === 1})
  return (
    <div className="mt-6">
      <Button variant="default" asChild aria-busy={busState === 'connecting'}>
        <Link
          to="/"
          search={(previous) => ({...previous, try: 1})}
          resetScroll={false}
          onClick={() => {
            if (tryRequested) panelCommands.emit('open', undefined)
          }}
        >
          <span className="size-1.5 rounded-full bg-primary-foreground" aria-hidden />
          {tryButtonLabel({connected: isConnected, pending: busState === 'connecting'})}
        </Link>
      </Button>
    </div>
  )
}
