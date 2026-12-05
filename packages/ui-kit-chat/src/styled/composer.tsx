import {log} from 'evlog'
import {createMemo, Show, type Component, type JSX, children, type ParentProps} from 'solid-js'
import {Dynamic} from 'solid-js/web'
import Paperclip from 'lucide-solid/icons/paperclip'
import {Tooltip, TooltipIconButtonSlot} from '@conciv/ui-kit-system'
import {button, useMachine} from '@conciv/ui-kit-system/agent'
import {Composer as ComposerPrimitive} from '../primitives/composer/composer.js'
import {useComposerContext} from '../primitives/composer/composer-context.js'
import {useComposerHandlers} from '../primitives/composer/composer-handlers.js'
import {useComposer} from '../store/chat-context.js'
import type {AttachmentAdapter} from '../primitives/attachment/attachment-adapter.js'
import {AttachmentUI, type RemoveAttachment} from './attachment-ui.js'
import {QueueItem} from '../primitives/queue-item/queue-item.js'
import {FOCUS} from './classes.js'

function Slot(props: ParentProps<{fallback?: JSX.Element; class?: string}>): JSX.Element {
  const resolved = children(() => props.children)
  return (
    <Show when={resolved()} fallback={props.fallback}>
      {props.class ? <span class={props.class}>{resolved()}</span> : resolved()}
    </Show>
  )
}

export type ComposerProps = {
  placeholder?: string

  inputLabel?: string
  children?: JSX.Element
  busy?: JSX.Element
  inputRef?: (element: HTMLTextAreaElement) => void
  attachmentAdapter?: AttachmentAdapter
  AttachmentComponent?: Component<{onRemove?: RemoveAttachment}>
}

const GHOST =
  'self-start pad-optical-1.25 text-chat-base svg:icon-line rounded-chat-sm border-none cursor-pointer shrink-0 inline-flex items-center justify-center text-chat-text-2 bg-transparent transition-colors duration-120 ease-chat enabled:hover:bg-chat-fill-strong enabled:hover:text-chat-text-hi disabled:opacity-40 disabled:cursor-default'
const INPUT = 'block max-h-30 text-chat-text-hi text-chat-md leading-chat placeholder:text-chat-text-3'
const GUTTER = 'flex-none select-none font-chat-mono text-chat-md text-chat-accent'
const BUSY = 'self-start flex items-center min-h-1lh text-chat-md leading-chat'
const ATTACHMENT_LABEL = 'Add an attachment'
const SEND_LABEL = 'Send message'
const STOP_LABEL = 'Stop generating'
const TRAILING_BTN =
  'flex-none inline-flex items-center pad-optical-1.25 rounded-chat-sm border-none cursor-pointer font-chat text-chat-base font-medium bg-transparent transition-colors duration-120 ease-chat hover:bg-chat-fill-strong disabled:opacity-40 disabled:cursor-default'
const TRAILING_SEND_ACTIVE = 'text-chat-on-accent bg-chat-accent hover:bg-chat-accent-hi'
const TRAILING_SEND_IDLE = 'text-chat-text-3'
const TRAILING_STOP = 'text-chat-text-2'
const TRAILING_HINT = 'text-cap-box font-chat-mono text-chat-2xs leading-normal opacity-70'
const QUEUE_ROW =
  'flex items-center pad-optical-2 text-chat-sm text-chat-text-2 not-first:border-t not-first:border-chat-line-soft'
const QUEUE_ACTION = `${FOCUS} shrink-0 pad-optical-0.75 rounded-chat-sm bg-transparent border-none cursor-pointer font-medium text-chat-xs leading-normal transition-colors duration-120 ease-chat hover:bg-chat-fill-strong`

function reportRemoveFailed(error: unknown): void {
  log.error({action: 'composer', message: 'could not remove the attachment', error})
}

export function ComposerAttachment(props: {
  component?: Component<{onRemove?: RemoveAttachment}>
  onRemoveFailed: (error: unknown) => void
}): JSX.Element {
  const context = useComposerContext()
  const remove = (id: string): void => {
    context.removeAttachment(id).catch(props.onRemoveFailed)
  }
  return (
    <Show when={props.component} fallback={<AttachmentUI onRemove={remove} />}>
      {(component) => <Dynamic component={component()} onRemove={remove} />}
    </Show>
  )
}

