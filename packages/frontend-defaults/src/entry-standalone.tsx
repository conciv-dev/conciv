import {render} from 'solid-js/web'
import {Deferred} from 'effect'
import type {WidgetApi} from '@conciv/protocol/widget'
import {ConcivApp} from './frontend-defaults.js'
import {readSettingsInit} from './data/settings.js'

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
          settings: readSettingsInit(params.get('settings') ?? ''),
          drafts: 'browser',
          widget: Deferred.makeUnsafe<WidgetApi>(),
        }}
      />
    ),
    root,
  )
}

const root = document.getElementById('app')
if (root) start(root)
