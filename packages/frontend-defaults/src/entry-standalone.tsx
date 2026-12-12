import {render} from 'solid-js/web'
import {Deferred} from 'effect'
import type {WidgetApi} from '@conciv/protocol/widget'
import {BrowserTabId} from '@conciv/protocol/schema/browser-tab'
import {ConcivApp, createBrowserEngine, openBrowserDraftStore} from './frontend-defaults.js'
import {readSettingsInit} from './data/settings.js'

function start(root: HTMLElement): void {
  const params = new URLSearchParams(window.location.search)
  const browserTab = BrowserTabId.parse(`tab_${crypto.randomUUID()}`)
  const engine = createBrowserEngine({apiBase: params.get('core') ?? '', browserTab})
  render(
    () => (
      <ConcivApp
        platform={{
          engine: engine.engine,
          connect: engine.connect,
          navigation: 'browser',
          browserTab,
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
