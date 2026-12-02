import {createMemo, For, Show, splitProps, type JSX} from 'solid-js'
import {useFieldContext} from '@ark-ui/solid/field'
import {TagsInput as Ark, useTagsInput, type UseTagsInputReturn} from '@ark-ui/solid/tags-input'
import {Combobox as ArkCombobox, createListCollection, useCombobox} from '@ark-ui/solid/combobox'
import {nativeFocusPart} from './native-focus.js'
import X from 'lucide-solid/icons/x'
import {INPUT_FRAME} from './input-frame.js'
import {TooltipIconButton} from './tooltip-icon-button.js'
import {Combobox} from './combobox.js'
import {Loader} from './loader.js'

const Input = nativeFocusPart(Ark.Input, 'input')
const ItemInput = nativeFocusPart(Ark.ItemInput, 'input')

const CONTROL = `${INPUT_FRAME} flex-wrap items-center gap-1 py-0.75 px-1.5 data-[readonly]:!opacity-100 data-[readonly]:bg-chat-fill-soft data-[readonly]:text-chat-text-2`
const ITEM_PREVIEW =
  'inline-flex items-center gap-0.5 h-6 ps-2 pe-2 has-[button]:pe-0.5 rounded-chat-chip bg-chat-fill-strong [border:1px_solid_var(--chat-line-2)] font-chat-mono text-[0.6875rem] text-chat-text-hi data-[highlighted]:border-chat-accent data-[highlighted]:bg-chat-accent-20'
const INPUT =
  'flex-1 min-w-24 h-6 bg-transparent [border:none] px-1 text-inherit text-[0.8125rem] focus-visible:outline-none placeholder:text-chat-text-3 read-only:cursor-default'
const CONTENT =
  'hidden data-[state=open]:flex data-[state=open]:anim-combo flex-col gap-0.5 z-[2147483647] min-w-48 max-h-60 overflow-y-auto rounded-chat-surface-md bg-chat-panel text-chat-text [border:1px_solid_var(--chat-line)] shadow-chat-lg p-1 font-chat focus-visible:outline-none'
const SUGGESTION =
  'flex items-center justify-between gap-4 min-h-7 py-1 px-2.5 rounded-chat-surface-sm font-chat-mono text-[0.75rem] text-chat-text cursor-pointer select-none data-[highlighted]:bg-chat-fill-strong data-[highlighted]:text-chat-text-hi'
const META = 'font-chat-mono text-[0.6875rem] text-chat-text-3'
const SUGGESTIONS_NOTE = 'py-1 px-2.5 text-[0.6875rem] text-chat-text-3'
const HIDE_WHEN_EMPTY = 'data-[empty]:!hidden'
const SUGGESTIONS_EMPTY = 'flex items-center gap-2 py-2 px-2.5 text-[0.75rem] text-chat-text-3'
const LOADING_LABEL = 'Loading suggestions'

type TagsInputSuggestion = {value: string; label: string; meta?: string}

type TagsInputProps = {
  value: string[]
  onValueChange?: (value: string[]) => void
  inputValue?: string
  onInputValueChange?: (inputValue: string) => void
  delimiter?: string | RegExp | null
  suggestions?: TagsInputSuggestion[]
  suggestionsNote?: string
  suggestionsEmpty?: string
  suggestionsLoading?: boolean
  onSuggestionSelect?: (value: string) => void
  placeholder?: string
  max?: number
  disabled?: boolean
  readOnly?: boolean
  invalid?: boolean
  class?: string
  'aria-label'?: string
}

