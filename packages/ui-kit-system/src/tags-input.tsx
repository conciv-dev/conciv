import {For, Show, splitProps, type JSX} from 'solid-js'
import {useFieldContext} from '@ark-ui/solid/field'
import {TagsInput as Ark, type TagsInputValueChangeDetails} from '@ark-ui/solid/tags-input'
import * as tagsInput from '@zag-js/tags-input'
import {defineAgent, useAgent, type ChangeDetails} from './agent/define-agent.js'
import {nativeFocusPart} from './native-focus.js'
import X from 'lucide-solid/icons/x'
import {INPUT_FRAME} from './input-frame.js'
import {TooltipIconButton} from './tooltip-icon-button.js'

const agent = defineAgent({
  name: 'tags-input',
  anatomy: tagsInput.anatomy,
  machine: tagsInput.machine,
  connect: tagsInput.connect,
  actions: ['setValue', 'addValue', 'clearValue'],
  props: tagsInput.props,
  fieldIds: (ids) => ({label: ids.label, hiddenInput: ids.control}),
})

const Input = nativeFocusPart(Ark.Input, 'input')
const ItemInput = nativeFocusPart(Ark.ItemInput, 'input')

const CONTROL = `${INPUT_FRAME} flex-wrap items-center gap-1 py-0.75 px-1.5 data-[readonly]:!opacity-100 data-[readonly]:bg-chat-fill-soft data-[readonly]:text-chat-text-2`
const ITEM_PREVIEW =
  'inline-flex items-center gap-0.5 h-6 ps-2 pe-2 has-[button]:pe-0.5 rounded-chat-chip bg-chat-fill-strong [border:1px_solid_var(--chat-line-2)] font-chat-mono text-[0.6875rem] text-chat-text-hi data-[highlighted]:border-chat-accent data-[highlighted]:bg-chat-accent-20'
const INPUT =
  'flex-1 min-w-24 h-6 bg-transparent [border:none] px-1 text-inherit text-[0.8125rem] focus-visible:outline-none placeholder:text-chat-text-3 read-only:cursor-default'

type TagsInputProps = {
  value: string[]
  onValueChange?: (value: string[], change: ChangeDetails) => void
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
    'placeholder',
    'max',
    'disabled',
    'readOnly',
    'invalid',
    'class',
    'aria-label',
  ])
  const field = useFieldContext()
  const disabled = () => local.disabled ?? field?.().disabled
  const readOnly = () => local.readOnly ?? field?.().readOnly
  const tagsAgent = useAgent({
    agent,
    props: {
      onValueChange: (details: TagsInputValueChangeDetails, change: ChangeDetails) =>
        local.onValueChange?.(details.value, change),
      get value() {
        return local.value
      },
      delimiter: ',',
      addOnPaste: true,
      blurBehavior: 'add',
      get max() {
        return local.max
      },
      get disabled() {
        return disabled()
      },
      get readOnly() {
        return readOnly()
      },
      get invalid() {
        return local.invalid ?? field?.().invalid
      },
      translations: {deleteTagTriggerLabel: (value) => `Remove ${value}`},
    },
  })
  return (
    <Ark.RootProvider value={tagsAgent.api} class={`min-w-0 ${local.class ?? ''}`}>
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
        <Input
          class={INPUT}
          placeholder={local.placeholder}
          aria-label={local['aria-label']}
          aria-labelledby={local['aria-label'] ? undefined : field?.().ids.label}
        />
      </Ark.Control>
      <Ark.HiddenInput />
    </Ark.RootProvider>
  )
}
