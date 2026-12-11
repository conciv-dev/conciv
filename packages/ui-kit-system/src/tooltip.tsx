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
import {decodeTrigger, encodeTrigger, type TooltipApi, type TooltipRootProps} from './tooltip-machine.js'
import {TooltipProvider, useTooltipProvider, type TooltipProviderValue} from './tooltip-provider.js'

type MemberScope = {provider: TooltipProviderValue; key: string}

type MemberProps = {joins: TooltipProviderValue; rootProps: TooltipRootProps}

type TriggerScope = MemberScope & {api: TooltipApi; value: string | undefined}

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
      {(provider) => <Member joins={provider()} rootProps={props} />}
    </Show>
  )
}

function Member(props: MemberProps): JSX.Element {
  const provider = untrack(() => props.joins)
  const rootProps = untrack(() => props.rootProps)
  const {members} = provider.machine
  const key = `tooltip-member-${createUniqueId()}`
  const [, settings] = splitProps(rootProps, ['children'])
  const readSettings = () => ({...settings})
  createRenderEffect(on(readSettings, (snapshot) => members.join({key, props: snapshot})))
  onCleanup(() => members.leave(key))
  onMount(() => {
    if (rootProps.open ?? rootProps.defaultOpen) members.show(key)
  })
  const scoped = createMemo(() => scopeApi({provider, key}))
  return (
    <Ark.RootProvider value={scoped}>
      <MemberContext.Provider value={{provider, key}}>{rootProps.children}</MemberContext.Provider>
    </Ark.RootProvider>
  )
}

function scopeApi(scope: MemberScope): TooltipApi {
  const {provider, key} = scope
  const api = provider.machine.api()
  const active = api.triggerValue === null ? undefined : decodeTrigger(api.triggerValue)
  const ownTrigger = active?.key === key ? active : undefined
  return {
    ...api,
    open: api.open && ownTrigger !== undefined,
    triggerValue: ownTrigger?.value ?? null,
    setOpen: (open) => {
      if (open) provider.machine.members.show(key)
      else if (ownTrigger !== undefined) api.setOpen(false)
    },
    setTriggerValue: (value) => api.setTriggerValue(value === null ? null : encodeTrigger({key, value})),
    getTriggerProps: (trigger) => scopeTriggerProps({...scope, api, value: trigger?.value}),
  }
}

function scopeTriggerProps(scope: TriggerScope): TriggerProps {
  const {api, provider, key} = scope
  const value = encodeTrigger({key, value: scope.value})
  const isShownHere = api.open && api.triggerValue === value
  const zagProps = api.getTriggerProps({value})
  const scoped = {
    ...zagProps,
    'data-value': scope.value,
    'aria-describedby': isShownHere ? zagProps['aria-describedby'] : undefined,
    'data-state': isShownHere ? 'open' : 'closed',
    'data-expanded': isShownHere ? '' : undefined,
  }
  const member = provider.machine.members.find(key)
  if (member === undefined || member.props.disabled) return withoutZagHandlers(scoped)
  return mergeProps(scoped, provider.gestures.handlersFor({value, member}))
}

function withoutZagHandlers(props: TriggerProps): TriggerProps {
  const [, attributes] = splitProps(props, ZAG_TRIGGER_HANDLERS)
  return attributes
}

function Trigger(props: ComponentProps<typeof Ark.Trigger>): JSX.Element {
  const member = useContext(MemberContext)
  if (member !== undefined) registerTrigger({member, value: untrack(() => props.value)})
  return <NativeTrigger {...props} />
}

function registerTrigger(options: {member: MemberScope; value: string | undefined}): void {
  const {triggers} = options.member.provider.machine
  const value = encodeTrigger({key: options.member.key, value: options.value})
  triggers.add(value)
  onCleanup(() => triggers.remove(value))
}

function Positioner(props: ComponentProps<typeof Ark.Positioner>): JSX.Element {
  return <>{props.children}</>
}

function Content(props: ComponentProps<typeof Ark.Content>): JSX.Element {
  const [local, rest] = splitProps(props, ['class', 'children'])
  const member = useContext(MemberContext)
  return (
    <Show when={member?.provider.activeBox(member.key)}>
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
