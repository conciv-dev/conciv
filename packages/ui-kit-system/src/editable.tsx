import {cn} from './utils/cn.js'
import * as editable from '@zag-js/editable'
import {describeAnatomy} from './agent/anatomy.js'
import {type ComponentProps, createMemo, splitProps} from 'solid-js'
import {type CommitDetails, useMachine} from './agent/use-machine.js'
import {Editable as Ark, type EditableRootProps} from '@ark-ui/solid/editable'

const editableMachine = {...editable, described: describeAnatomy(editable.anatomy.build())}

const AREA = 'flex items-center min-w-0'
const INPUT =
  'min-w-0 w-full bg-hover border-none p-0 font-inherit-all tracking-inherit text-inherit rounded-t-md outline-none [box-shadow:inset_0_-0.125rem_0_var(--chat-border-control)] focus-visible:[box-shadow:inset_0_-0.125rem_0_var(--chat-accent)]'

type RootProps = Omit<EditableRootProps, 'onValueCommit'> & {
  onValueCommit?: (details: editable.ValueChangeDetails, commit: CommitDetails) => void
}

function Root(props: RootProps & {readonly getRootNode?: never}) {
  const [machine, rest] = splitProps(props, editable.props)
  const service = useMachine({machine: editableMachine, props: machine, agent: {actions: ['setValue', 'clearValue']}})
  const api = createMemo(() => editable.connect(service, service.normalize))
  return <Ark.RootProvider value={api} {...rest} />
}

function Area(props: ComponentProps<typeof Ark.Area>) {
  const [local, rest] = splitProps(props, ['class'])
  return <Ark.Area {...rest} class={cn(AREA, local.class)} />
}

function Input(props: Omit<ComponentProps<typeof Ark.Input>, 'onKeyDown'>) {
  const [local, rest] = splitProps(props, ['class'])
  return (
    <Ark.Input
      {...rest}
      class={cn(INPUT, local.class)}
      onKeyDown={(event) => event.key === 'Escape' && event.stopPropagation()}
    />
  )
}

export const Editable = {...Ark, Root, Area, Input}
