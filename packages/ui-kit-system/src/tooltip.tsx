import {ark} from '@ark-ui/solid/factory'
import {Tooltip as Ark} from '@ark-ui/solid/tooltip'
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
import {nativeFocusPart} from './native-focus.js'
import {encodeTrigger, type TooltipApi, type TooltipRootProps, type TooltipTrigger} from './tooltip-machine.js'
import {TooltipProvider, useTooltipProvider, type TooltipProviderValue} from './tooltip-provider.js'

type MemberScope = {provider: TooltipProviderValue; key: string}

type MemberProps = {provider: TooltipProviderValue; rootProps: TooltipRootProps}

type TriggerScope = MemberScope & {api: TooltipApi; shown: TooltipTrigger | undefined; value: string | undefined}

type TriggerProps = ReturnType<TooltipApi['getTriggerProps']>

const TEXT = 'flex shrink-0 items-center justify-center w-max max-w-56 text-center'

const ZAG_TRIGGER_HANDLERS = [
  'onClick',
  'onFocusIn',
  'onFocusOut',
  'onPointerDown',
  'onPointerMove',
  'onPointerOver',
  'onPointerLeave',
  'onPointerCancel',
] as const satisfies readonly (keyof TriggerProps)[]

const MemberContext = createContext<MemberScope>()

const NativeTrigger = nativeFocusPart(Ark.Trigger, 'button')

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
  const snapshotEverySetting = () => ({...settings})
  createRenderEffect(on(snapshotEverySetting, (snapshot) => machine.members.join({key, props: snapshot})))
  onCleanup(() => machine.members.leave(key))
  onMount(() => {
    if (rootProps.open ?? rootProps.defaultOpen) machine.showMember(key)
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
  const api = provider.machine.api()
  const active = provider.machine.active.trigger()
  const ownTrigger = active?.key === key ? active : undefined
  const shown = api.open ? ownTrigger : undefined
  return {
    ...api,
    open: shown !== undefined,
    triggerValue: ownTrigger?.value ?? null,
    setOpen: (open) => {
      if (open) provider.machine.showMember(key)
      else if (ownTrigger !== undefined) api.setOpen(false)
    },
    setTriggerValue: (value) => api.setTriggerValue(value === null ? null : encodeTrigger({key, value})),
    getTriggerProps: (trigger) => scopeTriggerProps({...scope, api, shown, value: trigger?.value}),
  }
}

function scopeTriggerProps(scope: TriggerScope): TriggerProps {
  const {api, provider, key, shown} = scope
  const isShownHere = shown !== undefined && shown.value === scope.value
  const zagProps = api.getTriggerProps({value: encodeTrigger({key, value: scope.value})})
  const ownProps = {
    ...zagProps,
    'data-value': scope.value,
    'aria-describedby': isShownHere ? zagProps['aria-describedby'] : undefined,
    'data-state': isShownHere ? 'open' : 'closed',
    'data-expanded': isShownHere ? '' : undefined,
  }
  const member = provider.machine.members.find(key)
  if (member === undefined || member.props.disabled) return withoutZagHandlers(ownProps)
  return mergeProps(ownProps, provider.gestures.handlersFor({member, value: scope.value}))
}

function withoutZagHandlers(props: TriggerProps): TriggerProps {
  const [, attributes] = splitProps(props, ZAG_TRIGGER_HANDLERS)
  return attributes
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

function registerTrigger(options: {member: MemberScope; value: string | undefined}): void {
  const {triggers} = options.member.provider.machine
  const trigger = {key: options.member.key, value: options.value}
  triggers.add(trigger)
  onCleanup(() => triggers.remove(trigger))
}

function Positioner(props: ComponentProps<typeof Ark.Positioner>): JSX.Element {
  return <>{props.children}</>
}

function Content(props: ComponentProps<typeof Ark.Content>): JSX.Element {
  const [local, rest] = splitProps(props, ['class', 'children'])
  const member = useMember()
  return (
    <Show when={member.provider.activeBox(member.key)}>
      {(mount) => (
        <Portal mount={mount()}>
          <ark.div {...rest} class={cx(TEXT, local.class)}>
            <CapText>{local.children}</CapText>
          </ark.div>
        </Portal>
      )}
    </Show>
  )
}

function Arrow(_props: ComponentProps<typeof Ark.Arrow>): JSX.Element {
  return undefined
}

function ArrowTip(_props: ComponentProps<typeof Ark.ArrowTip>): JSX.Element {
  return undefined
}

export const Tooltip = Object.assign({}, Ark, {
  Provider: TooltipProvider,
  Root,
  Trigger,
  Positioner,
  Content,
  Arrow,
  ArrowTip,
})
