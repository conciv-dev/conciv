import {type JSX} from 'solid-js'
import {widgetErrors} from '@conciv/errors'
import {toRawHotkey} from '../lib/hotkey.js'
import {createHotkeys} from '@tanstack/solid-hotkeys'
import {useLog} from '@conciv/frontend-plugin-api/host'
import {usePreferences} from '../app/preferences-provider.js'
import {SENDS_AS_YOU, useOwnComposer} from '../agent/ui-agent.js'
import {makeEventListener} from '@solid-primitives/event-listener'
import {RichTextField, type RichTextFieldTriggerSource} from '@conciv/ui-kit-tap'
import {useComposer, useComposerContext, useComposerHandlers} from '@conciv/ui-kit-chat'

export type SelectionOffsets = {start: number; end: number}

export type ComposerInputHandle = {
  focus: () => void
  focused: () => boolean
  insert: (text: string) => void
  append: (text: string) => void
  select: (offsets: SelectionOffsets) => void
}

export type ComposerTriggerSources = {
  slash: RichTextFieldTriggerSource
  mention: RichTextFieldTriggerSource
}

type ComposerInputAdapterProps = {
  placeholder: string
  inputLabel: string
  editableClass?: string
  disabled?: boolean
  addAttachmentOnPaste?: boolean
  triggers?: ComposerTriggerSources
  onReady?: (handle: ComposerInputHandle) => void
  onSelectionChange?: (offsets: SelectionOffsets) => void
  menuBoundary?: () => Element | undefined
  onSubmitted?: (draft: string) => void
}

function selectedText(): string {
  return document.getSelection()?.toString() ?? ''
}

function useStopTurnHotkey(): void {
  const composer = useComposer()
  const context = useComposerContext()
  const handlers = useComposerHandlers()
  const preferences = usePreferences()
  const stopTurn = (event: KeyboardEvent) => {
    if (!composer.canCancel()) return
    if (selectedText() !== '') return
    event.preventDefault()
    if (handlers.onCancel) {
      handlers.onCancel()
      return
    }
    composer.cancel()
  }
  createHotkeys(() =>
    preferences.shortcut('stopTurn').map((binding) => ({
      hotkey: toRawHotkey(binding),
      callback: stopTurn,
      options: {
        target: context.element() ?? null,
        ignoreInputs: false,
        preventDefault: false,
        stopPropagation: false,
      },
    })),
  )
}

function canSubmit(composer: ReturnType<typeof useComposer>, context: ReturnType<typeof useComposerContext>): boolean {
  if (context.sendingAttachments() || composer.isStopping()) return false
  return composer.canSend() || context.staged() > 0
}

export function ComposerInputAdapter(props: ComposerInputAdapterProps): JSX.Element {
  const log = useLog()
  const composer = useComposer()
  const context = useComposerContext()
  const handlers = useComposerHandlers()
  const ownComposer = useOwnComposer()
  useStopTurnHotkey()
  let wrapper: HTMLDivElement | undefined
  const submit = () => {
    if (!canSubmit(composer, context)) return Promise.reject(widgetErrors.SEND_SKIPPED())
    props.onSubmitted?.(composer.text())
    return context.submit()
  }
  const cancelOnEscape = (event: KeyboardEvent) => {
    if (event.key !== 'Escape' || !(composer.canCancel() || composer.isStopping())) return
    event.preventDefault()
    event.stopPropagation()
    if (composer.isStopping()) return
    if (handlers.onCancel) {
      handlers.onCancel()
      return
    }
    composer.cancel()
  }
  const consumeFilePaste = (event: ClipboardEvent): boolean => {
    if (!props.addAttachmentOnPaste) return false
    const files = Array.from(event.clipboardData?.files ?? [])
    if (files.length === 0) return false
    void Promise.allSettled(files.map((file) => context.addAttachment(file)))
    return true
  }
  const removeLastAttachment = (): boolean => {
    const last = context.attachments().at(-1)
    if (!last) return false
    context.removeAttachment(last.id).catch((error: unknown) => {
      log.error({message: 'could not remove the attachment', action: 'composer', error})
    })
    return true
  }
  const bind = (element: HTMLDivElement) => {
    wrapper = element
    ownComposer({element})
    makeEventListener(element, 'keydown', cancelOnEscape)
  }
  return (
    <div class="contents" ref={bind} data-agent-confirm={SENDS_AS_YOU} data-agent-confirm-on="submit">
      <RichTextField
        class="grow basis-1/3 min-w-0"
        value={composer.text()}
        onValueChange={composer.setText}
        onSubmit={submit}
        onSelectionChange={props.onSelectionChange}
        placeholder={props.placeholder}
        label={props.inputLabel}
        disabled={props.disabled}
        editableClass={props.editableClass}
        onPaste={consumeFilePaste}
        onBackspaceAtStart={removeLastAttachment}
        slashTrigger={props.triggers?.slash}
        mentionTrigger={props.triggers?.mention}
        menuBoundary={props.menuBoundary}
        onReady={(handle) => {
          props.onReady?.({
            focus: () => handle.focus(),
            focused: () => wrapper?.matches(':focus-within') === true,
            insert: (text) => handle.insertText(text),
            append: (text) => handle.appendText(composer.text() === '' ? text : `\n${text}`),
            select: (offsets) => handle.select(offsets),
          })
        }}
      />
    </div>
  )
}
