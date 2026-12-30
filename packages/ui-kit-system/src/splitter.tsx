import * as splitter from '@zag-js/splitter'
import {useMachine} from './agent/use-machine.js'
import {nativeFocusPart} from './native-focus.js'
import {describeAnatomy} from './agent/anatomy.js'
import {Splitter as Ark} from '@ark-ui/solid/splitter'
import {type ComponentProps, createMemo, splitProps} from 'solid-js'

const splitterMachine = {...splitter, described: describeAnatomy(splitter.anatomy.build())}

function Root(props: ComponentProps<typeof Ark.Root> & {readonly getRootNode?: never}) {
  const [machine, rest] = splitProps(props, splitter.props)
  const service = useMachine({
    machine: splitterMachine,
    props: machine,
    agent: {actions: ['setSizes', 'collapsePanel', 'expandPanel']},
  })
  const api = createMemo(() => splitter.connect(service, service.normalize))
  return <Ark.RootProvider value={api} {...rest} />
}

export const Splitter = Object.assign({}, Ark, {Root, ResizeTrigger: nativeFocusPart(Ark.ResizeTrigger, 'button')})
