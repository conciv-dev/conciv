import {onCleanup} from 'solid-js'
import {openBrowserDrafts, type DraftStore} from '../runtime/persistence/drafts.js'
import {useEngine} from './engine-provider.js'
import {usePlatform} from './platform.js'
import {createSimpleContext} from './simple-context.js'

export const {use: useDrafts, provider: DraftsProvider} = createSimpleContext({
  name: 'Drafts',
  gate: false,
  init: (): DraftStore | null => {
    const drafts = usePlatform().drafts
    if (drafts === undefined) return null
    if (drafts !== 'browser') return drafts.store
    const {locked} = useEngine()
    const browser = openBrowserDrafts(() => !locked())
    if (browser === null) return null
    onCleanup(browser.close)
    return browser.store
  },
})
