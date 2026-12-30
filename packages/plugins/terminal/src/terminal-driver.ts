import {ORPCError} from '@orpc/client'
import {type Accessor, createSignal, onCleanup, untrack} from 'solid-js'
import type {BaseContext, MountedSession} from '@conciv/frontend-plugin-api'
import {initialTerminalRun, transitionTerminal} from './terminal-machine.js'
import type {LiveTerminal, TerminalEffect, TerminalEvent, TerminalRun} from './terminal-machine.js'

const BUSY_REFUSAL = 'The CLI is busy. Wait for it to finish, then try again.'
const RESTART_FAILED = 'Couldn’t restart the terminal.'

type EventClient = MountedSession['server']['client']

type TerminalDriverInput = {
  readonly toast: (message: string) => void
  readonly savePrefs: (sessionId: string, model: string) => void
  readonly log: BaseContext['log']
}

export type TerminalDriver = {
  readonly state: Accessor<TerminalRun>
  readonly dispatch: (event: TerminalEvent) => void
}

function restartMessage(cause: unknown): string {
  return cause instanceof ORPCError && cause.code === 'BUSY' ? BUSY_REFUSAL : RESTART_FAILED
}

function ptyGone(cause: unknown): boolean {
  return cause instanceof ORPCError && cause.code === 'PTY_NOT_FOUND'
}

export function runTerminal(input: TerminalDriverInput): TerminalDriver {
  const [state, setState] = createSignal(initialTerminalRun)
  let removal: AbortController | undefined
  let disposed = false

  const dispatch = (event: TerminalEvent): void => {
    if (disposed) return

    const previous = untrack(state)
    const next = transitionTerminal(previous, event)

    if (next.state !== previous) setState(next.state)
    for (const effect of next.effects) run(effect)
  }

  const removePty = (session: MountedSession, live: LiveTerminal): void => {
    const controller = new AbortController()
    removal = controller
    void session.server.client.experimental.persistentPty.remove({ptyId: live.ptyId}, {signal: controller.signal}).then(
      () => dispatch({type: 'restart.done'}),
      (cause: unknown) => {
        if (controller.signal.aborted) return
        if (ptyGone(cause)) {
          dispatch({type: 'restart.done'})
          return
        }
        input.log.error({message: 'removing the session terminal failed', action: 'terminal', error: cause})
        dispatch({type: 'restart.failed', message: restartMessage(cause)})
      },
    )
  }

  const run = (effect: TerminalEffect): void => {
    if (effect.type === 'remove-pty') {
      if (effect.live) removePty(effect.session, effect.live)
      else dispatch({type: 'restart.done'})

      return
    }

    if (effect.type === 'toast') return input.toast(effect.message)
    input.savePrefs(effect.sessionId, effect.model)
  }

  onCleanup(() => {
    disposed = true
    removal?.abort()
  })

  return {state, dispatch}
}

export async function followDeletedSessions(
  client: EventClient,
  forget: (sessionId: string) => void,
  log: BaseContext['log'],
  signal: AbortSignal,
): Promise<void> {
  try {
    for await (const event of client.event.subscribe({types: ['session.deleted'], signal})) {
      if (event.type === 'session.deleted') forget(event.data.sessionID)
    }
  } catch (cause) {
    if (!signal.aborted) log.warn({message: 'stopped following deleted sessions', action: 'terminal', error: cause})
  }
}
