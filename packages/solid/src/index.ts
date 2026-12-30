import {isServer} from 'solid-js/web'
import {type ConcivInit, mountConciv} from '@conciv/app'
import {createEffect, type JSX, onCleanup} from 'solid-js'

export type {ConcivInit, ConcivSettingsInit} from '@conciv/app'

export type ConcivWidgetProps = ConcivInit

export function ConcivWidget(props: ConcivWidgetProps): JSX.Element {
  if (isServer) return null
  const el = document.createElement('div')
  createEffect(() => {
    const init: ConcivInit = {
      id: props.id,
      apiBase: props.apiBase,
      settings: props.settings,
      plugins: props.plugins,
      grabProvider: props.grabProvider,
      engineToken: props.engineToken,
      engine: props.engine,
    }
    onCleanup(mountConciv(el, init).unmount)
  })
  return el
}
