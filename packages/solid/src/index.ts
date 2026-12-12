import {createEffect, onCleanup, type JSX} from 'solid-js'
import {isServer} from 'solid-js/web'
import {mountConciv, type ConcivInit} from '@conciv/app'

export type {ConcivInit, ConcivSettingsInit} from '@conciv/app'

export type ConcivWidgetProps = ConcivInit

export function ConcivWidget(props: ConcivWidgetProps): JSX.Element {
  if (isServer) return null
  const el = document.createElement('div')
  let widget: ReturnType<typeof mountConciv> | undefined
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
    widget?.unmount()
    widget = mountConciv(el, init)
  })
  onCleanup(() => widget?.unmount())
  return el
}
