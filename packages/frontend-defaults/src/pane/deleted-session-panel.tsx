import {Icon} from '@conciv/ui-kit-chat'
import {usePane} from '../app/pane-context.js'
import {useMutation} from '@conciv/client/solid'
import {SessionId} from '@conciv/types/chat-types'
import {Button, Empty} from '@conciv/ui-kit-system'
import {useAnnounce} from '../shell/notice-context.js'
import {useLog} from '@conciv/frontend-plugin-api/host'
import {createResource, type JSX, Show} from 'solid-js'
import {useLiveSessions} from '../app/live-sessions.js'
import {
  carryMovedDraft,
  clearMovedDraft,
  type MovedDraft,
  movesNothing,
  readMovedDraft,
  usePaneDrafts,
} from './draft-storage.js'

export function DeletedSessionPanel(props: {sessionId: string}): JSX.Element {
  const log = useLog()
  const paneDrafts = usePaneDrafts()
  const announce = useAnnounce()
  const pane = usePane()
  const {keepDraft} = useLiveSessions()
  const [carried] = createResource(
    () => props.sessionId,
    (sessionId) =>
      readMovedDraft(paneDrafts, keepDraft, sessionId).catch((error: unknown): MovedDraft | undefined => {
        log.error({message: 'could not read the deleted session draft', action: 'drafts', sessionId, error})
        return undefined
      }),
  )

  const logMoveFailure = <T,>(work: Promise<T>): Promise<T> =>
    work.catch((error: unknown) => {
      log.error({message: 'could not move to a new session', action: 'sessions', sessionId: props.sessionId, error})
      throw error
    })

  const move = useMutation(() => ({
    mutationFn: async () => {
      const moved = await logMoveFailure(readMovedDraft(paneDrafts, keepDraft, props.sessionId))
      const sessionId = SessionId.parse(`ses_${crypto.randomUUID()}`)
      if (!movesNothing(moved)) await logMoveFailure(carryMovedDraft(paneDrafts, keepDraft, sessionId, moved))
      await clearMovedDraft(paneDrafts, keepDraft, props.sessionId)
      return sessionId
    },
    onSuccess: async (sessionId: string) => {
      await pane.replaceSession(sessionId)
      announce('Started a new session')
    },
  }))

  return (
    <Empty.Root asChild={(rootProps) => <section {...rootProps({'aria-label': 'Deleted session'})} />}>
      <Empty.Header>
        <Empty.Media variant="icon">
          <Icon name="trash" />
        </Empty.Media>
        <Empty.Title role="status">This session was deleted</Empty.Title>
        <Show when={carried.state === 'ready' && !movesNothing(carried())}>
          <Empty.Description>Your draft moves to the new session.</Empty.Description>
        </Show>
      </Empty.Header>
      <Empty.Content>
        <Button
          variant="outline"
          class="min-h-11"
          disabled={move.isPending}
          aria-busy={move.isPending}
          onClick={() => move.mutate()}
        >
          New session
        </Button>
      </Empty.Content>
    </Empty.Root>
  )
}
