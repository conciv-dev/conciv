import {createMemo, splitProps, type ComponentProps} from 'solid-js'
import {Splitter as Ark} from '@ark-ui/solid/splitter'
import * as splitter from '@zag-js/splitter'
import {normalizeProps} from '@zag-js/solid'
import {useMachine} from './agent/use-machine.js'
import {nativeFocusPart} from './native-focus.js'

function Root(props: ComponentProps<typeof Ark.Root> & {readonly getRootNode?: never}) {
  const [machine, rest] = splitProps(props, splitter.props)
  const service = useMachine({
    machine: splitter,
    props: machine,
    agent: {actions: ['setSizes', 'collapsePanel', 'expandPanel']},
  })
  const api = createMemo(() => splitter.connect(service, normalizeProps))
  return <Ark.RootProvider value={api} {...rest} />
}

export const Splitter = Object.assign({}, Ark, {Root, ResizeTrigger: nativeFocusPart(Ark.ResizeTrigger, 'button')})
