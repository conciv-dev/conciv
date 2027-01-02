import {Link} from '../lib/link.js'
import {Dynamic} from 'solid-js/web'
import X from 'lucide-solid/icons/x'
import {Icon} from '@conciv/ui-kit-chat'
import type {LinkOptions} from '@tanstack/solid-router'
import type {IconName} from '@conciv/frontend-plugin-api'
import {type Component, For, type JSX, Show} from 'solid-js'
import {
  Button,
  buttonClass,
  ButtonLabel,
  createToaster,
  Loader,
  Toast,
  ToastGroup,
  Tooltip,
} from '@conciv/ui-kit-system'

export type NoticeTone = 'info' | 'success' | 'warn' | 'danger'

type NoticeAction = {label: string; run: () => void}

type NoticeLinkAction = {label: string; link: LinkOptions; onClick?: (event: MouseEvent) => void}

type NoticeIcon = IconName | Component

type NoticeOptions = {
  key?: string
  tone?: NoticeTone
  description?: string
  icon?: NoticeIcon
  duration?: number
  loading?: boolean
  action?: NoticeAction
  actions?: readonly NoticeAction[]
  linkAction?: NoticeLinkAction
  persist?: boolean
  onDismiss?: () => void
}

type NoticeHandle = {dismiss: () => void}

type Notify = (message: string, options?: NoticeOptions) => NoticeHandle

export type NoticeStore = {
  notify: Notify
  remove: (key: string) => void
  Toaster: () => JSX.Element
}

type NoticeExtras = {icon?: Component; actions: readonly NoticeAction[]; linkAction?: NoticeLinkAction}

const FUSE_MS = 6_000

const TOAST_TYPE: Record<NoticeTone, string> = {info: 'info', success: 'success', warn: 'warning', danger: 'error'}

const NOTICE =
  'w-full flex items-center text-sm leading-snug font-medium font-sans row-optical-2.5 border rounded-lg shadow-lg wrap-anywhere'
const STACKED =
  'w-full overflow-hidden rounded-lg bg-base [translate:var(--x)_var(--y)] [scale:var(--scale)] [z-index:var(--z-index)] [height:var(--height)] [opacity:var(--opacity)] data-[overlap]:[opacity:calc(var(--opacity)*clamp(0,3_-_var(--index),1))] [transition:translate_400ms_var(--ease-out),scale_400ms_var(--ease-out),opacity_240ms_var(--ease-out),height_400ms_var(--ease-out)] motion-reduce:[transition:opacity_240ms_var(--ease-out)]'
const ICON_SLOT = 'shrink-0 flex'
const ICON = 'block'
const DESCRIPTION = 'text-cap-box font-normal color-faint'
const ACTION_ROW = 'flex flex-wrap gap-x-3 gap-y-1'
const ACTION = 'shrink-0 font-semibold'
const ACTION_LINK = buttonClass({variant: 'link', size: 'bare', class: ACTION})
const DISMISS = 'focus-ring shrink-0 size-5 icon-lg rounded-pill'

const TONE_INFO = 'border-base bg-hover color-muted'
const TONE_SUCCESS = 'border-transparent bg-success-soft color-muted'
const TONE_WARN = 'border-transparent bg-warning-soft color-warning'
const TONE_DANGER = 'border-transparent bg-error-soft color-error'

function toneClass(type: string | undefined): string {
  if (type === 'success') return TONE_SUCCESS
  if (type === 'warning') return TONE_WARN
  if (type === 'error') return TONE_DANGER
  return TONE_INFO
}

function noticeActions(options: NoticeOptions): readonly NoticeAction[] {
  if (options.actions) return options.actions
  return options.action ? [options.action] : []
}

function noticeDuration(options: NoticeOptions, actions: readonly NoticeAction[]): number {
  if (options.persist === true || options.loading === true) return Number.POSITIVE_INFINITY
  if (options.duration !== undefined) return options.duration
  return actions.length > 0 || options.linkAction ? Number.POSITIVE_INFINITY : FUSE_MS
}

function SuccessIcon(): JSX.Element {
  return <Icon name="check" class={ICON} />
}

function NoticeIconSlot(props: {type: string | undefined; icon: Component | undefined}): JSX.Element {
  const icon = (): Component | undefined => props.icon ?? (props.type === 'success' ? SuccessIcon : undefined)
  return (
    <Show
      when={props.type === 'loading'}
      fallback={
        <Show when={icon()}>
          {(art) => (
            <span class={ICON_SLOT} aria-hidden="true">
              <Dynamic component={art()} />
            </span>
          )}
        </Show>
      }
    >
      <span class={ICON_SLOT}>
        <Loader.Root size="sm" bare>
          <Loader.Indicator class={ICON} />
        </Loader.Root>
      </span>
    </Show>
  )
}

