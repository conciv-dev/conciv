import {createMemoryHistory} from '@tanstack/react-router'
import {createFakeEngine} from '@internal/test-utils'
import {OpaqueEngineRef} from '@internal/frontend-defaults/engine-ref'

const SESSION = 'ses_docs'

const LABELS = {session: 'conciv demo', model: 'Docs demo'}

export async function startDocsDemo(host: HTMLElement, signal: AbortSignal): Promise<void> {
  const engine = createFakeEngine({
    sessions: [{id: SESSION, title: LABELS.session}],
    harnesses: [
      {
        models: [{id: 'docs', name: LABELS.model}],
        defaultModel: 'docs',
        modelsFailed: false,
        harness: {id: 'docs', name: LABELS.session, imageInput: false, persistentPty: false},
        login: {loggedIn: true},
      },
    ],
  })
  signal.addEventListener('abort', () => engine.dispose(), {once: true})
  const {createConciv} = await import('@conciv/app')
  signal.throwIfAborted()
  const conciv = createConciv({
    engine: OpaqueEngineRef.createInstance('v1', {
      apiBase: engine.apiBase,
      connection: engine.connection,
      history: createMemoryHistory({initialEntries: ['/']}),
    }),
  })
  signal.addEventListener('abort', () => conciv.unmount(), {once: true})
  await conciv.mount(host)
}
