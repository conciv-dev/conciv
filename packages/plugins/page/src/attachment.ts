import {z} from 'zod'
import {Mutex} from 'es-toolkit'
import {pageWarning} from './page-warning.js'
import type {ConcivClient} from '@conciv/client'
import type {PageOperations} from './operations.js'
import type {BrowserTabId} from '@conciv/types/chat-types'
import type {BaseContext} from '@conciv/frontend-plugin-api'
import type {PageOperation} from '@conciv/frontend-plugin-api/page'
import {Command, Control, Definition, Outcome} from '@conciv/protocol/page'

export type Answering = {
  readonly signal: AbortSignal
  readonly client: ConcivClient
  readonly tabId: BrowserTabId
  readonly operations: PageOperations
  readonly registered: () => readonly PageOperation[]
  readonly log: BaseContext['log']
}

const CONTROL: `rpc.${typeof Definition.id}.control` = `rpc.${Definition.id}.control`

const UNSUPPORTED: Outcome = {
  type: 'failure',
  code: 'unsupported',
  message:
    'This page does not support the requested page operation. Ask the user to reload the page so it runs the same conciv version as the engine, or use another operation.',
}

function failed(code: string, cause: unknown): Outcome {
  return {type: 'failure', code, message: (cause instanceof Error ? cause.message : String(cause)).slice(0, 2048)}
}

async function dispatchCommand(
  input: Answering,
  {command, signal}: {command: Command; signal: AbortSignal},
): Promise<Outcome> {
  const {action} = command
  try {
    if (action.type !== 'operation') return await input.operations.execute({...command, action}, signal)
    const operation = input.registered().find((entry) => entry.name === action.name)
    if (!operation) return UNSUPPORTED
    const json = z.json().safeParse(await operation.run(action.input, signal))
    if (!json.success) return failed('handler-error', `${action.name} returned a value that is not JSON`)
    return {type: 'success', result: {value: json.data, files: []}}
  } catch (cause) {
    signal.throwIfAborted()
    return failed('handler-error', cause)
  }
}

export function answerCommands(input: Answering): () => void {
  const {client, tabId, log} = input
  const rpc = client.rpc(Definition)
  const ending = new AbortController()
  const ended = AbortSignal.any([input.signal, ending.signal])
  const calls = new Map<string, AbortController>()
  const outbound = new Mutex()
  const warnRead = pageWarning(log, 'page command failed')
  const warnSend = pageWarning(log, 'page send failed')

  const answer = async (requestId: string, controller: AbortController) => {
    const signal = AbortSignal.any([ended, controller.signal])
    try {
      const raw = await rpc.command({tabId, requestId}, {signal})
      signal.throwIfAborted()
      const command = Command.safeParse(raw)
      const outcome = command.success ? await dispatchCommand(input, {command: command.data, signal}) : UNSUPPORTED
      signal.throwIfAborted()
      await outbound.acquire()
      try {
        if (signal.aborted) return
        await rpc.result({tabId, requestId, outcome: z.encode(Outcome, outcome)}, {signal})
      } catch (cause) {
        if (signal.aborted) return
        if (command.data?.queued?.index === -1) controller.abort()
        warnSend({tabId, requestId, cause})
      } finally {
        outbound.release()
      }
    } catch (cause) {
      if (!signal.aborted) warnRead({tabId, requestId, cause})
    } finally {
      if (calls.get(requestId) === controller) calls.delete(requestId)
    }
  }

  const follow = async () => {
    try {
      for await (const event of client.event.subscribe({types: [CONTROL], signal: ended})) {
        if (ended.aborted) return
        const control = Control.safeParse(event.data)
        if (!control.success || control.data.tabId !== tabId) continue
        const {requestId, type} = control.data
        calls.get(requestId)?.abort()
        if (type === 'cancel') {
          calls.delete(requestId)
          continue
        }
        const controller = new AbortController()
        calls.set(requestId, controller)
        void answer(requestId, controller)
      }
    } catch (cause) {
      if (!ended.aborted) log.warn({message: 'page event subscription failed', action: 'page', tabId, cause})
    } finally {
      ending.abort()
      calls.clear()
    }
  }

  void follow()
  return () => ending.abort()
}
