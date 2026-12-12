import {mountWidget} from './widget.js'
import {openBrowserDraftStore} from './runtime/persistence/drafts.js'
import {readSettingsInit} from './data/settings.js'

const root = document.getElementById('app')
const params = new URLSearchParams(window.location.search)
if (root)
  mountWidget(
    {document: root},
    {
      engine: {kind: 'browser', apiBase: params.get('core') ?? ''},
      navigation: 'browser',
      settings: readSettingsInit(params.get('settings') ?? ''),
      draftStore: openBrowserDraftStore,
    },
  )
