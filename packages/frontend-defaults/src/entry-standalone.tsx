import {render} from 'solid-js/web'
import {Deferred} from 'effect'
import type {WidgetApi} from '@conciv/protocol/widget'
import {consumeMagicLinkCode} from '@conciv/client/magic-link'
import {ConcivApp, createBrowserEngine, openBrowserDraftStore} from './frontend-defaults.js'
import {readSettingsInit} from './data/settings.js'

function start(root: HTMLElement): void {
  const params = new URLSearchParams(window.location.search)
  const engine = createBrowserEngine({apiBase: params.get('core') ?? ''})
  const loginCode = consumeMagicLinkCode()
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
          loginCode,
          widget: Deferred.makeUnsafe<WidgetApi>(),
        }}
      />
    ),
    root,
  )
}

const root = document.getElementById('app')
if (root) start(root)
