import {render} from 'solid-js/web'
import {Deferred} from 'effect'
import {consoleWrite, startWidgetLog} from '@internal/log/client'
import type {WidgetApi} from '@conciv/protocol/widget'
import {ConcivApp, createBrowserEngine, openBrowserDraftStore} from './frontend-defaults.js'
import {readSettingsInit} from './data/settings.js'

function start(root: HTMLElement): void {
  const params = new URLSearchParams(window.location.search)
  const log = startWidgetLog(new AbortController().signal, {
    fallback: consoleWrite({level: 'error', service: 'conciv-widget'}),
  })
  const engine = createBrowserEngine({apiBase: params.get('core') ?? '', logLayer: log.layer})
  render(
    () => (
      <ConcivApp
        platform={{
          engine: engine.engine,
          connect: engine.connect,
          navigation: 'browser',
          root: document,
          settings: readSettingsInit(params.get('settings') ?? ''),
          draftStore: openBrowserDraftStore,
          log,
          widget: Deferred.makeUnsafe<WidgetApi>(),
        }}
      />
    ),
    root,
  )
}

const root = document.getElementById('app')
if (root) start(root)
