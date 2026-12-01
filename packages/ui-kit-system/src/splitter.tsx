import {splitProps, type ComponentProps} from 'solid-js'
import {Splitter as Ark} from '@ark-ui/solid/splitter'
import * as splitter from '@zag-js/splitter'
import {defineAgent, useAgent} from './agent/define-agent.js'
import {nativeFocusPart} from './native-focus.js'

const agent = defineAgent({
  name: 'splitter',
  anatomy: splitter.anatomy,
  machine: splitter.machine,
  connect: splitter.connect,
  actions: ['setSizes', 'collapsePanel', 'expandPanel'],
  props: splitter.props,
})

function Root(props: ComponentProps<typeof Ark.Root> & {readonly getRootNode?: never}) {
  const [machine, rest] = splitProps(props, splitter.props)
  const rootAgent = useAgent({agent, props: machine})
  return <Ark.RootProvider value={rootAgent.api} {...rest} />
}

export const Splitter = Object.assign({}, Ark, {Root, ResizeTrigger: nativeFocusPart(Ark.ResizeTrigger, 'button')})
