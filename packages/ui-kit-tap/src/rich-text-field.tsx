import {Show, createEffect, getOwner, onCleanup, onMount, runWithOwner, untrack, type JSX} from 'solid-js'
import {onElementConnect} from '@solid-primitives/lifecycle'
import {Editor, type CommandProps} from '@tiptap/core'
import {focusEditor} from './focus-editor.js'
import type {EditorView} from '@tiptap/pm/view'
import {UndoRedo} from '@tiptap/extensions'
import {EditorState, Selection, TextSelection} from '@tiptap/pm/state'
import {Slice, type Schema} from '@tiptap/pm/model'
import {cn, ScrollArea} from '@conciv/ui-kit-system'
import {useEditorAgent} from './machines/editor/editor.agent.js'
import {createEditorInput} from './editor-input.js'
import {chipExtension, documentExtensions} from './field-schema.js'
import {buildDocument, offsetToPosition, paragraphFragment, positionToOffset, projectDocument} from './lowering.js'
import {TriggerMenu, createTriggerMenu, triggerPopupAttributes} from './trigger-menu.js'
import {
  ChipForwardDelete,
  dismissTrigger,
  triggerMenuKeyDown,
  triggerSuggestion,
  type RichTextFieldTriggerCategory,
  type RichTextFieldTriggerItem,
  type RichTextFieldTriggerSource,
} from './trigger-suggestions.js'

export type {RichTextFieldTriggerCategory, RichTextFieldTriggerItem, RichTextFieldTriggerSource}

export type RichTextFieldSelection = {start: number; end: number}

export type RichTextFieldHandle = {
  focus: (options?: {end?: boolean}) => void
  clear: () => void
  insertText: (text: string) => void
  appendText: (text: string) => void
  select: (selection: RichTextFieldSelection) => void
}

const VIEWPORT = 'w-full overflow-y-auto scrollbar-hidden'
const EDITABLE = 'text-cap-box font-sans leading-chat whitespace-pre-wrap break-words outline-none'
const CHIP = 'color-base bg-primary-soft rounded-md px-0.5 whitespace-nowrap'
const PLACEHOLDER =
  'text-cap-box font-sans pointer-events-none absolute top-0 inset-x-0 leading-chat text-sm color-faint select-none whitespace-nowrap overflow-hidden text-ellipsis'

function plainTextSlice(schema: Schema, text: string): Slice {
  return new Slice(paragraphFragment(schema, text), 1, 1)
}

const rowHeight = (rows: number): string => `calc(${rows} * 1.1875rem)`

function historyKey(event: KeyboardEvent): 'undo' | 'redo' | null {
  const key = event.key.toLowerCase()
  if (key === 'y') return 'redo'
  if (key === 'z') return event.shiftKey ? 'redo' : 'undo'
  return null
}

function chordHistoryCommand(event: KeyboardEvent): 'undo' | 'redo' | null {
  const chord = event.metaKey || event.ctrlKey
  if (!chord) return null
  return historyKey(event)
}

function applyHistory(editor: Editor, command: 'undo' | 'redo'): true {
  if (command === 'undo') editor.commands.undo()
  if (command === 'redo') editor.commands.redo()
  return true
}

function insideComposition(view: EditorView, event: KeyboardEvent): boolean {
  return event.isComposing || view.composing || event.keyCode === 229
}

function clipboardText(clipboard: DataTransfer | null): string {
  if (!clipboard) return ''
  if (clipboard.files.length > 0) return ''
  return clipboard.getData('text/plain')
}

function replaceSelectionCommand(text: string) {
  return ({tr, state}: CommandProps) => {
    tr.replaceSelection(plainTextSlice(state.schema, text)).scrollIntoView()
    return true
  }
}

function appendCommand(text: string) {
  return ({tr, state}: CommandProps) => {
    const end = Selection.atEnd(state.doc).from
    tr.replace(end, end, plainTextSlice(state.schema, text))
    return true
  }
}

function commonPrefixLength(current: string, next: string): number {
  const limit = Math.min(current.length, next.length)
  let length = 0
  while (length < limit && current[length] === next[length]) length += 1
  return length
}

function commonSuffixLength(current: string, next: string, prefix: number): number {
  const limit = Math.min(current.length, next.length) - prefix
  let length = 0
  while (length < limit && current[current.length - 1 - length] === next[next.length - 1 - length]) length += 1
  return length
}

