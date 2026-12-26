import {Show, createMemo, type Component, type JSX} from 'solid-js'
import {createStore} from 'solid-js/store'
import {createHotkeys, formatForDisplay} from '@tanstack/solid-hotkeys'
import Ellipsis from 'lucide-solid/icons/ellipsis'
import Plus from 'lucide-solid/icons/plus'
import {
  ComposerActions,
  ComposerActionsHost,
  ComposerPrimitive,
  ComposerAttachment,
  useChatContext,
  useComposer,
  useComposerContext,
  useComposerHandlers,
  type AttachmentAdapter,
  type ComposerDraftWriter,
} from '@conciv/ui-kit-chat'
import {Tooltip} from '@conciv/ui-kit-system'
import type {WebStorage} from '@internal/storage-history'
import {useEngineReachability} from '../app/engine-provider.js'
import {usePreferences} from '../app/preferences-provider.js'
import {toRawHotkey} from '../lib/hotkey.js'
import {
  ComposerInputAdapter,
  type ComposerInputHandle,
  type ComposerTriggerSources,
  type SelectionOffsets,
} from './composer-input-adapter.js'
import {lockedMessage} from '../shell/engine-lock-messages.js'
import {useReportFailure} from '../shell/notice-context.js'
import {SENDS_AS_YOU} from '../agent/ui-agent.js'

type PaneComposerProps = {
  draftStorage: WebStorage
  draftWriter?: ComposerDraftWriter
  draftKey: string
  placeholder: string
  inputLabel: string
  children?: JSX.Element
  prompt?: JSX.Element
  busy?: JSX.Element
  triggers?: ComposerTriggerSources
  onInputReady?: (handle: ComposerInputHandle) => void
  onSelectionChange?: (offsets: SelectionOffsets) => void
  attachmentAdapter?: AttachmentAdapter
  AttachmentComponent?: Component<{onRemove?: (id: string) => void}>
  notes?: JSX.Element
  menuBoundary?: () => Element | undefined
  onSubmitted?: (draft: string) => void
}

const GHOST =
  'size-7 icon-lg rounded-sm border-none cursor-pointer shrink-0 inline-flex items-center justify-center color-muted bg-transparent trans-color-bg enabled:hover:bg-active enabled:hover:color-base disabled:opacity-40 disabled:cursor-default'
const INPUT = 'font-sans color-base text-sm leading-chat placeholder:color-faint'
const GUTTER = 'flex-none ps-1.5 select-none text-cap-box font-mono text-sm leading-chat color-primary'
const TRAILING_BTN =
  'flex-none inline-flex items-center justify-center select-none self-center pad-optical-1.75 rounded-xs border-none cursor-pointer font-mono text-xs leading-inherit font-bold tracking-chat-caps uppercase trans-color-bg disabled:cursor-default'
const TRAILING_SEND_ACTIVE = 'bg-primary color-inverted hover:bg-primary-hover'
const TRAILING_SEND_IDLE = 'bg-active color-muted disabled:opacity-40'
const TRAILING_STOP = 'bg-active color-base hover:bg-hover'
const CAP = 'block text-cap-box'
const SEND_TEXT = 'hidden @narrow:block text-cap-box'
const SEND_HIT_AREA =
  'relative after:content-empty after:absolute after:-inset-x-3 after:-inset-y-1.5 @narrow:after:hidden'
const TRAILING_HINT = `${CAP} font-mono text-xs leading-inherit tracking-normal opacity-65`

const ENGINE_UNREACHABLE_LABEL = 'conciv lost connection to the engine'
const LOCKED_PLACEHOLDER = 'Log in to continue'
const LOCKED_INPUT = 'opacity-50 cursor-not-allowed'
const ATTACHMENT_LABEL = 'Add an attachment'
const SEND_LABEL = 'Send message'
const STOP_LABEL = 'Stop generating'
const STOPPING_LABEL = 'Stopping the run'
const MAX_INLINE_AUTO_ACTIONS = 0
const REMOVE_FAILED = 'Could not remove the attachment.'

function stopTurnHint(): () => string | undefined {
  const preferences = usePreferences()
  return () => {
    const binding = preferences.shortcut('stopTurn').at(0)
    return binding === undefined ? undefined : formatForDisplay(binding)
  }
}

function ComposerSendControl(): JSX.Element {
  const composer = useComposer()
  const context = useComposerContext()
  const reachability = useEngineReachability()
  const stopHint = stopTurnHint()
  const locked = () => lockedMessage(reachability.locked())
  const blocked = () => !reachability.online() || locked() !== null
  const empty = () => composer.isEmpty() && context.staged() === 0
  const idle = () => empty() || composer.isStopping() || blocked() || context.sendingAttachments()
  const sendLabel = (): string => {
    const lockedLabel = locked()
    if (lockedLabel !== null) return lockedLabel
    return reachability.online() ? SEND_LABEL : ENGINE_UNREACHABLE_LABEL
  }
  return (
    <Show
      when={composer.isRunning()}
      fallback={
        <ComposerPrimitive.Send
          class={`${TRAILING_BTN} ${SEND_HIT_AREA} ${idle() ? TRAILING_SEND_IDLE : TRAILING_SEND_ACTIVE}`}
          disabled={blocked()}
          aria-label={sendLabel()}
          data-agent-confirm={SENDS_AS_YOU}
        >
          <span class={SEND_TEXT}>Send</span>
          <span class={TRAILING_HINT} aria-hidden="true">
            ⏎
          </span>
        </ComposerPrimitive.Send>
      }
    >
      <ComposerPrimitive.Cancel
        class={`${TRAILING_BTN} ${TRAILING_STOP}`}
        aria-label={composer.isStopping() ? STOPPING_LABEL : STOP_LABEL}
      >
        <span class={CAP}>{composer.isStopping() ? 'Stopping…' : 'Stop'}</span>
        <Show when={composer.isStopping() ? undefined : stopHint()}>
          {(hint) => (
            <span class={TRAILING_HINT} aria-hidden="true">
              {hint()}
            </span>
          )}
        </Show>
      </ComposerPrimitive.Cancel>
    </Show>
  )
}

