import {type JSX, splitProps} from 'solid-js'
import {MascotLayer} from './mascot-layer.js'
import {useMascotContext} from './mascot-context.js'
import type {MascotFollowPartProps} from './mascot-props.js'

export function MascotEyes(props: MascotFollowPartProps): JSX.Element {
  const context = useMascotContext()
  const [local, rest] = splitProps(props, ['follow'])
  context.claimPart('eyes', local)
  return <MascotLayer layer="eyes" {...rest} />
}
