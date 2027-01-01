import {useQuery} from '@conciv/client'
import {Definition} from '@conciv/protocol/page'
import {Page} from '@conciv/frontend-plugin-api/page'
import {createContext, createMemo, type JSX, Show} from 'solid-js'
import {type ServerRef, usePlugin} from '@conciv/frontend-plugin-api'
import {type ToolCaptureView, toolCaptureViews} from './element-capture-types.js'

export type CaptureLookup = (toolCallId: string) => ToolCaptureView | undefined

export const CaptureContext = createContext<CaptureLookup>(() => undefined)

function SessionCaptureProvider(props: {
  client: ServerRef['client']
  sessionId: string
  children: JSX.Element
}): JSX.Element {
  const captures = useQuery(() => ({
    ...props.client.rpc(Definition)['captures.list'].queryOptions({input: {sessionId: props.sessionId}}),
    meta: {pluginId: Page.id},
    select: toolCaptureViews,
  }))
  const lookup: CaptureLookup = (toolCallId) => (captures.isSuccess ? captures.data[toolCallId] : undefined)
  return <CaptureContext.Provider value={lookup}>{props.children}</CaptureContext.Provider>
}

export function SessionCaptures(props: {sessionID?: string; children: JSX.Element}): JSX.Element {
  const sessions = usePlugin().sessions
  const open = createMemo(() => sessions.list().find((session) => session.id === props.sessionID))
  return (
    <Show when={open()} fallback={props.children}>
      {(session) => (
        <SessionCaptureProvider client={session().server.client} sessionId={session().id}>
          {props.children}
        </SessionCaptureProvider>
      )}
    </Show>
  )
}
