import {type Accessor, createMemo} from 'solid-js'
import type {ChatSession} from '@conciv/client/solid'
import {coalesceTurns, createSessionStatus, turnRollup, type TurnRollup} from '@conciv/ui-kit-chat'

export function createPaneStatus(input: {chat: Accessor<ChatSession>; ranBefore: Accessor<boolean>}) {
  const turns = createMemo(() => coalesceTurns(input.chat().messages()))
  const latestRollup = createMemo<TurnRollup | undefined>(() => {
    const turn = turns().at(-1)
    return turn ? turnRollup(turn) : undefined
  })
  const status = createSessionStatus(() => ({
    latestRollup: latestRollup(),
    isStreaming: input.chat().runInProgress(),
    queueLength: input.chat().queue().length,
    stopping: input.chat().stopping(),
    approvalPending: input.chat().pendingApprovals().length > 0,
    runError: input.chat().runError(),
    stopped: input.chat().stopped(),
    ran: input.ranBefore() || input.chat().runSource() !== null,
  }))
  return {turns, status}
}
