import {For, Show, type JSX} from 'solid-js'
import X from 'lucide-solid/icons/x'
import type {IconName} from '@conciv/frontend-plugin-api'
import {Icon} from '@conciv/ui-kit-chat'
import type {LinkOptions} from '@tanstack/solid-router'
import {Button, Loader, Toast, ToastGroup, TooltipIconButton, buttonClass, createToaster} from '@conciv/ui-kit-system'
import {Link} from '../lib/link.js'

export type NoticeTone = 'info' | 'success' | 'warn' | 'danger'

type NoticeAction = {label: string; run: () => void}

export type NoticeLinkAction = {label: string; link: LinkOptions; onClick?: (event: MouseEvent) => void}

type NoticeIcon = IconName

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
}

type NoticeHandle = {dismiss: () => void}

export type Notify = (message: string, options?: NoticeOptions) => NoticeHandle

export type NoticeStore = {
  notify: Notify
  remove: (key: string) => void
  Toaster: () => JSX.Element
}

type NoticeExtras = {icon?: NoticeIcon; actions: readonly NoticeAction[]; linkAction?: NoticeLinkAction}

const FUSE_MS = 6_000

const TOAST_TYPE: Record<NoticeTone, string> = {info: 'info', success: 'success', warn: 'warning', danger: 'error'}

const NOTICE =
  'w-full flex items-center gap-2 text-[0.75rem] leading-[1.4] font-medium font-chat px-2.5 py-2 border rounded-chat-surface-md shadow-chat-lg [word-break:break-word]'
const STACKED =
  'w-full overflow-hidden rounded-chat-surface-md bg-chat-panel [translate:var(--x)_var(--y)] [scale:var(--scale)] [z-index:var(--z-index)] [height:var(--height)] [opacity:var(--opacity)] data-[overlap]:[opacity:calc(var(--opacity)*clamp(0,3_-_var(--index),1))] [transition:translate_400ms_var(--chat-ease),scale_400ms_var(--chat-ease),opacity_240ms_var(--chat-ease),height_400ms_var(--chat-ease)] motion-reduce:[transition:opacity_240ms_var(--chat-ease)]'
const ICON_SLOT = 'shrink-0 flex items-center h-1lh'
const ICON = 'size-3.5 block'
const DESCRIPTION = 'font-normal text-chat-text-3'
const ACTION_ROW = 'flex flex-wrap gap-x-3 gap-y-1 pt-1'
const ACTION = 'shrink-0 font-semibold'
const ACTION_LINK = buttonClass({variant: 'link', size: 'bare', class: ACTION})
const DISMISS = 'shrink-0 size-5 rounded-chat-pill'

const TONE_INFO = 'border-chat-line bg-chat-fill text-chat-text-2'
const TONE_SUCCESS = 'border-chat-success-18 bg-chat-fill text-chat-text-2'
const TONE_WARN = 'border-chat-warn-20 bg-chat-fill text-chat-warn'
const TONE_DANGER = 'border-chat-danger-line bg-chat-danger-10 text-chat-danger'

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

function NoticeIconSlot(props: {type: string | undefined; icon: NoticeIcon | undefined}): JSX.Element {
  const icon = (): NoticeIcon | undefined => props.icon ?? (props.type === 'success' ? 'check' : undefined)
  return (
    <Show
      when={props.type === 'loading'}
      fallback={
        <Show when={icon()}>
          {(name) => (
            <span class={ICON_SLOT} aria-hidden="true">
              <Icon name={name()} class={ICON} />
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

export function StandingNotice(props: {
  message: string
  action?: NoticeAction
  linkAction?: NoticeLinkAction
  tone?: 'warn' | 'danger'
  actionRef?: (element: HTMLElement) => void
}): JSX.Element {
  const warn = (): boolean => props.tone === 'warn'
  return (
    <div class="p-2.5">
      <div class={`${NOTICE} ${warn() ? TONE_WARN : TONE_DANGER}`} role={warn() ? 'status' : 'alert'}>
        <p class="flex-1 min-w-0 m-0">{props.message}</p>
        <Show when={props.action}>
          {(action) => (
            <Button
              variant="link"
              size="bare"
              class={ACTION}
              ref={(button: HTMLButtonElement) => props.actionRef?.(button)}
              onClick={() => action().run()}
            >
              {action().label}
            </Button>
          )}
        </Show>
        <Show when={props.linkAction}>
          {(action) => (
            <Link
              {...action().link}
              class={ACTION_LINK}
              ref={(element: HTMLAnchorElement) => props.actionRef?.(element)}
              onClick={(event) => action().onClick?.(event)}
            >
              {action().label}
            </Link>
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
    const extras: NoticeExtras = {
      icon: options.icon,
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
                <div class="flex-1 min-w-0">
                  <Toast.Title>{toast().title}</Toast.Title>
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
                      {action().label}
                    </Link>
                  )}
                </Show>
                <Toast.CloseTrigger
                  asChild={(triggerProps) => (
                    <TooltipIconButton tooltip="Dismiss" class={DISMISS} {...triggerProps()}>
                      <X class="size-3.5 block" aria-hidden="true" />
                    </TooltipIconButton>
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
