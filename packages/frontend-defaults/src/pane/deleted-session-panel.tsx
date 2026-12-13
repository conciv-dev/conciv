import {useLog} from '@conciv/frontend-plugin-api/host'
import {createMemo, Show, type JSX} from 'solid-js'
import {useMutation} from '@conciv/client'
import {Icon} from '@conciv/ui-kit-chat'
import {Button, Empty} from '@conciv/ui-kit-system'
import {useAnnounce} from '../app/context.js'
import {useDrafts} from '../app/drafts-provider.js'
import {isEmptyDraft} from '../app/draft-edits.js'
import {useStartSession} from '../app/start-session.js'
import {usePane} from '../app/pane-context.js'

export function DeletedSessionPanel(props: {sessionId: string}): JSX.Element {
  const log = useLog()
  const drafts = useDrafts()
  const announce = useAnnounce()
  const startSession = useStartSession()
  const pane = usePane()
  const deleted = createMemo(() => drafts.of(props.sessionId))
  const carries = () => deleted().ready() && !isEmptyDraft(deleted().value())

  const move = useMutation(() => ({
    mutationFn: async () => {
      const {sessionId} = await startSession()
      if (!(await drafts.move(props.sessionId, sessionId)))
        throw new Error('the new session could not keep the moved draft')
      return sessionId
    },
    onError: (error: Error) =>
      log.error({message: 'could not move to a new session', action: 'sessions', sessionId: props.sessionId, error}),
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
        <Show when={carries()}>
          <Empty.Description>Your draft moves to the new session.</Empty.Description>
        </Show>
      </Empty.Header>
      <Empty.Content>
        <Button
          variant="outline"
          class="min-h-11"
          disabled={move.isPending || !deleted().ready()}
          aria-busy={move.isPending}
          onClick={() => move.mutate()}
        >
          New session
        </Button>
      </Empty.Content>
    </Empty.Root>
  )
}
