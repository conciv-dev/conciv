import {describe, expect, test} from 'vitest'
import {onCleanup} from 'solid-js'
import {createStore, unwrap} from 'solid-js/store'
import {render} from '@solidjs/testing-library'
import {persistStore} from '@internal/frontend-app-api/persistence/persist'
import {makeDraftWriteChain} from '../../src/pane/draft-storage.js'
import {openBrowserDrafts} from '../../src/runtime/persistence/drafts.js'

describe('a draft typed as the pane unmounts', () => {
  test('is persisted whole and read back by the next pane', async () => {
    const sessionId = `ses_${crypto.randomUUID()}`
    const typed = 'the sentence typed in the tick the pane goes away'
    let drafts: ReturnType<typeof openBrowserDrafts> = null
    let read: Promise<unknown> = Promise.resolve()
    let type: (text: string) => void = () => undefined

    const PaneDraft = () => {
      const store = drafts
      if (!store) throw new Error('the pane has no draft store')
      const [document, setDocument] = createStore<{draft: {text: string} | null}>({draft: null})
      const keep = makeDraftWriteChain()
      const stored = store.getItem(sessionId)
      const writeDocument = () => stored.then(() => store.setDocument(sessionId, unwrap(document.draft)))
      const persisted = persistStore({
        store: document,
        setStore: setDocument,
        name: sessionId,
        storage: {getItem: () => null, setItem: () => {}, removeItem: () => {}},
        delay: 0,
        serialize: (value) => JSON.stringify(value.draft),
        deserialize: () => ({draft: null}),
        write: () => keep(writeDocument),
      })
      read = stored
      type = (text) => persisted.setStore('draft', {text})
      return null
    }

    const DraftsPane = () => {
      drafts = openBrowserDrafts(() => true)
      if (!drafts) throw new Error('the browser draft store did not open')
      onCleanup(drafts.dispose)
      return <PaneDraft />
    }

    const pane = render(() => <DraftsPane />)
    await read
    type(typed)
    pane.unmount()

    const reopened = openBrowserDrafts(() => true)
    if (!reopened) throw new Error('the browser draft store did not reopen')
    await expect.poll(() => reopened.getItem(sessionId)).toContain(typed)
    reopened.dispose()
  })
})
