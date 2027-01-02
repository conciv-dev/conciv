import {createError} from 'evlog'
import {render} from 'solid-js/web'
import {ConcivApp} from './frontend-defaults.js'
import {createPanelProxy} from '@conciv/protocol/widget'
import {type ConcivSettingsInit, readSettingsInit} from '@conciv/types/config-types'

function settingsFromAddress(raw: string): ConcivSettingsInit {
  const read = readSettingsInit(raw)
  if (read.ok) return read.settings
  reportError(
    createError({
      message: 'conciv ignored the settings in the page address',
      why: `The ?settings= value is not widget settings: ${read.detail}`,
      fix: 'Correct the settings the host writes into the widget address. The widget started with its defaults.',
    }),
  )
  return {}
}

function start(root: HTMLElement): void {
  const params = new URLSearchParams(window.location.search)
  render(
    () => (
      <ConcivApp
        platform={{
          engine: {kind: 'address', apiBase: params.get('core') ?? ''},
          id: 'conciv',
          tab: 'claim',
          navigation: 'browser',
          host: {kind: 'document'},
          settings: settingsFromAddress(params.get('settings') ?? ''),
          drafts: 'browser',
          panel: createPanelProxy(),
        }}
      />
    ),
    root,
  )
}

const root = document.getElementById('app')
if (root) start(root)
