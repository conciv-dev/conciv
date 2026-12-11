import {
  children,
  createContext,
  createMemo,
  createRenderEffect,
  createUniqueId,
  onCleanup,
  onMount,
  Show,
  splitProps,
  untrack,
  useContext,
  type Component,
  type ComponentProps,
  type JSX,
} from 'solid-js'
import {Tooltip as Ark} from '@ark-ui/solid/tooltip'
import {nativeFocusPart} from './native-focus.js'
import {
  memberValue,
  ownsValue,
  readSubValue,
  TooltipProvider,
  useTooltipProvider,
  type TooltipApi,
  type TooltipContentProps,
  type TooltipProviderApi,
  type TooltipRootProps,
} from './tooltip-provider.js'

type Present = (content: TooltipContentProps | undefined) => void

const PresentContext = createContext<Present>()

function scopeApi(options: {api: TooltipApi; key: string; show: (value: string) => void}): TooltipApi {
  const {api, key, show} = options
  const owned = ownsValue({key, value: api.triggerValue})
  return {
    ...api,
    open: api.open && owned,
    triggerValue: owned ? readSubValue({key, value: api.triggerValue}) : null,
    setOpen: (open) => {
      if (open) show(owned && api.triggerValue !== null ? api.triggerValue : key)
      if (!open && owned) api.setOpen(false)
    },
    setTriggerValue: (value) => api.setTriggerValue(value === null ? null : memberValue({key, value})),
    getTriggerProps: (trigger) => {
      const value = memberValue({key, value: trigger?.value})
      const shown = api.open && api.triggerValue === value
      const own = api.getTriggerProps({value})
      return {
        ...own,
        'data-value': trigger?.value,
        'aria-describedby': shown ? own['aria-describedby'] : undefined,
        'data-state': shown ? 'open' : 'closed',
        'data-expanded': shown ? '' : undefined,
      }
    },
  }
}

function Member(props: {provider: TooltipProviderApi; root: TooltipRootProps}): JSX.Element {
  const provider = untrack(() => props.provider)
  const root = untrack(() => props.root)
  const key = `tooltip-member-${createUniqueId()}`
  const [, settings] = splitProps(root, ['children'])
  createRenderEffect(() => provider.join({key, props: {...settings}}))
  onCleanup(() => provider.leave(key))
  onMount(() => {
    if (untrack(() => root.open ?? root.defaultOpen)) provider.show(key)
  })
  const scoped = createMemo(() => scopeApi({api: provider.api(), key, show: provider.show}))
  const present: Present = (content) => provider.present({key, content})
  return (
    <Ark.RootProvider value={scoped}>
      <PresentContext.Provider value={present}>{root.children}</PresentContext.Provider>
    </Ark.RootProvider>
  )
}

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
      {(provider) => <Member provider={provider()} root={props} />}
    </Show>
  )
}

const Trigger = nativeFocusPart(Ark.Trigger, 'button')

function Positioner(props: ComponentProps<typeof Ark.Positioner>): JSX.Element {
  return <>{props.children}</>
}

function Content(props: TooltipContentProps): JSX.Element {
  const present = useContext(PresentContext)
  const [local, rest] = splitProps(props, ['children'])
  const resolved = children(() => local.children)
  createRenderEffect(() => present?.({...rest, children: resolved()}))
  onCleanup(() => present?.(undefined))
  return undefined
}

const Arrow: Component<ComponentProps<typeof Ark.Arrow>> = () => undefined

const ArrowTip: Component<ComponentProps<typeof Ark.ArrowTip>> = () => undefined

export const Tooltip = Object.assign({}, Ark, {
  Provider: TooltipProvider,
  Root,
  Trigger,
  Positioner,
  Content,
  Arrow,
  ArrowTip,
  Group: TooltipProvider,
})
