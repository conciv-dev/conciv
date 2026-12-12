import {ark} from '@ark-ui/solid/factory'
import {Tooltip as Ark} from '@ark-ui/solid/tooltip'
import {dataAttr} from '@zag-js/dom-query'
import {mergeProps} from '@zag-js/solid'
import {cx} from 'class-variance-authority'
import {
  createContext,
  createMemo,
  createRenderEffect,
  createUniqueId,
  on,
  onCleanup,
  onMount,
  Show,
  splitProps,
  untrack,
  useContext,
  type ComponentProps,
  type JSX,
} from 'solid-js'
import {Portal} from 'solid-js/web'
import {CapText} from './cap-text.js'
import {nativeFocusPart, type FocusArgument} from './native-focus.js'
import {
  encodeTrigger,
  type TooltipApi,
  type TooltipMember,
  type TooltipRootProps,
  type TooltipTrigger,
  type ZagTriggerProps,
} from './tooltip-machine.js'
import {TooltipProvider, useTooltipProvider, type TooltipProviderValue} from './tooltip-provider.js'

type MemberScope = {provider: TooltipProviderValue; key: string}

type MemberProps = {provider: TooltipProviderValue; rootProps: TooltipRootProps}

type TriggerScope = MemberScope & {
  member: TooltipMember | undefined
  ownTrigger: TooltipTrigger | null
  shown: TooltipTrigger | undefined
  value: string | undefined
}

const HANDLER_NAME = /^on[A-Z]/

const CONTENT_ROW = 'flex shrink-0 items-center w-max max-w-56 text-center'

const MemberContext = createContext<MemberScope>()

const NativeTrigger = nativeFocusPart(Ark.Trigger, 'button', (event) => !cameFromHiddenElement(event))

function Root(props: TooltipRootProps): JSX.Element {
  return (
    <Show
      when={useTooltipProvider()}
      fallback={
        <TooltipProvider>
          <Root {...props} />
        </TooltipProvider>
      }
    >
      {(provider) => <Member provider={provider()} rootProps={props} />}
    </Show>
  )
}

function Member(props: MemberProps): JSX.Element {
  const provider = untrack(() => props.provider)
  const rootProps = untrack(() => props.rootProps)
  const {machine} = provider
  const key = `tooltip-member-${createUniqueId()}`
  const [, settings] = splitProps(rootProps, ['children'])
  const copySettings = () => ({...settings})
  createRenderEffect(on(copySettings, (copy) => machine.members.join({key, props: copy})))
  onCleanup(() => machine.members.leave(key))
  onMount(() => {
    if (rootProps.open ?? rootProps.defaultOpen) machine.show.member(key)
  })
  const memberApi = createMemo(() => scopeApi({provider, key}))
  return (
    <Ark.RootProvider value={memberApi}>
      <MemberContext.Provider value={{provider, key}}>{rootProps.children}</MemberContext.Provider>
    </Ark.RootProvider>
  )
}

function scopeApi(scope: MemberScope): TooltipApi {
  const {provider, key} = scope
  const {machine} = provider
  const ownTrigger = machine.active.isMember(key) ? machine.active.trigger() : null
  const shown = ownTrigger !== null && machine.api().open ? ownTrigger : undefined
  const member = machine.members.find(key)
  return {
    ...untrack(machine.api),
    open: shown !== undefined,
    triggerValue: ownTrigger?.value ?? null,
    setOpen: (open) => {
      if (open) machine.show.member(key)
      else if (ownTrigger !== null) machine.api().setOpen(false)
    },
    setTriggerValue: (value) => {
      if (shown !== undefined && value !== null) machine.show.trigger({key, value})
    },
    getTriggerProps: (trigger) => scopeTriggerProps({...scope, member, ownTrigger, shown, value: trigger?.value}),
  }
}

function scopeTriggerProps(scope: TriggerScope): ZagTriggerProps {
  const {provider, key, member, ownTrigger, shown, value} = scope
  const isShownHere = shown !== undefined && shown.value === value
  const readZagProps = () => provider.machine.api().getTriggerProps({value: encodeTrigger({key, value})})
  const zagProps = untrack(readZagProps)
  const ownProps = {
    ...withLiveHandlers(zagProps, readZagProps),
    'data-value': value,
    'data-current': dataAttr(ownTrigger !== null && ownTrigger.value === value),
    'aria-describedby': isShownHere ? zagProps['aria-describedby'] : undefined,
    'data-state': isShownHere ? 'open' : 'closed',
    'data-expanded': dataAttr(isShownHere),
  }
  const triggerProps = mergeProps(ownProps, provider.gestures.handlersFor({key, value}))
  return member === undefined || member.props.disabled ? withHandlersEmptied(triggerProps) : triggerProps
}

function withLiveHandlers(snapshot: ZagTriggerProps, readLive: () => ZagTriggerProps): ZagTriggerProps {
  const handlerNames = Object.keys(snapshot).filter((name) => HANDLER_NAME.test(name))
  const live = handlerNames.map((name) => [name, (event: Event) => callLiveHandler({props: readLive(), name, event})])
  return {...snapshot, ...Object.fromEntries(live)}
}

function callLiveHandler(call: {props: ZagTriggerProps; name: string; event: Event}): void {
  const handler: unknown = Object.entries(call.props).find(([name]) => name === call.name)?.[1]
  if (typeof handler === 'function') handler(call.event)
}

function withHandlersEmptied(props: ZagTriggerProps): ZagTriggerProps {
  const handlerKeys = Object.keys(props).filter((name) => HANDLER_NAME.test(name))
  return {...props, ...Object.fromEntries(handlerKeys.map((name) => [name, undefined]))}
}

function useMember(): MemberScope {
  const member = useContext(MemberContext)
  if (member === undefined) throw new Error('Tooltip parts must be inside Tooltip.Root')
  return member
}

function Trigger(props: ComponentProps<typeof Ark.Trigger>): JSX.Element {
  registerTrigger({member: useMember(), value: untrack(() => props.value)})
  return <NativeTrigger {...props} />
}

function cameFromHiddenElement(event: FocusArgument): boolean {
  const view = event.currentTarget.ownerDocument.defaultView
  const from = event.relatedTarget
  return view !== null && from instanceof view.Element && !from.checkVisibility()
}

function registerTrigger(options: {member: MemberScope; value: string | undefined}): void {
  const {triggers} = options.member.provider.machine
  const trigger = {key: options.member.key, value: options.value}
  triggers.add(trigger)
  onCleanup(() => triggers.remove(trigger))
}

function Content(props: ComponentProps<typeof Ark.Content>): JSX.Element {
  const [local, rest] = splitProps(props, ['class', 'children'])
  const member = useMember()
  return (
    <Show when={member.provider.layer(member.key)}>
      {(mount) => (
        <Portal mount={mount()}>
          <ark.div {...rest} class={cx(CONTENT_ROW, local.class)}>
            <CapText>{local.children}</CapText>
          </ark.div>
        </Portal>
      )}
    </Show>
  )
}

export const Tooltip = {Root, Trigger, Content, Context: Ark.Context, Provider: TooltipProvider}
