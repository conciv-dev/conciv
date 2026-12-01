import {createMemo, splitProps, type ComponentProps} from 'solid-js'
import {
  Collapsible as Ark,
  type CollapsibleOpenChangeDetails,
  type CollapsibleRootProps,
} from '@ark-ui/solid/collapsible'
import * as collapsible from '@zag-js/collapsible'
import {defineAgent, useAgent, type ChangeDetails} from './agent/define-agent.js'

const CONTENT =
  'grid grid-rows-[1fr] data-[state=open]:anim-collapse-open data-[state=closed]:anim-collapse-closed data-[state=closed]:invisible data-[state=closed]:[transition:visibility_0s_linear_200ms]'

const agent = defineAgent({
  name: 'collapsible',
  anatomy: collapsible.anatomy,
  machine: collapsible.machine,
  connect: collapsible.connect,
  actions: ['setOpen'],
  reveals: true,
  defaults: {open: false},
  props: collapsible.props,
})

type RootProps = Omit<CollapsibleRootProps, 'onOpenChange'> & {
  onOpenChange?: (details: CollapsibleOpenChangeDetails, change: ChangeDetails) => void
}

function Root(props: RootProps & {readonly getRootNode?: never}) {
  const [render, machine, rest] = splitProps(props, ['lazyMount', 'unmountOnExit'], collapsible.props)
  const {api} = useAgent({agent, props: machine})
  const visited = createMemo((was: boolean) => was || api().visible, false)
  const presence = createMemo(() => {
    const current = api()
    const lazyMount = render.lazyMount ?? true
    return {
      ...current,
      unmounted:
        (!current.visible && !visited() && lazyMount) ||
        (render.unmountOnExit === true && !current.visible && visited()),
    }
  })
  return <Ark.RootProvider value={presence} {...rest} />
}

function Content(props: ComponentProps<typeof Ark.Content>) {
  const [local, rest] = splitProps(props, ['class', 'children'])
  return (
    <Ark.Content {...rest} class={`${CONTENT}  ${local.class ?? ''}`}>
      <div class="min-h-0 overflow-hidden">{local.children}</div>
    </Ark.Content>
  )
}

export const Collapsible = {...Ark, Root, Content}
