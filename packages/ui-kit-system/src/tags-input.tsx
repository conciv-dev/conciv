import {createMemo, For, Show, splitProps, type JSX} from 'solid-js'
import {useFieldContext} from '@ark-ui/solid/field'
import {TagsInput as Ark, type TagsInputValueChangeDetails} from '@ark-ui/solid/tags-input'
import * as tagsInput from '@zag-js/tags-input'
import {useMachine, type ChangeDetails} from './agent/use-machine.js'
import {nativeFocusPart} from './native-focus.js'
import X from 'lucide-solid/icons/x'
import {INPUT_FRAME} from './input-frame.js'
import {TooltipIconButton} from './tooltip-icon-button.js'

const Input = nativeFocusPart(Ark.Input, 'input')
const ItemInput = nativeFocusPart(Ark.ItemInput, 'input')

const CONTROL = `${INPUT_FRAME} flex-wrap items-center gap-1 py-0.75 px-1.5 data-readonly:bg-hover data-readonly:color-muted`
const ITEM_PREVIEW =
  'inline-flex items-center leading-5 pad-optical-0.25 rounded-xs bg-active border border-strong font-mono text-xs color-base data-highlighted:border-primary-edge data-highlighted:bg-primary-soft'
const INPUT =
  'flex-1 min-w-24 py-0.5 bg-transparent border-none px-1 text-inherit text-md focus-visible:outline-none placeholder:color-faint read-only:cursor-default'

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
  const service = useMachine({
    machine: tagsInput,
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
    agent: {actions: ['setValue', 'addValue', 'clearValue']},
  })
  const api = createMemo(() => tagsInput.connect(service, service.normalize))
  return (
    <Ark.RootProvider
      value={api}
      class={`min-w-0 ${local.class ?? ''}`}
      aria-disabled={disabled() ? 'true' : undefined}
    >
      <Ark.Control class={CONTROL}>
        <For each={local.value}>
          {(tag, index) => (
            <Ark.Item index={index()} value={tag}>
              <Ark.ItemPreview class={ITEM_PREVIEW}>
                <Ark.ItemText class="text-cap-box">{tag}</Ark.ItemText>
                <Show when={!readOnly() && !disabled()}>
                  <Ark.ItemDeleteTrigger
                    asChild={(triggerProps) => (
                      <TooltipIconButton
                        {...triggerProps()}
                        tooltip={`Remove ${tag}`}
                        size="none"
                        class="icon-line focus-ring rounded-lg justify-center"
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
