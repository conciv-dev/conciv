import {plainLog} from '@internal/log'
import {consoleWrite} from '@internal/log/client'
import {readLogLevel} from '@conciv/types/config-types'
import {createEffect, onCleanup, type JSX} from 'solid-js'
import {isServer} from 'solid-js/web'
import {createConciv, type ConcivHandle, type ConcivInit} from '@conciv/app'

export type {ConcivInit, ConcivSettingsInit} from '@conciv/app'

export type ConcivWidgetProps = ConcivInit

export function ConcivWidget(props: ConcivWidgetProps): JSX.Element {
  if (isServer) return null
  const el = document.createElement('div')
  let handle: ConcivHandle | undefined
  createEffect(() => {
    const init: ConcivInit = {
      id: props.id,
      apiBase: props.apiBase,
      settings: props.settings,
      plugins: props.plugins,
      grabProvider: props.grabProvider,
      engineToken: props.engineToken,
      engine: props.engine,
      logLevel: props.logLevel,
    }
    handle?.unmount()
    handle = createConciv(init)
    handle.mount(el).catch((error: unknown) =>
      plainLog(consoleWrite({level: readLogLevel({config: init.logLevel}), service: 'conciv-solid'})).error(
        'the widget failed to mount',
        {
          action: 'widget',
          cause: error,
        },
      ),
    )
  })
  onCleanup(() => handle?.unmount())
  return el
}
