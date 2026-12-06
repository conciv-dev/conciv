import {createMemo, createUniqueId, onCleanup, onMount, Show, splitProps, type JSX} from 'solid-js'
import {Dynamic} from 'solid-js/web'
import {mergeProps} from '@zag-js/solid'
import {useEnvironmentContext} from '@ark-ui/solid/environment'
import {Tooltip} from './tooltip.js'
import {useTooltipGroup} from './tooltip-group.js'
import {useSharedTooltip, type SharedTooltip} from './truncated-text.js'
import {Kbd} from './kbd.js'
import {buttonClass} from './button.js'
import {useMachine} from './agent/use-machine.js'
import {callHandler} from './call-handler.js'
import * as button from './machines/button/button.js'

export type TooltipIconButtonVariant = 'ghost' | 'solid'
export type TooltipIconButtonSide = 'top' | 'bottom' | 'left' | 'right'
export type TooltipIconButtonSize = 'icon-xs' | 'icon-sm' | 'icon' | 'icon-lg'

const BASE =
  'inline-flex items-center justify-center svg:block svg:shrink-0 cursor-pointer trans-press focus-ring disabled:opacity-50 disabled:cursor-not-allowed press-scale'

const VARIANT: Record<TooltipIconButtonVariant, string> = {
  ghost: 'rounded-chat-surface-md bg-transparent text-chat-text-2 hover:text-chat-text hover:bg-chat-fill-strong',
  solid: 'rounded-chat-surface-md bg-chat-accent text-chat-on-accent hover:bg-chat-accent-hi',
}

function TooltipLabel(props: {tooltip: string; shortcut: string | undefined}): JSX.Element {
  return (
    <>
      {props.tooltip}
      <Show when={props.shortcut}>{(shortcut) => <Kbd>{shortcut()}</Kbd>}</Show>
    </>
  )
}

function iconButtonClass(
  variant: TooltipIconButtonVariant | undefined,
  size: TooltipIconButtonSize | undefined,
  custom: string | undefined,
): string {
  if (size === undefined && custom !== undefined) return `${BASE}  ${VARIANT[variant ?? 'ghost']}  ${custom}`
  return buttonClass({variant: variant ?? 'ghost', size: size ?? 'icon', class: custom})
}

export type TooltipIconButtonProps = JSX.ButtonHTMLAttributes<HTMLButtonElement> & {
  tooltip: string
  shortcut?: string
  side?: TooltipIconButtonSide
  variant?: TooltipIconButtonVariant
  size?: TooltipIconButtonSize
  keepOpenOnClick?: boolean
}

function sharedTooltipFor(side: TooltipIconButtonSide | undefined): SharedTooltip | undefined {
  if (useTooltipGroup() !== undefined) return undefined
  return useSharedTooltip(side)
}

export function TooltipIconButton(props: TooltipIconButtonProps): JSX.Element {
  return (
    <Show when={sharedTooltipFor(props.side)} fallback={<OwnTooltipIconButton {...props} />}>
      {(shared) => <SharedTooltipIconButton {...props} shared={shared()} />}
    </Show>
  )
}

function SharedTooltipIconButton(props: TooltipIconButtonProps & {shared: SharedTooltip}): JSX.Element {
  const [local, rest] = splitProps(props, [
    'tooltip',
    'shortcut',
    'side',
    'variant',
    'size',
    'class',
    'keepOpenOnClick',
    'shared',
    'children',
    'ref',
    'id',
    'type',
    'disabled',
    'onClick',
  ])
  const generated = `button:${createUniqueId()}`
  const rootId = () => local.id ?? generated
  const service = useMachine({
    machine: button,
    props: {
      get id() {
        return rootId()
      },
      get ids() {
        return {root: rootId()}
      },
      get type() {
        return local.type ?? 'button'
      },
      get disabled() {
        return local.disabled
      },
      action: (event) => callHandler({handler: local.onClick, event}),
    },
  })
  const api = createMemo(() => button.connect(service, service.normalize))
  onMount(() => {
    const shared = local.shared
    const value = rootId()
    shared.register(value, {
      kind: 'label',
      keepOpenOnClick: local.keepOpenOnClick,
      render: () => <TooltipLabel tooltip={local.tooltip} shortcut={local.shortcut} />,
    })
    onCleanup(() => shared.release(value))
  })
  return (
    <Tooltip.Trigger
      value={rootId()}
      class={iconButtonClass(local.variant, local.size, local.class)}
      {...rest}
      aria-label={local.tooltip}
      asChild={(triggerProps) => (
        <button {...mergeProps(api().getRootProps(), local.shared.describe(rootId(), triggerProps()))} ref={local.ref}>
          {local.children}
        </button>
      )}
    />
  )
}

