import {errorMessage} from '@conciv/errors'
import type {Plugin} from '@conciv/frontend-plugin-api'
import {usePluginClient} from '../app/engine-provider.js'
import {createWidgetDom, type WidgetDom} from './widget-dom.js'
import {isShadowRoot, useEnvironmentContext} from '@conciv/ui-kit-system'
import {
  type SemanticSnapshot,
  type UiState,
  WidgetDrive,
  type WidgetOutcome,
  type WidgetRequest,
} from '@conciv/protocol/simulation'

const ARROW_KEYS = {up: 'ArrowUp', down: 'ArrowDown', left: 'ArrowLeft', right: 'ArrowRight'} as const

type Performed = UiState | SemanticSnapshot | boolean

function painted(): Promise<void> {
  return new Promise((resolve) => requestAnimationFrame(() => resolve()))
}

async function acted(dom: WidgetDom, action: () => void): Promise<UiState> {
  action()
  await painted()
  return dom.state()
}

function perform(dom: WidgetDom, request: WidgetRequest): Promise<Performed> {
  if (request.type === 'ui.state') return Promise.resolve(dom.state())
  if (request.type === 'ui.snapshot') return Promise.resolve(dom.snapshot())
  if (request.type === 'ui.matches') return Promise.resolve(dom.matches(request.text))
  if (request.type === 'ui.type') return acted(dom, () => dom.type(request))
  if (request.type === 'ui.press') return acted(dom, () => dom.press(request))
  if (request.type === 'ui.enter') return acted(dom, () => dom.press({key: 'enter'}))
  if (request.type === 'ui.arrow') return acted(dom, () => dom.press({key: ARROW_KEYS[request.direction]}))
  if (request.type === 'ui.focus') return acted(dom, () => dom.focus(request.target))
  return acted(dom, () => dom.click(request))
}

async function answer(dom: WidgetDom, request: WidgetRequest): Promise<WidgetOutcome> {
  try {
    return {type: 'success', value: await perform(dom, request)}
  } catch (error) {
    return {type: 'failure', message: errorMessage(error)}
  }
}

const drive: Plugin.Setup = (ctx) => {
  const root = useEnvironmentContext()().getRootNode()
  const dom = createWidgetDom(isShadowRoot(root) ? root : document)
  const ui = usePluginClient().rpc(WidgetDrive)
  const serve = async (): Promise<void> => {
    for await (const call of ui.events.subscribe('call', {signal: ctx.signal})) {
      const outcome = await answer(dom, call.data.request)
      await ui
        .result({requestId: call.data.requestId, outcome})
        .catch((error: unknown) =>
          ctx.log.warn({message: 'drive could not answer the engine', action: 'drive', cause: error}),
        )
    }
  }
  serve().catch((error: unknown) => {
    if (!ctx.signal.aborted) ctx.log.error({message: 'drive stopped answering the engine', action: 'drive', error})
  })
}

export default drive
