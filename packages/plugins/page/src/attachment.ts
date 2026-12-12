import {z} from 'zod'
import type {AttachedSession, BaseContext} from '@conciv/frontend-plugin-api'
import type {PageOperation} from '@conciv/frontend-plugin-api/page'
import {Command, Control, Definition, Outcome} from '@conciv/protocol/page'
import type {PageOperations} from './operations.js'

export type Answering = {
  readonly session: AttachedSession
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

function dispatchCommand(answering: Pick<Answering, 'operations' | 'registered'>) {
  return (command: Command, signal: AbortSignal): Promise<Outcome> => {
    const {action} = command
    if (action.type !== 'operation') return answering.operations.execute({...command, action}, signal)
    const operation = answering.registered().find((entry) => entry.name === action.name)
    if (!operation) return Promise.resolve(UNSUPPORTED)
    return operation.run(action.input, signal).then(
      (value): Outcome => {
        const json = z.json().safeParse(value)
        if (!json.success) return failed('handler-error', `${action.name} returned a value that is not JSON`)
        return {type: 'success', result: {value: json.data, files: []}}
      },
      (cause: unknown) => failed('handler-error', cause),
    )
  }
}

export async function answerCommands(input: Answering, signal: AbortSignal): Promise<void> {
  const client = input.session.server.client
  const rpc = client.rpc(Definition)
  const owner = {sessionId: input.session.id, tabId: input.session.browserTab.id}
  const execute = dispatchCommand(input)
  const ending = new AbortController()
  const ended = AbortSignal.any([signal, ending.signal])
  const outbound: {tail: Promise<unknown>} = {tail: Promise.resolve()}
  const calls = new Map<string, AbortController>()

  const reply = async (requestId: string, outcome: Outcome, stop: AbortSignal): Promise<boolean> => {
    const sent = outbound.tail.then(() => {
      stop.throwIfAborted()
      return rpc.result({...owner, requestId, outcome: z.encode(Outcome, outcome)})
    })
    outbound.tail = sent.catch(() => undefined)
    try {
      await sent
      return true
    } catch (cause) {
      if (!stop.aborted)
        input.log.warn({message: 'page send failed', action: 'page', sessionId: owner.sessionId, cause})
      return false
    }
  }

  const answer = async (requestId: string, abort: AbortController): Promise<void> => {
    const stop = AbortSignal.any([ended, abort.signal])
    try {
      const raw = await rpc.command({...owner, requestId}, {signal: stop})
      if (stop.aborted) return
      const command = Command.safeParse(raw)
      if (!command.success) {
        await reply(requestId, UNSUPPORTED, stop)
        return
      }
      const outcome = await execute(command.data, stop).catch((cause: unknown) => failed('handler-error', cause))
      if (stop.aborted) return
      const sent = await reply(requestId, outcome, stop)
      if (!sent && command.data.queued?.index === -1) abort.abort()
    } catch (cause) {
      if (!stop.aborted)
        input.log.warn({message: 'page command failed', action: 'page', sessionId: owner.sessionId, cause})
    }
  }

  const run = (requestId: string, answering: boolean): void => {
    calls.get(requestId)?.abort()
    calls.delete(requestId)
    if (!answering) return
    const abort = new AbortController()
    calls.set(requestId, abort)
    void answer(requestId, abort).finally(() => {
      if (calls.get(requestId) === abort) calls.delete(requestId)
    })
  }

  try {
    for await (const event of client.event.subscribe({types: [CONTROL], signal: ended})) {
      const control = Control.safeParse(event.data)
      if (!control.success || control.data.tabId !== owner.tabId) continue
      run(control.data.requestId, control.data.type !== 'cancel')
    }
  } catch (cause) {
    if (!ended.aborted)
      input.log.warn({message: 'page event subscription failed', action: 'page', sessionId: owner.sessionId, cause})
  } finally {
    for (const abort of calls.values()) abort.abort()
    ending.abort()
  }
}
