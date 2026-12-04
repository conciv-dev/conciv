import type {JSX} from 'solid-js'
import {EngineOutdatedNotice, EngineStaleNotice, EngineUnreachableNotice} from './engine-notice.js'

export function PanelNotices(): JSX.Element {
  return (
    <>
      <EngineOutdatedNotice />
      <EngineStaleNotice />
      <EngineUnreachableNotice />
    </>
  )
}
