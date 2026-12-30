import type {JSX} from 'solid-js'
import {useSyncExternalStore} from 'preact/compat'
import {type ComponentType, createElement} from 'preact'
import {type MountProps, mountRender, requestPortal} from '@conciv/frontend-plugin-api'

export const PORTAL_EVENT = 'conciv:preact-portal'

function Bridged<P extends object>(input: {readonly component: ComponentType<P>; readonly props: MountProps<P>}) {
  const props = useSyncExternalStore(input.props.subscribe, input.props.current)
  return createElement(input.component, props)
}

export function preactRender<P extends object>(component: ComponentType<P>): (props: P) => JSX.Element {
  return mountRender<P>((element, props) =>
    requestPortal(PORTAL_EVENT, element, createElement(Bridged<P>, {component, props})),
  )
}