function TrailingSend(props: {disabled: boolean}): JSX.Element {
  const service = useMachine({
    machine: button,
    props: {
      type: 'submit',
      get disabled() {
        return props.disabled
      },
    },
  })
  const api = createMemo(() => button.connect(service, service.normalize))
  return (
    <button
      {...api().getRootProps()}
      class={`${TRAILING_BTN}  ${props.disabled ? TRAILING_SEND_IDLE : TRAILING_SEND_ACTIVE}`}
      aria-label={SEND_LABEL}
    >
      <span class="text-cap-box">Send</span>
      <span class={TRAILING_HINT} aria-hidden="true">
        ⏎
      </span>
    </button>
  )
}

function TrailingStop(props: {onStop: () => void}): JSX.Element {
  const service = useMachine({
    machine: button,
    props: {
      type: 'button',
      action: (event) => {
        event.preventDefault()
        props.onStop()
      },
    },
  })
  const api = createMemo(() => button.connect(service, service.normalize))
  return (
    <button {...api().getRootProps()} class={`${TRAILING_BTN}  ${TRAILING_STOP}`} aria-label={STOP_LABEL}>
      <span class="text-cap-box">Stop</span>
      <span class={TRAILING_HINT} aria-hidden="true">
        ^C
      </span>
    </button>
  )
}

function TrailingControls(): JSX.Element {
  const composer = useComposer()
  const context = useComposerContext()
  const handlers = useComposerHandlers()
  const cancel = () => (handlers.onCancel ? handlers.onCancel() : composer.cancel())
  const sendDisabled = () => context.sendingAttachments() || (!composer.canSend() && context.staged() === 0)
  return (
    <Show when={composer.isRunning()} fallback={<TrailingSend disabled={sendDisabled()} />}>
      <TrailingStop onStop={cancel} />
    </Show>
  )
}

export function Composer(props: ComposerProps): JSX.Element {
  return (
    <ComposerPrimitive.Root
      attachmentAdapter={props.attachmentAdapter}
      class="border-t border-chat-line bg-chat-rail-bg flex flex-col relative"
    >
      <div class="border-b border-chat-line-soft flex flex-col empty:hidden">
        <ComposerPrimitive.Queue>
          {() => (
            <div class={QUEUE_ROW}>
              <QueueItem.Text class="text-cap-box flex-1 min-w-0 truncate" />
              <QueueItem.Steer class={`${QUEUE_ACTION} text-chat-accent`}>
                <span class="text-cap-box block">Steer</span>
              </QueueItem.Steer>
              <QueueItem.Remove class={`${QUEUE_ACTION} text-chat-text-3 hover:text-chat-text`}>
                <span class="text-cap-box block">Remove</span>
              </QueueItem.Remove>
            </div>
          )}
        </ComposerPrimitive.Queue>
      </div>
      <div class="px-2 py-1.5 flex shrink-0 flex-nowrap gap-2 scrollbar-hidden overflow-x-auto empty:hidden">
        <ComposerPrimitive.Attachments
          component={() => (
            <ComposerAttachment component={props.AttachmentComponent} onRemoveFailed={reportRemoveFailed} />
          )}
        />
      </div>
      <div class="ps-chat-inset pb-2.25 pe-3 pt-2.25 flex gap-2 min-h-11 items-baseline">
        <Tooltip.Group>
          <span class={GUTTER} aria-hidden="true">
            ❯
          </span>
          <ComposerPrimitive.Input
            unstyled
            ref={props.inputRef}
            placeholder={props.placeholder ?? 'Ask anything…'}
            class={`${INPUT} flex-1`}
            aria-label={props.inputLabel ?? 'Message'}
            addAttachmentOnPaste={props.attachmentAdapter !== undefined}
          />
          <Show when={props.attachmentAdapter}>
            <TooltipIconButtonSlot tooltip={ATTACHMENT_LABEL} wrapperClass="shrink-0">
              {(buttonProps) => (
                <ComposerPrimitive.AddAttachment {...buttonProps()} class={GHOST}>
                  <Paperclip size={16} aria-hidden="true" />
                </ComposerPrimitive.AddAttachment>
              )}
            </TooltipIconButtonSlot>
          </Show>
          <Slot>{props.children}</Slot>
          <Slot fallback={<TrailingControls />} class={BUSY}>
            {props.busy}
          </Slot>
        </Tooltip.Group>
      </div>
    </ComposerPrimitive.Root>
  )
}
