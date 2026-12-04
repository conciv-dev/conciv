import {Show, type JSX} from 'solid-js'
import {usePreferences} from '../app/context.js'
import {EngineLockedNotice, EngineOutdatedNotice, EngineStaleNotice, EngineUnreachableNotice} from './engine-notice.js'
import {StandingNotice} from './notices.js'

const INSPECTABLE_MESSAGE = 'The agent can inspect conciv'

export function PanelNotices(): JSX.Element {
  const preferences = usePreferences()
  return (
    <>
      <EngineLockedNotice />
      <EngineOutdatedNotice />
      <EngineStaleNotice />
      <EngineUnreachableNotice />
      <Show when={preferences.stored().inspectable}>
        <StandingNotice tone="warn" message={INSPECTABLE_MESSAGE} />
      </Show>
    </>
  )
}