function externalValueCommand(next: string) {
  return ({tr, state}: CommandProps) => {
    const current = projectDocument(state.doc)
    const prefix = commonPrefixLength(current, next)
    const suffix = commonSuffixLength(current, next, prefix)
    const from = offsetToPosition(state.doc, prefix)
    const to = offsetToPosition(state.doc, current.length - suffix)
    tr.replace(from, to, plainTextSlice(state.schema, next.slice(prefix, next.length - suffix)))
    if (current === '') tr.setSelection(Selection.atEnd(tr.doc))
    return true
  }
}

function applyExternalValue(editor: Editor, value: string): void {
  editor.chain().command(externalValueCommand(value)).run()
  const {doc, selection, plugins} = editor.state
  editor.view.updateState(EditorState.create({doc, selection, plugins}))
}

function openingSelectionCommand(selection: RichTextFieldSelection | undefined) {
  return ({tr, state}: CommandProps) => {
    if (!selection) {
      tr.setSelection(Selection.atEnd(tr.doc))
      return true
    }
    const from = offsetToPosition(state.doc, selection.start)
    const to = offsetToPosition(state.doc, selection.end)
    tr.setSelection(TextSelection.create(tr.doc, from, to))
    return true
  }
}

function caretAtStart(state: EditorState): boolean {
  const {selection, doc} = state
  return selection.empty && selection.from === Selection.atStart(doc).from
}

function backspaceAtStartAction(view: EditorView, event: KeyboardEvent, handler: (() => boolean) | undefined): boolean {
  if (!handler || event.key !== 'Backspace') return false
  if (!caretAtStart(view.state)) return false
  if (!handler()) return false
  event.preventDefault()
  return true
}

function enterAction(editor: Editor, event: KeyboardEvent, submit: () => void): boolean {
  if (event.key !== 'Enter') return false
  if (event.shiftKey) return editor.commands.splitBlock()
  submit()
  return true
}

function editableAttributes(options: {
  label: string
  disabled: boolean | undefined
  editableClass: string | undefined
  minRows: number | undefined
  popup: Record<string, string>
}): Record<string, string> {
  return {
    role: 'textbox',
    'aria-multiline': 'true',
    'aria-label': options.label,
    ...(options.disabled ? {'aria-disabled': 'true'} : {}),
    ...options.popup,
    class: `${EDITABLE} ${options.editableClass ?? ''}`,
    style: `min-height: ${rowHeight(options.minRows ?? 1)}`,
  }
}

