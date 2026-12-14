import {createMemo, onCleanup, Show, type Accessor, type JSX, type ParentProps} from 'solid-js'
import type {MountedSession, SessionScreen} from '@conciv/frontend-plugin-api'
import {createMediaQuery} from '@solid-primitives/media'
import {PHONE_MEDIA_QUERY} from '@internal/frontend-app-api/lib/media-query'
import {usePluginAttachment} from '../runtime/plugin/attachment'
import {usePluginHost} from '@internal/frontend-app-api/plugin/host'
import {PluginLinks, PluginSlot} from '@internal/frontend-app-api/plugin/render'
import {PluginComposerPills} from './plugin-composer-pills'
import type {ComposerInputHandle} from './composer-input-adapter'

type PaneSession = ReturnType<typeof createPaneSession>

export function createPaneSession(sessionId: string) {
  const attachment = usePluginAttachment()
  const host = usePluginHost()

  const view = createMemo(() => {
    const current = attachment.current()

    return current?.id === sessionId ? current : undefined
  })
  const binder = createMemo(() => {
    const current = attachment.composer()

    return current?.sessionId() === sessionId ? current : undefined
  })

  return {ready: host.ready, screen: attachment.shownScreen, view, binder}
}

function SessionParts(props: {
  pane: PaneSession
  children: (view: Accessor<MountedSession>, screen: SessionScreen) => JSX.Element
}) {
  return (
    <Show when={props.pane.ready() ? props.pane.view() : undefined}>
      {(view) => (
        <Show when={props.pane.screen()} keyed>
          {(screen) => props.children(view, screen)}
        </Show>
      )}
    </Show>
  )
}

export function SessionHeaderSlot(props: {pane: PaneSession}) {
  const phone = createMediaQuery(PHONE_MEDIA_QUERY)

  return (
    <SessionParts pane={props.pane}>
      {(view, screen) => (
        <PluginSlot
          at="session.header"
          input={{
            get session() {
              return view()
            },
            screen,
            active: true,
            get compact() {
              return phone()
            },
          }}
        />
      )}
    </SessionParts>
  )
}

export function SessionStatusSlot(props: {pane: PaneSession}) {
  return (
    <SessionParts pane={props.pane}>
      {(view, screen) => (
        <PluginSlot
          at="session.status"
          input={{
            get session() {
              return view()
            },
            screen,
          }}
        />
      )}
    </SessionParts>
  )
}

export function SessionComposerPills(props: {pane: PaneSession}) {
  return (
    <SessionParts pane={props.pane}>
      {(view, screen) => (
        <PluginComposerPills
          input={{
            get session() {
              return view()
            },
            screen,
          }}
        />
      )}
    </SessionParts>
  )
}

export function SessionLinks(props: ParentProps<{pane: PaneSession}>) {
  return <PluginLinks session={props.pane.view()}>{props.children}</PluginLinks>
}

export function SessionComposerBinding(props: {pane: PaneSession; input: () => ComposerInputHandle | undefined}) {
  return (
    <Show when={props.pane.binder()} keyed>
      {(binder) => {
        const focus = () => props.input()?.focus()
        onCleanup(binder.bind({prompt: {quotable: () => false, focus, focused: () => false}, input: props.input}))

        return null
      }}
    </Show>
  )
}
