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
import {LayerAreaContext} from './layer-portal.js'
import {nativeFocusPart, type FocusArgument} from './native-focus.js'
import type {TooltipApi, TooltipMember, TooltipRootProps, ZagTriggerProps} from './tooltip-machine.js'
import {TooltipProvider, useTooltipProvider, type TooltipProviderValue} from './tooltip-provider.js'

type MemberScope = {provider: TooltipProviderValue; key: string}

type MemberProps = {provider: TooltipProviderValue; rootProps: TooltipRootProps}

type TriggerScope = MemberScope & {member: TooltipMember | undefined; isShown: boolean}

type TriggerProps = Omit<ComponentProps<typeof Ark.Trigger>, 'value'>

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
    if (rootProps.open) machine.show.trigger(key)
  })
  const memberApi = createMemo(() => scopeApi({provider, key}))
  return (
    <Ark.RootProvider value={memberApi}>
      <MemberContext.Provider value={{provider, key}}>{rootProps.children}</MemberContext.Provider>
    </Ark.RootProvider>
  )
}

function scopeApi(scope: MemberScope): TooltipApi {
  const {machine} = scope.provider
  const isShown = machine.active.isMember(scope.key) && machine.api().open
  const member = machine.members.find(scope.key)
  return {
    ...untrack(machine.api),
    open: isShown,
    getTriggerProps: () => scopeTriggerProps({...scope, member, isShown}),
  }
}

function scopeTriggerProps(scope: TriggerScope): ZagTriggerProps {
  const {provider, key, member, isShown} = scope
  const readZagProps = () => provider.machine.api().getTriggerProps({value: key})
  const zagProps = untrack(readZagProps)
  const ownProps = {
    ...withLiveHandlers(zagProps, readZagProps),
    'data-value': undefined,
    'aria-describedby': isShown ? zagProps['aria-describedby'] : undefined,
    'data-state': isShown ? 'open' : 'closed',
    'data-expanded': dataAttr(isShown),
  }
  const triggerProps = mergeProps(ownProps, provider.gestures.handlersFor(key))
  return member === undefined || member.props.disabled ? withHandlersEmptied(triggerProps) : triggerProps
}

function withLiveHandlers<Props extends object>(snapshot: Props, readLive: () => Props): Props {
  const live = readHandlerNames(snapshot).map((name) => [
    name,
    (event: Event) => callLiveHandler(readLive()[name], event),
  ])
  return {...snapshot, ...Object.fromEntries(live)}
}

function callLiveHandler<Handler>(handler: Handler, event: Event): void {
  if (typeof handler === 'function') handler(event)
}

function withHandlersEmptied<Props extends object>(props: Props): Props {
  return {...props, ...Object.fromEntries(readHandlerNames(props).map((name) => [name, undefined]))}
}

function readHandlerNames<Props extends object>(props: Props): Array<Extract<keyof Props, string>> {
  const names: Array<Extract<keyof Props, string>> = []
  for (const name in props) if (HANDLER_NAME.test(name)) names.push(name)
  return names
}

function useMember(): MemberScope {
  const member = useContext(MemberContext)
  if (member === undefined) throw new Error('Tooltip parts must be inside Tooltip.Root')
  return member
}

function Trigger(props: TriggerProps): JSX.Element {
  const {provider, key} = useMember()
  onCleanup(() => provider.machine.triggers.remove(key))
  return <NativeTrigger {...props} />
}

function cameFromHiddenElement(event: FocusArgument): boolean {
  const view = event.currentTarget.ownerDocument.defaultView
  const from = event.relatedTarget
  return view !== null && from instanceof view.Element && !from.checkVisibility()
}

function Content(props: ComponentProps<typeof Ark.Content>): JSX.Element {
  const [local, rest] = splitProps(props, ['class', 'children'])
  const member = useMember()
  const area = useContext(LayerAreaContext)
  return (
    <Show when={member.provider.layer(member.key)}>
      {(mount) => (
        <Portal mount={mount()}>
          <ark.div {...area?.()} {...rest} class={cx(CONTENT_ROW, local.class)}>
            <CapText>{local.children}</CapText>
          </ark.div>
        </Portal>
      )}
    </Show>
  )
}

export const Tooltip = {Root, Trigger, Content, Provider: TooltipProvider}
