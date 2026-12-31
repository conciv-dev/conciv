import {cn} from './utils/cn.js'
import {Combobox} from './combobox.js'
import {CAP_TEXT} from './cap-text.js'
import {createStore} from 'solid-js/store'
import {POPUP_IN} from './popup-classes.js'
import Check from 'lucide-solid/icons/check'
import {INPUT_FRAME} from './input-frame.js'
import {useFilter} from '@ark-ui/solid/locale'
import {useFieldContext} from '@ark-ui/solid/field'
import type {ChangeDetails} from './agent/use-machine.js'
import {createListCollection} from '@ark-ui/solid/combobox'
import ChevronsUpDown from 'lucide-solid/icons/chevrons-up-down'
import {createMemo, For, type JSX, Show, splitProps} from 'solid-js'

const ROOT = 'min-w-0'
const CONTROL = `${INPUT_FRAME} w-full min-w-48`
const INPUT =
  'flex-1 w-full min-w-0 bg-transparent border-none pad-optical-1.5 text-inherit font-inherit-all focus-visible:outline-none placeholder:color-faint read-only:cursor-default'
const TRIGGER =
  'flex items-center justify-center shrink-0 pad-optical-1.5 bg-transparent border-none color-faint cursor-pointer hover:color-base disabled:cursor-not-allowed'
const CONTENT = `not-data-open:hidden data-open:flex ${POPUP_IN} flex-col gap-0.5 z-dropdown min-w-$reference-width max-h-[min(var(--available-height,100vh),calc(var(--spacing)*56))] overflow-y-auto rounded-lg bg-base color-base border border-base shadow-lg p-1 text-sm optical-inset-2 font-sans focus-visible:outline-none`
const ITEM =
  'flex items-center justify-between gap-[var(--optical-px)] pad-optical-2 rounded-md text-sm color-base cursor-pointer select-none data-highlighted:bg-active data-highlighted:color-base data-disabled:opacity-50 data-disabled:cursor-not-allowed'
const META = 'text-cap-box font-mono text-xs color-faint'
const EMPTY = 'py-2 px-optical-inset text-sm color-faint'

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
      class={cn(ROOT, local.class)}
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
        <Combobox.Content class={CONTENT}>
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
