import {render} from 'solid-js/web'
import {ConcivProvider, createBrowserEngine, openBrowserDraftStore} from './frontend-defaults.js'
import {Shell} from './router.js'
import {readSettingsInit} from './data/settings.js'

function start(root: HTMLElement): void {
  const params = new URLSearchParams(window.location.search)
  const engine = createBrowserEngine({apiBase: params.get('core') ?? ''})
  const settings = readSettingsInit(params.get('settings') ?? '')
  render(
    () => (
      <ConcivProvider
        engine={engine.engine}
        connect={engine.connect}
        navigation="browser"
        root={document}
        settings={settings}
        draftStore={openBrowserDraftStore}
        host={root}
      >
        <Shell />
      </ConcivProvider>
    ),
    root,
  )
}

const root = document.getElementById('app')
if (root) start(root)
