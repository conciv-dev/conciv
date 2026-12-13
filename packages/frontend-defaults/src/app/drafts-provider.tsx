import {onCleanup} from 'solid-js'
import {openBrowserDrafts, type DraftStore} from '../runtime/persistence/drafts.js'
import {useEngine} from './engine-provider.js'
import {usePlatform} from './platform.js'
import {createSimpleContext} from './simple-context.js'

export const {use: useDrafts, provider: DraftsProvider} = createSimpleContext({
  name: 'Drafts',
  gate: false,
  init: (): {readonly store: DraftStore | null} => {
    const drafts = usePlatform().drafts
    if (drafts === undefined) return {store: null}
    if (drafts !== 'browser') return {store: drafts.store}
    const {locked} = useEngine()
    const browser = openBrowserDrafts(() => !locked())
    if (browser === null) return {store: null}
    onCleanup(browser.close)
    return {store: browser.store}
  },
})
