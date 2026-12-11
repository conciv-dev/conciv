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
  useContext,
  type ComponentProps,
  type JSX,
} from 'solid-js'
import {Portal} from 'solid-js/web'
import {CapText} from './cap-text.js'
import {nativeFocusPart} from './native-focus.js'
import {decodeTrigger, encodeTrigger, type TooltipApi, type TooltipRootProps} from './tooltip-machine.js'
import {TooltipProvider, useTooltipProvider, type TooltipProviderApi} from './tooltip-provider.js'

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
      {(provider) => renderMember({provider: provider(), root: props})}
    </Show>
  )
}

const Trigger = nativeFocusPart(Ark.Trigger, 'button')

function Positioner(props: ComponentProps<typeof Ark.Positioner>): JSX.Element {
  return <>{props.children}</>
}

function Content(props: ComponentProps<typeof Ark.Content>): JSX.Element {
  const provider = useTooltipProvider()
  const key = useContext(MemberKeyContext)
  return (
    <Show when={key !== undefined && provider?.activeBox(key)}>
      {(mount) => (
        <Portal mount={mount()}>
          <div class={cx(TEXT, props.class)} ref={props.ref}>
            <CapText>{props.children}</CapText>
          </div>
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

function renderMember(options: {provider: TooltipProviderApi; root: TooltipRootProps}): JSX.Element {
  const {provider, root} = options
  const key = `tooltip-member-${createUniqueId()}`
  const [, settings] = splitProps(root, ['children'])
  createRenderEffect(
    on(
      () => ({...settings}),
      (snapshot) => provider.join({key, props: snapshot}),
    ),
  )
  onCleanup(() => provider.leave(key))
  onMount(() => {
    if (root.open ?? root.defaultOpen) provider.show(key)
  })
  const scoped = createMemo(() => scopeApi({api: provider.api(), key, show: provider.show}))
  return (
    <Ark.RootProvider value={scoped}>
      <MemberKeyContext.Provider value={key}>{root.children}</MemberKeyContext.Provider>
    </Ark.RootProvider>
  )
}

function scopeApi(options: {api: TooltipApi; key: string; show: (value: string) => void}): TooltipApi {
  const {api, key, show} = options
  const active = api.triggerValue === null ? undefined : decodeTrigger(api.triggerValue)
  const mine = active?.key === key ? active : undefined
  return {
    ...api,
    open: api.open && mine !== undefined,
    triggerValue: mine?.value ?? null,
    setOpen: (open) => {
      if (open) show(mine === undefined ? key : encodeTrigger(mine))
      else if (mine !== undefined) api.setOpen(false)
    },
    setTriggerValue: (value) => api.setTriggerValue(value === null ? null : encodeTrigger({key, value})),
    getTriggerProps: (trigger) => {
      const value = encodeTrigger({key, value: trigger?.value})
      const isShown = api.open && api.triggerValue === value
      const machineProps = api.getTriggerProps({value})
      return {
        ...machineProps,
        'data-value': trigger?.value,
        'data-tooltip-value': value,
        'aria-describedby': isShown ? machineProps['aria-describedby'] : undefined,
        'data-state': isShown ? 'open' : 'closed',
        'data-expanded': isShown ? '' : undefined,
      }
    },
  }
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