export function StandingNotice(props: {message: string; action?: NoticeAction; tone?: 'warn' | 'danger'}): JSX.Element {
  const warn = (): boolean => props.tone === 'warn'
  return (
    <div class="p-2.5">
      <div class={`${NOTICE} ${warn() ? TONE_WARN : TONE_DANGER}`} role={warn() ? 'status' : 'alert'}>
        <p class="flex-1 min-w-0 text-cap-box">{props.message}</p>
        <Show when={props.action}>
          {(action) => (
            <Button variant="link" size="bare" class={ACTION} onClick={() => action().run()}>
              {action().label}
            </Button>
          )}
        </Show>
      </div>
    </div>
  )
}

export function createNoticeStore(): NoticeStore {
  const toaster = createToaster({placement: 'top', gap: 8, offsets: '0.625rem', overlap: true})

  const notify: Notify = (message, options = {}) => {
    const actions = noticeActions(options)
    const single = actions.length === 1 ? actions[0] : undefined
    const icon = options.icon
    const extras: NoticeExtras = {
      icon: typeof icon === 'string' ? () => <Icon name={icon} class={ICON} /> : icon,
      actions: actions.length > 1 ? actions : [],
      linkAction: options.linkAction,
    }
    const id = toaster.create({
      ...(options.key ? {id: options.key} : {}),
      ...(single ? {action: {label: single.label, onClick: single.run}} : {}),
      title: message,
      description: options.description,
      type: options.loading === true ? 'loading' : TOAST_TYPE[options.tone ?? 'info'],
      duration: noticeDuration(options, actions),
      meta: {notice: extras},
      onStatusChange({status}) {
        if (status === 'dismissing') options.onDismiss?.()
      },
    })
    return {dismiss: () => toaster.remove(id)}
  }

  const remove = (key: string): void => toaster.remove(key)

  function Toaster(): JSX.Element {
    return (
      <ToastGroup toaster={toaster} style={{position: 'absolute'}}>
        {(toast) => {
          const extras = (): NoticeExtras | undefined => toast().meta?.notice
          return (
            <Toast.Root class={STACKED} role={toast().type === 'error' ? 'alert' : 'status'}>
              <div class={`${NOTICE} h-full ${toneClass(toast().type)}`}>
                <NoticeIconSlot type={toast().type} icon={extras()?.icon} />
                <div class="flex-1 min-w-0 flex flex-col gap-2">
                  <Toast.Title class="text-cap-box">{toast().title}</Toast.Title>
                  <Show when={toast().description}>
                    {(description) => <Toast.Description class={DESCRIPTION}>{description()}</Toast.Description>}
                  </Show>
                  <Show when={extras()?.actions.length}>
                    <div class={ACTION_ROW}>
                      <For each={extras()?.actions}>
                        {(action) => (
                          <Toast.ActionTrigger
                            onClick={() => action.run()}
                            asChild={(triggerProps) => (
                              <Button variant="link" size="bare" class={ACTION} {...triggerProps()}>
                                {action.label}
                              </Button>
                            )}
                          />
                        )}
                      </For>
                    </div>
                  </Show>
                </div>
                <Show when={toast().action}>
                  {(action) => (
                    <Toast.ActionTrigger
                      asChild={(triggerProps) => (
                        <Button variant="link" size="bare" class={ACTION} {...triggerProps()}>
                          {action().label}
                        </Button>
                      )}
                    />
                  )}
                </Show>
                <Show when={extras()?.linkAction}>
                  {(action) => (
                    <Link {...action().link} class={ACTION_LINK} onClick={(event) => action().onClick?.(event)}>
                      <ButtonLabel>{action().label}</ButtonLabel>
                    </Link>
                  )}
                </Show>
                <Toast.CloseTrigger
                  asChild={(closeProps) => (
                    <Tooltip.Root ids={{trigger: closeProps().id}}>
                      <Tooltip.Trigger
                        {...closeProps()}
                        asChild={(triggerProps) => (
                          <Button {...triggerProps()} variant="ghost" size="none" class={DISMISS} aria-label="Dismiss">
                            <X class="block" aria-hidden="true" />
                          </Button>
                        )}
                      />
                      <Tooltip.Content>Dismiss</Tooltip.Content>
                    </Tooltip.Root>
                  )}
                />
              </div>
            </Toast.Root>
          )
        }}
      </ToastGroup>
    )
  }

  return {notify, remove, Toaster}
}
