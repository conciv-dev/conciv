import type {JSX} from 'solid-js'
import {EngineLockedNotice, EngineOutdatedNotice, EngineStaleNotice, EngineUnreachableNotice} from './engine-notice.js'

export function PanelNotices(): JSX.Element {
  return (
    <>
      <EngineLockedNotice />
      <EngineOutdatedNotice />
      <EngineStaleNotice />
      <EngineUnreachableNotice />
    </>
  )
}
