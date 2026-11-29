import {log} from 'evlog'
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
    const init: ConcivInit = {...props}
    handle?.unmount()
    handle = createConciv(init)
    handle
      .mount(el)
      .catch((error: unknown) => log.error({action: 'widget', message: 'the widget failed to mount', error}))
  })
  onCleanup(() => handle?.unmount())
  return el
}
