import {getEventMeta} from '@orpc/client'
import type {TtyServerControl} from '@conciv/types/terminal-types'
import type {BaseContext, ServerRef} from '@conciv/frontend-plugin-api'
import type {TerminalListener, TerminalTransport} from '@conciv/ui-kit-terminal'

export type PtyClient = ServerRef['client']['experimental']['persistentPty']

type PtyOutputItem = {type: 'output'; data: string} | {type: 'meta'; cursor: number} | TtyServerControl

const ONCE = {context: {retry: 0}}

export type HeldPty = {ptyId: string; cursor: number | undefined}

function reportFailure(log: BaseContext['log'], ptyId: string) {
  return (cause: unknown): void =>
    log.error({message: 'a terminal call failed', action: 'terminal', ptyId, error: cause})
}

function relayItem(item: PtyOutputItem, listener: TerminalListener): void {
  if (item.type === 'output') {
    listener.data(item.data)
    return
  }
  if (item.type === 'meta') {
    listener.open()
    return
  }
  listener.control(item)
}

function readCursor(item: PtyOutputItem, fallback: number | undefined): number | undefined {
  const cursor = Number(getEventMeta(item)?.id)
  return Number.isSafeInteger(cursor) ? cursor : fallback
}

async function relayOutput(
  terminal: PtyClient,
  pty: HeldPty,
  listener: TerminalListener,
  log: BaseContext['log'],
  signal: AbortSignal,
): Promise<void> {
  const input = pty.cursor === undefined ? {ptyId: pty.ptyId} : {ptyId: pty.ptyId, cursor: pty.cursor}
  try {
    for await (const item of await terminal.output(input, {signal, ...ONCE})) {
      relayItem(item, listener)
      pty.cursor = readCursor(item, pty.cursor)
    }
  } catch (cause) {
    if (!signal.aborted)
      log.warn({message: 'the terminal output stream ended', action: 'terminal', ptyId: pty.ptyId, error: cause})
  } finally {
    listener.closed()
  }
}

export function rpcTerminalTransport(terminal: PtyClient, pty: HeldPty, log: BaseContext['log']): TerminalTransport {
  return (_xterm, listener) => {
    const relay = new AbortController()
    void relayOutput(terminal, pty, listener, log, relay.signal)
    const sent = (call: Promise<unknown>): void => {
      call.catch(reportFailure(log, pty.ptyId))
    }
    return {
      write: (data) => sent(terminal.write({ptyId: pty.ptyId, data}, ONCE)),
      resize: (size) => sent(terminal.resize({ptyId: pty.ptyId, cols: size.cols, rows: size.rows})),
      close: () => relay.abort(),
    }
  }
}