export function RichTextField(props: {
  value: string
  onValueChange: (value: string) => void
  onSubmit?: () => unknown
  onSelectionChange?: (selection: RichTextFieldSelection) => void
  initialSelection?: RichTextFieldSelection
  placeholder?: string
  label: string
  disabled?: boolean
  minRows?: number
  maxRows?: number
  class?: string
  viewportClass?: string
  editableClass?: string
  onPaste?: (event: ClipboardEvent) => boolean
  onBackspaceAtStart?: () => boolean
  onReady?: (handle: RichTextFieldHandle) => void
  slashTrigger?: RichTextFieldTriggerSource
  mentionTrigger?: RichTextFieldTriggerSource
  menuBoundary?: () => Element | undefined
}): JSX.Element {
  let host: HTMLDivElement | undefined
  let editorView: EditorView | undefined
  let editorInstance: Editor | undefined
  const menu = createTriggerMenu()
  const input = createEditorInput()
  const editorMachine = useEditorAgent({
    props: {
      get defaultValue() {
        return props.value
      },
      getEditor: () => editorInstance,
      onSubmit: () => props.onSubmit?.(),
    },
  })
  const submitDraft = () => {
    void Promise.resolve(props.onSubmit?.()).catch(() => undefined)
  }
  const editableAttributeSet = () => ({
    ...editorMachine.rootProps(),
    ...editableAttributes({
      label: props.label,
      disabled: props.disabled,
      editableClass: props.editableClass,
      minRows: props.minRows,
      popup: triggerPopupAttributes(menu),
    }),
  })
  const suggestions = [
    triggerSuggestion({char: '/', source: () => props.slashTrigger, access: menu.access}),
    triggerSuggestion({char: '@', source: () => props.mentionTrigger, access: menu.access}),
  ]
  const dismissMenu = (char: string): void => {
    if (editorView) dismissTrigger(editorView, suggestions, char)
  }

  const startEditor = (element: HTMLDivElement): void => {
    const editor: Editor = new Editor({
      element,
      content: buildDocument(props.value),
      editorProps: {
        handleDOMEvents: input.handleDOMEvents,
        handleKeyDown: (editorState, event) => {
          input.hold(event)
          try {
            const history = chordHistoryCommand(event)
            if (history) return applyHistory(editor, history)
            if (insideComposition(editorState, event)) return false
            if (triggerMenuKeyDown(menu.access, event, {dismiss: dismissMenu, tabCommits: false})) return true
            if (backspaceAtStartAction(editorState, event, props.onBackspaceAtStart)) return true
            return enterAction(editor, event, submitDraft)
          } finally {
            input.forget()
          }
        },
        handlePaste: (_view, event) => {
          input.hold(event)
          try {
            if (props.onPaste?.(event) === true) return true
            const pasted = clipboardText(event.clipboardData)
            if (pasted) editor.chain().command(replaceSelectionCommand(pasted)).run()
            return true
          } finally {
            input.forget()
          }
        },
      },
      onUpdate: ({editor: instance}) => {
        const text = projectDocument(instance.state.doc)
        props.onValueChange(text)
        editorMachine.api().typed(text, input.take())
      },
      onSelectionUpdate: ({editor: instance}) => {
        const handler = props.onSelectionChange
        if (!handler) return
        const {doc, selection} = instance.state
        handler({start: positionToOffset(doc, selection.from), end: positionToOffset(doc, selection.to)})
      },
      extensions: [
        ...documentExtensions,
        UndoRedo,
        ChipForwardDelete,
        chipExtension.configure({
          HTMLAttributes: {'data-chip': '', class: CHIP},
          deleteTriggerWithBackspace: true,
          renderHTML: ({options, node}) => ['span', options.HTMLAttributes, String(node.attrs.label ?? node.attrs.id)],
          suggestions,
        }),
      ],
    })
    editorView = editor.view
    editorInstance = editor
    editor.chain().command(openingSelectionCommand(props.initialSelection)).run()
    onCleanup(() => editor.destroy())

    createEffect(() => {
      const value = props.value
      if (value === projectDocument(editor.state.doc)) return
      input.forget()
      applyExternalValue(editor, value)
    })

    createEffect(() => {
      editor.setEditable(!props.disabled, false)
      editor.view.setProps({attributes: editableAttributeSet()})
    })

    props.onReady?.({
      focus: (focusOptions) => focusEditor(editor, focusOptions?.end ? 'end' : editor.state.selection.from),
      clear: () => {
        if (editor.isDestroyed) return
        input.forget()
        editor.commands.clearContent(true)
      },
      insertText: (text) => {
        if (editor.isDestroyed) return
        input.forget()
        editor.chain().command(replaceSelectionCommand(text)).run()
        focusEditor(editor)
      },
      appendText: (text) => {
        if (editor.isDestroyed) return
        input.forget()
        editor.chain().command(appendCommand(text)).run()
      },
      select: (selection) => {
        if (editor.isDestroyed) return
        editor.chain().command(openingSelectionCommand(selection)).run()
      },
    })
  }

  onMount(() => {
    const element = host
    const owner = getOwner()
    if (!element || !owner) return
    onElementConnect(element, () => runWithOwner(owner, () => untrack(() => startEditor(element))))
  })

  const viewportClass = () => `${VIEWPORT}  ${props.viewportClass ?? ''}`
  const capHeight = () => ({'max-height': rowHeight(props.maxRows ?? 5)})
  const placeholderText = () => props.value === '' && props.placeholder

  return (
    <div
      class={cn('w-full relative', props.class)}
      data-disabled={props.disabled ? '' : undefined}
      aria-disabled={props.disabled ? 'true' : undefined}
    >
      <ScrollArea.Root>
        <ScrollArea.Viewport class={viewportClass()} style={capHeight()}>
          <ScrollArea.Content>
            <div ref={(element) => (host = element)} class="w-full" />
          </ScrollArea.Content>
        </ScrollArea.Viewport>
        <ScrollArea.Scrollbar>
          <ScrollArea.Thumb />
        </ScrollArea.Scrollbar>
      </ScrollArea.Root>
      <Show when={placeholderText()}>{(text) => <span class={PLACEHOLDER}>{text()}</span>}</Show>
      <TriggerMenu
        menu={menu}
        onDismiss={dismissMenu}
        onRefocus={() => editorInstance && focusEditor(editorInstance)}
        boundary={props.menuBoundary}
      />
    </div>
  )
}