function OwnTooltipIconButton(props: TooltipIconButtonProps): JSX.Element {
  const [local, rest] = splitProps(props, [
    'tooltip',
    'shortcut',
    'side',
    'variant',
    'size',
    'class',
    'keepOpenOnClick',
    'id',
    'type',
    'disabled',
    'onClick',
    'children',
    'ref',
  ])
  const generated = `button:${createUniqueId()}`
  const rootId = () => local.id ?? generated
  const service = useMachine({
    machine: button,
    props: {
      get id() {
        return rootId()
      },
      get ids() {
        return {root: rootId()}
      },
      get type() {
        return local.type ?? 'button'
      },
      get disabled() {
        return local.disabled
      },
      action: (event) => callHandler({handler: local.onClick, event}),
    },
  })
  const api = createMemo(() => button.connect(service, service.normalize))
  return (
    <Tooltip.Root
      ids={{trigger: rootId()}}
      positioning={{strategy: 'fixed', placement: local.side ?? 'top', gutter: 6}}
      closeOnPointerDown={!local.keepOpenOnClick}
      closeOnClick={!local.keepOpenOnClick}
    >
      <Tooltip.Trigger
        class={iconButtonClass(local.variant, local.size, local.class)}
        {...rest}
        aria-label={local.tooltip}
        asChild={(triggerProps) => (
          <Dynamic component="button" {...mergeProps(api().getRootProps(), triggerProps())} ref={local.ref}>
            {local.children}
          </Dynamic>
        )}
      />
      <Tooltip.Positioner>
        <Tooltip.Content>
          <TooltipLabel tooltip={local.tooltip} shortcut={local.shortcut} />
        </Tooltip.Content>
      </Tooltip.Positioner>
    </Tooltip.Root>
  )
}

export type TooltipIconButtonSlotProps = {
  tooltip: string
  shortcut?: string
  side?: TooltipIconButtonSide
  variant?: TooltipIconButtonVariant
  size?: TooltipIconButtonSize
  class?: string
  wrapperClass?: string
  disabled?: boolean
  children: (buttonProps: () => JSX.ButtonHTMLAttributes<HTMLButtonElement>) => JSX.Element
}

export function TooltipIconButtonSlot(props: TooltipIconButtonSlotProps): JSX.Element {
  const [local] = splitProps(props, [
    'tooltip',
    'shortcut',
    'side',
    'variant',
    'size',
    'class',
    'wrapperClass',
    'disabled',
    'children',
  ])
  const environment = useEnvironmentContext()
  const movedFromVisibleElement = (event: FocusEvent): boolean =>
    event.relatedTarget instanceof environment().getWindow().Element && event.relatedTarget.checkVisibility()
  const buttonProps = (describedBy: string | undefined): JSX.ButtonHTMLAttributes<HTMLButtonElement> => ({
    type: 'button',
    class: iconButtonClass(local.variant, local.size, local.class),
    'aria-label': local.tooltip,
    'aria-describedby': describedBy,
  })
  return (
    <Tooltip.Root
      positioning={{strategy: 'fixed', placement: local.side ?? 'top', gutter: 6}}
      disabled={local.disabled}
    >
      <Tooltip.Context>
        {(api) => (
          <Tooltip.Trigger
            asChild={(triggerProps) => (
              <span
                {...triggerProps()}
                class={`inline-flex ${local.wrapperClass ?? ''}`}
                on:focusin={(event) =>
                  event.target.matches(':focus-visible') && movedFromVisibleElement(event) && api().setOpen(true)
                }
                on:focusout={() => api().setOpen(false)}
              >
                {local.children(() => buttonProps(triggerProps()['aria-describedby']))}
              </span>
            )}
          />
        )}
      </Tooltip.Context>
      <Tooltip.Positioner>
        <Tooltip.Content>
          <TooltipLabel tooltip={local.tooltip} shortcut={local.shortcut} />
        </Tooltip.Content>
      </Tooltip.Positioner>
    </Tooltip.Root>
  )
}
