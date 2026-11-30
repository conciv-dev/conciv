import type {JSX} from 'solid-js'
import {NoticeSurface} from './notice-context.js'
import {EngineLockedNotice, EngineOutdatedNotice, EngineStaleNotice, EngineUnreachableNotice} from './engine-notice.js'

export function PanelNotices(): JSX.Element {
  return (
    <>
      <EngineLockedNotice />
      <EngineOutdatedNotice />
      <NoticeSurface />
      <EngineStaleNotice />
      <EngineUnreachableNotice />
    </>
  )
}
