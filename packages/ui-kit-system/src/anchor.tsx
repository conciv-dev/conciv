import {createMemo, splitProps, type JSX} from 'solid-js'
import {normalizeProps} from '@zag-js/solid'
import {useMachine} from './agent/use-machine.js'
import * as zagButton from './machines/button/button.js'

export function Anchor(props: JSX.AnchorHTMLAttributes<HTMLAnchorElement>): JSX.Element {
  const [local, rest] = splitProps(props, ['id'])
  const service = useMachine({
    machine: zagButton,
    props: {
      get id() {
        return local.id
      },
      get ids() {
        return local.id === undefined ? undefined : {root: local.id}
      },
    },
  })
  const api = createMemo(() => zagButton.connect(service, normalizeProps))
  return <a {...api().getAnchorProps()} {...rest} />
}
