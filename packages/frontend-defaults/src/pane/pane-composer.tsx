import {Show, createMemo, type Component, type JSX} from 'solid-js'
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
  type AttachmentAdapter,
  type ComposerDraftWriter,
} from '@conciv/ui-kit-chat'
import {TooltipIconButtonSlot} from '@conciv/ui-kit-system'
import type {WebStorage} from '@internal/storage-history'
import {useEngineReachability} from '../app/reachability.js'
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
  'size-7 rounded-chat-sm [border:none] cursor-pointer shrink-0 inline-flex items-center justify-center text-chat-text-2 bg-transparent [transition:background-color_120ms_var(--chat-ease),color_120ms_var(--chat-ease)] [&:hover:not(:disabled)]:[background:var(--chat-fill-strong)] [&:hover:not(:disabled)]:text-chat-text-hi disabled:opacity-40 disabled:cursor-default'
const INPUT =
  '[font-family:var(--chat-font)] [color:var(--chat-text-hi)] text-[length:0.8125rem] leading-[1.45] placeholder:[color:var(--chat-text-3)]'
const GUTTER =
  'flex-none select-none text-cap-box [font-family:var(--chat-mono)] text-[13px] leading-[1.45] [color:var(--chat-accent)]'
const TRAILING_BTN =
  'flex-none inline-flex items-center justify-center select-none self-center pad-optical-1.75 rounded-[var(--chat-radius-chip)] [border:none] cursor-pointer [font-family:var(--chat-mono)] text-[9.5px] font-bold tracking-[0.12em] uppercase [transition:background-color_120ms_var(--chat-ease),color_120ms_var(--chat-ease)] disabled:cursor-default'
const TRAILING_SEND_ACTIVE = 'bg-chat-accent text-chat-on-accent hover:[background:var(--chat-accent-hi)]'
const TRAILING_SEND_IDLE = '[background:var(--chat-fill-strong)] text-chat-text-2 disabled:opacity-40'
const TRAILING_STOP = '[background:var(--chat-fill-strong)] text-chat-text-hi hover:[background:var(--chat-fill)]'
const CAP = 'block text-cap-box'
const TRAILING_HINT = `${CAP} [font-family:var(--chat-mono)] text-[9px] tracking-normal opacity-65`

const ENGINE_UNREACHABLE_LABEL = 'conciv lost connection to the engine'
const LOCKED_PLACEHOLDER = 'Log in to continue'
const LOCKED_INPUT = 'opacity-50 cursor-not-allowed'
const ATTACHMENT_LABEL = 'Add an attachment'
const SEND_LABEL = 'Send message'
const STOP_LABEL = 'Stop generating'
const STOPPING_LABEL = 'Stopping the run'
const MAX_INLINE_AUTO_ACTIONS = 0
const REMOVE_FAILED = 'Could not remove the attachment.'

function ComposerSendControl(): JSX.Element {
  const composer = useComposer()
  const context = useComposerContext()
  const reachability = useEngineReachability()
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
          class={`${TRAILING_BTN} ${idle() ? TRAILING_SEND_IDLE : TRAILING_SEND_ACTIVE}`}
          disabled={blocked()}
          aria-label={sendLabel()}
          data-agent-confirm={SENDS_AS_YOU}
        >
          <span class={CAP}>Send</span>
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
        <Show when={!composer.isStopping()}>
          <span class={TRAILING_HINT} aria-hidden="true">
            ^C
          </span>
        </Show>
      </ComposerPrimitive.Cancel>
    </Show>
  )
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
  const locked = createMemo(() => reachability.locked() !== null)
  const placeholder = createMemo(() =>
    composerPlaceholder(locked(), composer.isRunning(), chat.queue().length > 0, props.placeholder),
  )
  return (
    <ComposerPrimitive.Root
      onSubmit={() => props.onSubmitted?.(composer.text())}
      attachmentAdapter={props.attachmentAdapter}
      draftStorage={props.draftStorage}
      draftWriter={props.draftWriter}
      draftKey={props.draftKey}
      class="flex flex-col relative shrink-0 [background:var(--chat-rail-bg)] [border-block-start:1px_solid_var(--chat-line)]"
    >
      <div class="flex flex-nowrap gap-2 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden px-2 py-1.5 shrink-0 empty:hidden">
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
      <div class="flex items-center gap-[10px] min-h-9 pe-2 ps-chat-inset">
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
          <ComposerActionsHost maxInlineAuto={MAX_INLINE_AUTO_ACTIONS} onOverflowDismissed={() => inputHandle?.focus()}>
            <ComposerActions.Trigger>
              <Ellipsis class="size-4 block" aria-hidden="true" />
            </ComposerActions.Trigger>
            <ComposerActions.Leading>
              <Show when={props.attachmentAdapter}>
                <TooltipIconButtonSlot tooltip={ATTACHMENT_LABEL}>
                  {(buttonProps) => (
                    <ComposerPrimitive.AddAttachment {...buttonProps()} class={GHOST} disabled={locked()}>
                      <Plus size={16} aria-hidden="true" />
                    </ComposerPrimitive.AddAttachment>
                  )}
                </TooltipIconButtonSlot>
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
