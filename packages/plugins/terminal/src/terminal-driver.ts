import {createSignal} from 'solid-js'
import {delay} from 'es-toolkit'
import type {Log} from 'evlog'
import {ORPCError} from '@orpc/client'
import type {MountedSession} from '@conciv/frontend-plugin-api'
import {initialTerminalRun, transitionTerminal} from './terminal-machine.js'
import type {LiveTerminal, TerminalEffect, TerminalEvent} from './terminal-machine.js'

const BUSY_REFUSAL = 'The CLI is busy. Wait for it to finish, then try again.'
const RESTART_FAILED = 'Couldn’t restart the terminal.'

const FOLLOW_RETRY_BASE_MS = 500
const FOLLOW_RETRY_CAP_MS = 30_000

type EventClient = MountedSession['server']['client']

type TerminalDriverInput = {
  readonly toast: (message: string) => void
  readonly savePrefs: (sessionId: string, model: string) => void
  readonly log: Log
  readonly signal: AbortSignal
}

function restartMessage(cause: unknown): string {
  return cause instanceof ORPCError && cause.code === 'BUSY' ? BUSY_REFUSAL : RESTART_FAILED
}

async function removePty(session: MountedSession, live: LiveTerminal | null, signal: AbortSignal): Promise<void> {
  if (!live) return
  await session.server.client.experimental.persistentPty.remove({ptyId: live.ptyId}, {signal}).catch((cause) => {
    if (!(cause instanceof ORPCError && cause.code === 'PTY_NOT_FOUND')) throw cause
  })
}

export function runTerminal(input: TerminalDriverInput) {
  const [state, setState] = createSignal(initialTerminalRun)
  const queued: TerminalEvent[] = []
  let dispatching = false

  const restart = (session: MountedSession, live: LiveTerminal | null) =>
    removePty(session, live, input.signal).then(
      () => {
        if (!input.signal.aborted) dispatch({type: 'restart.done'})
      },
      (cause: unknown) => {
        if (input.signal.aborted) return
        input.log.error({message: '[terminal] removing the session terminal failed', error: cause})
        dispatch({type: 'restart.failed', message: restartMessage(cause)})
      },
    )

  const perform = (effect: TerminalEffect): void => {
    if (effect.type === 'remove-pty') void restart(effect.session, effect.live)
    else if (effect.type === 'toast') input.toast(effect.message)
    else input.savePrefs(effect.sessionId, effect.model)
  }

  const dispatch = (event: TerminalEvent): void => {
    queued.push(event)
    if (dispatching) return
    dispatching = true
    try {
      for (let next = queued.shift(); next !== undefined; next = queued.shift()) {
        const transition = transitionTerminal(state(), next)
        setState(transition.state)
        transition.effects.forEach(perform)
      }
    } finally {
      dispatching = false
    }
  }

  return {state, dispatch}
}

export async function followDeletedSessions(
  client: EventClient,
  forget: (sessionId: string) => void,
  log: Log,
  signal: AbortSignal,
): Promise<void> {
  let failures = 0
  while (!signal.aborted) {
    try {
      for await (const event of client.event.subscribe({types: ['session.deleted'], signal})) {
        failures = 0
        if (event.type === 'session.deleted') forget(event.data.sessionID)
      }
      return
    } catch (cause) {
      if (signal.aborted) return
      log.warn({message: '[terminal] following deleted sessions failed', error: cause})
      failures += 1
      await delay(Math.min(FOLLOW_RETRY_BASE_MS * 2 ** (failures - 1), FOLLOW_RETRY_CAP_MS), {signal}).catch(() => {})
    }
  }
}
