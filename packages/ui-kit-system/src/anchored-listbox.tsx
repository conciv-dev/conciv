import {cn} from './utils/cn.js'
import {Popover} from './popover.js'
import * as zagListbox from '@zag-js/listbox'
import {useMachine} from './agent/use-machine.js'
import {describeAnatomy} from './agent/anatomy.js'
import {createEffect, createMemo, createUniqueId, type JSX, on, onCleanup, onMount, Show} from 'solid-js'
import {
  type CollectionItem,
  Listbox,
  type ListboxSelectionDetails,
  type ListCollection,
  useListboxContext,
} from '@ark-ui/solid/listbox'
import {
  LIST_PANEL_GROUP_LABEL,
  LIST_PANEL_ITEM,
  LIST_PANEL_ITEM_DESCRIPTION,
  LIST_PANEL_ITEM_LABEL,
  LIST_PANEL_MESSAGE,
} from './list-panel.js'

const zagListboxMachine = {...zagListbox, described: describeAnatomy(zagListbox.anatomy.build())}

declare module 'solid-js' {
  namespace JSX {
    interface ExplicitAttributes {
      tabindex: null
    }
  }
}

export type AnchoredListboxRect = {x: number; y: number; width: number; height: number}

export type AnchoredListboxHandle = {
  listboxId: string
  activeOptionId: () => string | undefined
  commitHighlighted: () => boolean
  handleKeyDown: (event: KeyboardEvent) => boolean
}

const CONTENT =
  'flex flex-col max-h-[min(var(--available-height,100vh),var(--container-3xs))] max-w-xs overflow-y-auto overscroll-contain outline-none'
const LISTBOX = 'flex flex-col min-h-0'
const ITEM = cn(
  LIST_PANEL_ITEM,
  'flex-col items-stretch justify-center gap-0.5 min-h-11 data-active:bg-active data-active:color-base',
)
const HIDDEN_INPUT = 'sr-only'

function Root(props: {
  anchor: AnchoredListboxRect
  collection: ListCollection<CollectionItem>
  children: JSX.Element
  onSelect: (value: string) => void
  onDismiss: () => void
  onReady?: (handle: AnchoredListboxHandle | null) => void
  boundary?: () => Element | undefined
}): JSX.Element {
  let inputElement: HTMLInputElement | undefined
  const listboxId = createUniqueId()
  const labelId = `${listboxId}-label`
  const service = useMachine({
    machine: zagListboxMachine,
    props: {
      get collection() {
        return props.collection
      },
      value: [],
      loopFocus: true,
      ids: {content: listboxId, label: labelId, item: (value: string | number) => `${listboxId}-option-${value}`},
      onSelect: (details: ListboxSelectionDetails) => props.onSelect(details.value),
    },
    agent: {actions: ['selectValue']},
  })
  const listbox = createMemo(() => zagListbox.connect(service, service.normalize))

  const activeOptionId = (): string | undefined => {
    const value = listbox().highlightedValue
    if (value === null) return undefined
    return `${listboxId}-option-${value}`
  }

  const commitHighlighted = (): boolean => {
    const value = listbox().highlightedValue
    if (value === null) return false
    listbox().selectValue(value)
    return true
  }

  const handleKeyDown = (event: KeyboardEvent): boolean => {
    if (!inputElement) return false
    const forwarded = new KeyboardEvent(event.type, event)
    inputElement.dispatchEvent(forwarded)
    if (!forwarded.defaultPrevented) return false
    event.preventDefault()
    return true
  }

  createEffect(
    on(
      () => props.collection,
      () => listbox().highlightFirst(),
    ),
  )

  onMount(() => props.onReady?.({listboxId, activeOptionId, commitHighlighted, handleKeyDown}))
  onCleanup(() => props.onReady?.(null))

  return (
    <Popover.Root
      open
      autoFocus={false}
      modal={false}
      portalled={false}
      closeOnEscape={false}
      closeOnInteractOutside={false}
      onEscapeKeyDown={(event) => {
        event.stopPropagation()
        props.onDismiss()
      }}
      positioning={{
        strategy: 'fixed',
        placement: 'top-start',
        gutter: 4,
        fitViewport: false,
        getAnchorRect: () => props.anchor,
        boundary: () => props.boundary?.() ?? 'clippingAncestors',
      }}
    >
      <Popover.Context>
        {(popover) => {
          createEffect(
            on(
              () => props.anchor,
              () => popover().reposition(),
            ),
          )
          return (
            <Popover.Positioner>
              <Popover.ListContent aria-labelledby={labelId}>
                <Listbox.RootProvider value={listbox} class={LISTBOX}>
                  <Listbox.Input
                    ref={(element) => (inputElement = element)}
                    readOnly
                    class={HIDDEN_INPUT}
                    tabIndex={-1}
                    aria-hidden="true"
                  />
                  {props.children}
                </Listbox.RootProvider>
              </Popover.ListContent>
            </Popover.Positioner>
          )
        }}
      </Popover.Context>
    </Popover.Root>
  )
}

function Label(props: {children: JSX.Element}): JSX.Element {
  return <Listbox.Label class="sr-only">{props.children}</Listbox.Label>
}

function Content(props: {busy?: boolean; children: JSX.Element}): JSX.Element {
  return (
    <Listbox.Content class={CONTENT} attr:tabindex={null} aria-busy={props.busy ? 'true' : undefined}>
      {props.children}
    </Listbox.Content>
  )
}

function ItemGroup(props: {id: string; children: JSX.Element}): JSX.Element {
  return <Listbox.ItemGroup id={props.id}>{props.children}</Listbox.ItemGroup>
}

function ItemGroupLabel(props: {children: JSX.Element}): JSX.Element {
  return <Listbox.ItemGroupLabel class={LIST_PANEL_GROUP_LABEL}>{props.children}</Listbox.ItemGroupLabel>
}

function Item(props: {item: CollectionItem; name: string; description?: string; children: JSX.Element}): JSX.Element {
  const listbox = useListboxContext()
  const descriptionId = createUniqueId()
  const active = () => listbox().highlightedValue === listbox().getItemState({item: props.item}).value
  return (
    <Listbox.Item
      item={props.item}
      highlightOnHover
      class={ITEM}
      data-active={active() ? '' : undefined}
      aria-label={props.name}
      aria-describedby={props.description ? descriptionId : undefined}
    >
      {props.children}
      <Show when={props.description}>
        {(text) => (
          <span id={descriptionId} class={LIST_PANEL_ITEM_DESCRIPTION}>
            {text()}
          </span>
        )}
      </Show>
    </Listbox.Item>
  )
}

function ItemText(props: {children: JSX.Element}): JSX.Element {
  return <Listbox.ItemText class={LIST_PANEL_ITEM_LABEL}>{props.children}</Listbox.ItemText>
}

function Message(props: {children: JSX.Element}): JSX.Element {
  return (
    <div role="status" class={LIST_PANEL_MESSAGE}>
      {props.children}
    </div>
  )
}

export const AnchoredListbox = {Root, Label, Content, ItemGroup, ItemGroupLabel, Item, ItemText, Message}
