import {Show, type JSX} from 'solid-js'
import {widgetErrors} from '@conciv/errors'
import {usePreferences} from '../app/context.js'
import {EngineLockedNotice, EngineOutdatedNotice, EngineStaleNotice, EngineUnreachableNotice} from './engine-notice.js'
import {StandingNotice} from './notices.js'

export function PanelNotices(): JSX.Element {
  const preferences = usePreferences()
  return (
    <>
      <EngineLockedNotice />
      <EngineOutdatedNotice />
      <EngineStaleNotice />
      <EngineUnreachableNotice />
      <Show when={preferences.stored().inspectable}>
        <StandingNotice tone="warn" message={widgetErrors.CONCIV_INSPECTABLE.message} />
      </Show>
    </>
  )
}
