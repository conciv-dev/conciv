import {render} from 'solid-js/web'
import {Deferred} from 'effect'
import type {WidgetApi} from '@conciv/protocol/widget'
import {ConcivApp, openBrowserDraftStore} from './frontend-defaults.js'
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
          root: document,
          settings: readSettingsInit(params.get('settings') ?? ''),
          draftStore: openBrowserDraftStore,
          widget: Deferred.makeUnsafe<WidgetApi>(),
        }}
      />
    ),
    root,
  )
}

const root = document.getElementById('app')
if (root) start(root)
