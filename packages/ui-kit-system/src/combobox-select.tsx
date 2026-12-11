import {createMemo, For, Show, splitProps, type JSX} from 'solid-js'
import {createStore} from 'solid-js/store'
import {createListCollection} from '@ark-ui/solid/combobox'
import {useFieldContext} from '@ark-ui/solid/field'
import {useFilter} from '@ark-ui/solid/locale'
import Check from 'lucide-solid/icons/check'
import ChevronsUpDown from 'lucide-solid/icons/chevrons-up-down'
import type {ChangeDetails} from './agent/use-machine.js'
import {CAP_TEXT} from './cap-text.js'
import {Combobox} from './combobox.js'
import {INPUT_FRAME} from './input-classes.js'
import {OPTION_ITEM, OPTION_LIST} from './popup-classes.js'

const ROOT = 'min-w-0'
const CONTROL = `${INPUT_FRAME} w-full min-w-48`
const INPUT =
  'flex-1 w-full min-w-0 bg-transparent border-none pad-optical-1.5 text-inherit font-inherit-all focus-visible:outline-none placeholder:color-faint read-only:cursor-default'
const TRIGGER =
  'flex items-center justify-center shrink-0 pad-optical-1.5 svg:icon-line bg-transparent border-none color-faint cursor-pointer hover:color-base disabled:cursor-not-allowed'
const ITEM = `${OPTION_ITEM} color-base`
const META = 'text-cap-box font-mono text-xs color-faint'
const EMPTY = 'py-2 px-optical-inset text-xs color-faint'

type ComboboxOption = {value: string; label: string; meta?: string}

type ComboboxSelectProps = {
  options: ComboboxOption[]
  value: string | undefined
  onValueChange?: (value: string, change: ChangeDetails) => void
  placeholder?: string
  emptyText?: string
  disabled?: boolean
  readOnly?: boolean
  invalid?: boolean
  class?: string
}

export function ComboboxSelect(props: ComboboxSelectProps): JSX.Element {
  const [local] = splitProps(props, [
    'options',
    'value',
    'onValueChange',
    'placeholder',
    'emptyText',
    'disabled',
    'readOnly',
    'invalid',
    'class',
  ])
  const field = useFieldContext()
  const filters = useFilter({sensitivity: 'base'})
  const [search, setSearch] = createStore({term: ''})
  const collection = createMemo(() =>
    createListCollection<ComboboxOption>({
      items: local.options.filter((option) => filters().contains(option.label, search.term)),
    }),
  )
  return (
    <Combobox.Root
      class={`${ROOT}  ${local.class ?? ''}`}
      collection={collection()}
      value={local.value === undefined ? [] : [local.value]}
      onValueChange={(details, change) => {
        const [next] = details.value
        if (next !== undefined) local.onValueChange?.(next, change)
      }}
      onInputValueChange={(details) => setSearch('term', details.inputValue)}
      onOpenChange={(details) => {
        if (details.open) setSearch('term', '')
      }}
      openOnClick
      inputBehavior="autohighlight"
      disabled={local.disabled ?? field?.().disabled}
      readOnly={local.readOnly ?? field?.().readOnly}
      invalid={local.invalid ?? field?.().invalid}
      positioning={{strategy: 'fixed', placement: 'bottom-start', gutter: 4}}
    >
      <Combobox.Control class={CONTROL}>
        <Combobox.Input class={INPUT} placeholder={local.placeholder} />
        <Combobox.Trigger class={TRIGGER}>
          <ChevronsUpDown aria-hidden="true" />
        </Combobox.Trigger>
      </Combobox.Control>
      <Combobox.Positioner>
        <Combobox.Content class={OPTION_LIST}>
          <Combobox.Empty class={EMPTY}>{local.emptyText ?? 'No matches'}</Combobox.Empty>
          <For each={collection().items}>
            {(item) => (
              <Combobox.Item item={item} class={ITEM}>
                <Combobox.ItemText class={CAP_TEXT}>{item.label}</Combobox.ItemText>
                <span class="inline-flex gap-2 items-center">
                  <Show when={item.meta}>{(meta) => <span class={META}>{meta()}</span>}</Show>
                  <Combobox.ItemIndicator>
                    <Check class="color-primary" aria-hidden="true" />
                  </Combobox.ItemIndicator>
                </span>
              </Combobox.Item>
            )}
          </For>
        </Combobox.Content>
      </Combobox.Positioner>
    </Combobox.Root>
  )
}
