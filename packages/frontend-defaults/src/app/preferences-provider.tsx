import {usePlatform} from './platform.js'
import {createClientSettings} from '@conciv/client'
import {usePageHost} from './page-host-provider.js'
import {useNotices} from '../shell/notice-context.js'
import {LayerHostContext} from '@conciv/ui-kit-system'
import {useLog} from '@conciv/frontend-plugin-api/host'
import {parseConcivSettings} from '../data/settings.js'
import {useConnected, useRpc} from './engine-provider.js'
import {createEffect, onCleanup, useContext} from 'solid-js'
import {createSimpleContext} from '@conciv/frontend-plugin-api'
import {createPreferences} from '../settings/create-preferences.js'
import {applySchemeClass, applySkin, createHostTheme} from '../lib/color-scheme.js'
import {createLocalPersistence} from '@internal/frontend-app-api/persistence/storage'

function createPreferencesScope() {
  const notices = useNotices()
  const {client, utils} = useRpc()
  const rootNode = usePageHost().root
  const settings = parseConcivSettings(usePlatform().settings ?? {})
  const followingSettings = new AbortController()
  onCleanup(() => followingSettings.abort())
  const preferences = createPreferences({
    settings: createClientSettings(client, 'conciv', followingSettings.signal, useLog()),
    utils,
    connected: useConnected(),
    host: settings,
  })
  const theme = createHostTheme(rootNode instanceof ShadowRoot ? rootNode.host : undefined, () => ({
    colorScheme: preferences.read('colorScheme'),
    skin: preferences.read('skin'),
  }))
  const layerHost = useContext(LayerHostContext)
  const themedOutsideJsx = (): Element[] => {
    const layer = layerHost?.()
    const mountHost = rootNode instanceof ShadowRoot ? rootNode.host : undefined
    return [mountHost, layer instanceof Element ? layer : undefined].filter((element) => element !== undefined)
  }
  createEffect(() => {
    for (const element of themedOutsideJsx()) {
      applySchemeClass(element, theme().scheme)
      applySkin(element, theme().skin)
    }
  })
  const localPersistence = createLocalPersistence({
    onStorageFull: () =>
      notices.notify('Some changes are not being saved', {
        tone: 'danger',
        description: "This browser's storage is full or unavailable, so plugin settings may be lost when you reload.",
      }),
  })
  return {settings, preferences, theme, localPersistence}
}

const preferencesContext = createSimpleContext({name: 'Preferences', gate: false, init: createPreferencesScope})

export const PreferencesProvider = preferencesContext.provider
export const useSettings = () => preferencesContext.use().settings
export const usePreferences = () => preferencesContext.use().preferences
export const useHostTheme = () => preferencesContext.use().theme
export const useLocalPersistence = () => preferencesContext.use().localPersistence