export function TagsInput(props: TagsInputProps): JSX.Element {
  const [local] = splitProps(props, [
    'value',
    'onValueChange',
    'inputValue',
    'onInputValueChange',
    'delimiter',
    'suggestions',
    'suggestionsNote',
    'suggestionsEmpty',
    'suggestionsLoading',
    'onSuggestionSelect',
    'placeholder',
    'max',
    'disabled',
    'readOnly',
    'invalid',
    'class',
    'aria-label',
  ])
  let suggestionsContent: HTMLElement | undefined
  const field = useFieldContext()
  const disabled = () => local.disabled ?? field?.().disabled
  const readOnly = () => local.readOnly ?? field?.().readOnly
  const tagsInput = useTagsInput(() => ({
    value: local.value,
    onValueChange: (details) => local.onValueChange?.(details.value),
    inputValue: local.inputValue,
    onInputValueChange: (details) => local.onInputValueChange?.(details.inputValue),
    delimiter: local.delimiter === null ? '' : (local.delimiter ?? ','),
    addOnPaste: true,
    blurBehavior: 'add',
    max: local.max,
    disabled: disabled(),
    readOnly: readOnly(),
    invalid: local.invalid ?? field?.().invalid,
    translations: {deleteTagTriggerLabel: (value) => `Remove ${value}`},
    onInteractOutside: (event) => {
      if (suggestionsContent === undefined) return
      if (event.detail.originalEvent.composedPath().includes(suggestionsContent)) event.preventDefault()
    },
  }))
  const inputProps = {
    class: INPUT,
    get placeholder() {
      return local.placeholder
    },
    get 'aria-label'() {
      return local['aria-label']
    },
    get 'aria-labelledby'() {
      return local['aria-label'] ? undefined : field?.().ids.label
    },
  }
  const control = (input: () => JSX.Element) => (
    <Ark.RootProvider value={tagsInput} class={`min-w-0 ${local.class ?? ''}`}>
      <Ark.Control class={CONTROL}>
        <For each={local.value}>
          {(tag, index) => (
            <Ark.Item index={index()} value={tag}>
              <Ark.ItemPreview class={ITEM_PREVIEW}>
                <Ark.ItemText>{tag}</Ark.ItemText>
                <Show when={!readOnly() && !disabled()}>
                  <Ark.ItemDeleteTrigger
                    asChild={(triggerProps) => (
                      <TooltipIconButton
                        {...triggerProps()}
                        tooltip={`Remove ${tag}`}
                        class="rounded-[0.1875rem] size-4.5"
                      >
                        <X class="size-3" aria-hidden="true" />
                      </TooltipIconButton>
                    )}
                  />
                </Show>
              </Ark.ItemPreview>
              <ItemInput class={INPUT} />
            </Ark.Item>
          )}
        </For>
        {input()}
      </Ark.Control>
      <Ark.HiddenInput />
    </Ark.RootProvider>
  )
  return (
    <Show
      when={local.suggestions}
      fallback={control(() => (
        <Input {...inputProps} />
      ))}
    >
      {(suggestions) => (
        <Suggestions
          tagsInput={tagsInput}
          suggestions={suggestions()}
          note={local.suggestionsNote}
          empty={local.suggestionsEmpty}
          loading={local.suggestionsLoading === true}
          onSuggestionSelect={local.onSuggestionSelect}
          disabled={disabled()}
          readOnly={readOnly()}
          contentRef={(element) => {
            suggestionsContent = element
          }}
        >
          {control(() => (
            <ArkCombobox.Input asChild={(comboboxProps) => <Input {...comboboxProps()} {...inputProps} />} />
          ))}
        </Suggestions>
      )}
    </Show>
  )
}

type SuggestionsProps = {
  tagsInput: UseTagsInputReturn
  suggestions: TagsInputSuggestion[]
  note: string | undefined
  empty: string | undefined
  loading: boolean
  onSuggestionSelect: ((value: string) => void) | undefined
  disabled: boolean | undefined
  readOnly: boolean | undefined
  contentRef: (element: HTMLElement) => void
  children: JSX.Element
}

function Suggestions(props: SuggestionsProps): JSX.Element {
  const collection = createMemo(() => createListCollection<TagsInputSuggestion>({items: props.suggestions}))
  const inputId = () => props.tagsInput().getInputProps().id
  const combobox = useCombobox(() => ({
    ids: {input: inputId(), control: inputId()},
    collection: collection(),
    value: [],
    inputValue: props.tagsInput().inputValue,
    allowCustomValue: true,
    selectionBehavior: 'preserve',
    inputBehavior: 'autohighlight',
    disabled: props.disabled,
    readOnly: props.readOnly,
    positioning: {strategy: 'fixed', placement: 'bottom-start', gutter: 4},
    onValueChange: (details) => {
      const [picked] = details.value
      if (picked === undefined) return
      if (props.onSuggestionSelect) {
        props.onSuggestionSelect(picked)
        return
      }
      props.tagsInput().addValue(picked)
    },
  }))
  return (
    <Combobox.RootProvider value={combobox}>
      {props.children}
      <Combobox.Positioner>
        <Combobox.Content
          ref={props.contentRef}
          class={`${CONTENT}  ${props.loading || props.empty !== undefined ? '' : HIDE_WHEN_EMPTY}`}
        >
          <Combobox.Empty class={SUGGESTIONS_EMPTY}>
            <Show when={props.loading} fallback={props.empty}>
              <Loader.Root size="sm" bare translations={{value: () => LOADING_LABEL}}>
                <Loader.Indicator class="size-4" />
              </Loader.Root>
            </Show>
          </Combobox.Empty>
          <For each={collection().items}>
            {(item) => (
              <Combobox.Item item={item} class={SUGGESTION}>
                <Combobox.ItemText>{item.label}</Combobox.ItemText>
                <Show when={item.meta}>{(meta) => <span class={META}>{meta()}</span>}</Show>
              </Combobox.Item>
            )}
          </For>
          <Show when={props.note}>
            {(note) => (
              <div aria-hidden="true" class={SUGGESTIONS_NOTE}>
                {note()}
              </div>
            )}
          </Show>
        </Combobox.Content>
      </Combobox.Positioner>
    </Combobox.RootProvider>
  )
}