function selectedText(): string {
  return document.getSelection()?.toString() ?? ''
}

function composerPlaceholder(locked: boolean, running: boolean, queued: boolean, idle: string): string {
  if (locked) return LOCKED_PLACEHOLDER
  if (queued) return 'Queue another instruction…'
  if (running) return 'Add an instruction…'
  return idle
}

export function PaneComposer(props: PaneComposerProps): JSX.Element {
  let inputHandle: ComposerInputHandle | undefined
  const receiveInputHandle = (handle: ComposerInputHandle): void => {
    inputHandle = handle
    props.onInputReady?.(handle)
  }
  const composer = useComposer()
  const chat = useChatContext()
  const reportFailure = useReportFailure()
  const reachability = useEngineReachability()
  const preferences = usePreferences()
  const handlers = useComposerHandlers()
  const [form, setForm] = createStore<{element: HTMLFormElement | undefined}>({element: undefined})
  const locked = createMemo(() => reachability.locked() !== null)
  const placeholder = createMemo(() =>
    composerPlaceholder(locked(), composer.isRunning(), chat.queue().length > 0, props.placeholder),
  )
  const stopTurn = (event: KeyboardEvent) => {
    if (selectedText() !== '') return
    event.preventDefault()
    if (handlers.onCancel) {
      handlers.onCancel()
      return
    }
    composer.cancel()
  }
  createHotkeys(() =>
    composer.canCancel()
      ? preferences.shortcut('stopTurn').map((binding) => ({
          hotkey: toRawHotkey(binding),
          callback: stopTurn,
          options: {
            target: form.element ?? null,
            ignoreInputs: false,
            preventDefault: false,
            stopPropagation: false,
          },
        }))
      : [],
  )
  return (
    <ComposerPrimitive.Root
      ref={(element) => setForm('element', element)}
      onSubmit={() => props.onSubmitted?.(composer.text())}
      attachmentAdapter={props.attachmentAdapter}
      draftStorage={props.draftStorage}
      draftWriter={props.draftWriter}
      draftKey={props.draftKey}
      class="flex flex-col relative shrink-0 bg-base border-bs border-base"
    >
      <div class="flex flex-nowrap gap-2 overflow-x-auto scrollbar-hidden px-2 py-1.5 shrink-0 empty:hidden">
        {props.notes}
        <ComposerPrimitive.Attachments
          component={() => (
            <ComposerAttachment
              component={props.AttachmentComponent}
              onRemoveFailed={(error) => reportFailure(REMOVE_FAILED, error)}
            />
          )}
        />
      </div>
      <div class="flex items-center gap-2.5 min-h-9 pe-2 ps-3">
        <Show
          when={props.prompt}
          fallback={
            <span class={GUTTER} aria-hidden="true">
              ❯
            </span>
          }
        >
          {(prompt) => prompt()}
        </Show>
        <ComposerInputAdapter
          placeholder={placeholder()}
          editableClass={`${INPUT} flex-1 min-w-0 ${locked() ? LOCKED_INPUT : ''}`}
          disabled={locked()}
          inputLabel={props.inputLabel}
          addAttachmentOnPaste={props.attachmentAdapter !== undefined}
          triggers={props.triggers}
          onReady={receiveInputHandle}
          onSelectionChange={props.onSelectionChange}
          menuBoundary={props.menuBoundary}
          onSubmitted={props.onSubmitted}
        />
        <div class="shrink-0">
          <ComposerActionsHost
            maxInlineAuto={MAX_INLINE_AUTO_ACTIONS}
            onOverflowDismissed={() => inputHandle?.focus()}
            boundary={props.menuBoundary}
          >
            <ComposerActions.Trigger>
              <Ellipsis class="icon-lg block" aria-hidden="true" />
            </ComposerActions.Trigger>
            <ComposerActions.Leading>
              <Show when={props.attachmentAdapter}>
                <Tooltip.Root>
                  <Tooltip.Trigger
                    aria-label={ATTACHMENT_LABEL}
                    asChild={(triggerProps) => (
                      <ComposerPrimitive.AddAttachment {...triggerProps()} class={GHOST} disabled={locked()}>
                        <Plus aria-hidden="true" />
                      </ComposerPrimitive.AddAttachment>
                    )}
                  />
                  <Tooltip.Content>{ATTACHMENT_LABEL}</Tooltip.Content>
                </Tooltip.Root>
              </Show>
            </ComposerActions.Leading>
            <ComposerActions.Trailing>
              <Show when={props.busy} fallback={<ComposerSendControl />}>
                {props.busy}
              </Show>
            </ComposerActions.Trailing>
            {props.children}
          </ComposerActionsHost>
        </div>
      </div>
    </ComposerPrimitive.Root>
  )
}
