import {ark} from '@ark-ui/solid/factory'
import {Tooltip as Ark} from '@ark-ui/solid/tooltip'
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

const TEXT = 'flex shrink-0 items-center justify-center w-max max-w-56 text-center'

const MemberKeyContext = createContext<string>()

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

function Member(props: {provider: TooltipProviderValue; root: TooltipRootProps}): JSX.Element {
  const {machine} = untrack(() => props.provider)
  const root = untrack(() => props.root)
  const key = `tooltip-member-${createUniqueId()}`
  const [, settings] = splitProps(root, ['children'])
  const readSettings = () => ({...settings})
  createRenderEffect(on(readSettings, (snapshot) => machine.members.join({key, props: snapshot})))
  onCleanup(() => machine.members.leave(key))
  onMount(() => {
    if (root.open ?? root.defaultOpen) machine.show(key)
  })
  const scoped = createMemo(() => scopeApi({api: machine.api(), key, show: machine.show}))
  return (
    <Ark.RootProvider value={scoped}>
      <MemberKeyContext.Provider value={key}>{root.children}</MemberKeyContext.Provider>
    </Ark.RootProvider>
  )
}

function scopeApi(options: {api: TooltipApi; key: string; show: (value: string) => void}): TooltipApi {
  const {api, key, show} = options
  const active = api.triggerValue === null ? undefined : decodeTrigger(api.triggerValue)
  const ownTrigger = active?.key === key ? active : undefined
  return {
    ...api,
    open: api.open && ownTrigger !== undefined,
    triggerValue: ownTrigger?.value ?? null,
    setOpen: (open) => {
      if (open) show(ownTrigger === undefined ? key : encodeTrigger(ownTrigger))
      else if (ownTrigger !== undefined) api.setOpen(false)
    },
    setTriggerValue: (value) => api.setTriggerValue(value === null ? null : encodeTrigger({key, value})),
    getTriggerProps: (trigger) => {
      const value = encodeTrigger({key, value: trigger?.value})
      const isShown = api.open && api.triggerValue === value
      const triggerProps = api.getTriggerProps({value})
      return {
        ...triggerProps,
        'data-value': trigger?.value,
        'data-tooltip-value': value,
        'aria-describedby': isShown ? triggerProps['aria-describedby'] : undefined,
        'data-state': isShown ? 'open' : 'closed',
        'data-expanded': isShown ? '' : undefined,
      }
    },
  }
}

const Trigger = nativeFocusPart(Ark.Trigger, 'button')

function Positioner(props: ComponentProps<typeof Ark.Positioner>): JSX.Element {
  return <>{props.children}</>
}

function Content(props: ComponentProps<typeof Ark.Content>): JSX.Element {
  const [local, rest] = splitProps(props, ['class', 'children'])
  const provider = useTooltipProvider()
  const key = useContext(MemberKeyContext)
  return (
    <Show when={key !== undefined && provider?.activeBox(key)}>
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
