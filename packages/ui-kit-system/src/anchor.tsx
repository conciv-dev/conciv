import {createMemo, splitProps, type JSX} from 'solid-js'
import {useMachine} from './agent/use-machine.js'
import * as zagButton from './machines/button/button.js'

export function Anchor(props: JSX.AnchorHTMLAttributes<HTMLAnchorElement>): JSX.Element {
  const [local, rest] = splitProps(props, ['id', 'onClick'])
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
  const api = createMemo(() => zagButton.connect(service, service.normalize))
  const click: JSX.EventHandler<HTMLAnchorElement, MouseEvent> = (event) => {
    if (api().disabled || api().pending) {
      event.preventDefault()
      return
    }
    const handler = local.onClick
    if (typeof handler === 'function') {
      handler(event)
      return
    }
    handler?.[0](handler[1], event)
  }
  return <a {...api().getAnchorProps()} {...rest} onClick={click} />
}
