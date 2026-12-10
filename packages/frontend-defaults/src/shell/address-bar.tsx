import {createMemo, For, Show, type Accessor, type JSX} from 'solid-js'
import {createStore} from 'solid-js/store'
import Pencil from 'lucide-solid/icons/pencil'
import Check from 'lucide-solid/icons/check'
import {createElementSize} from '@solid-primitives/resize-observer'
import {useMutation, useQuery} from '@conciv/client'
import {
  Combobox,
  createListCollection,
  Popover,
  StatusDot,
  type StatusDotTone,
  Editable,
  LIST_PANEL,
  LIST_PANEL_GROUP_LABEL,
  LIST_PANEL_ITEM,
  TooltipIconButton,
  Swap,
  prefersReducedMotion,
} from '@conciv/ui-kit-system'
import {useEngineReachability} from '../app/reachability.js'
import {useAnnounce, useAppData} from '../app/context.js'
import {useHarnesses} from '../data/harness-meta.js'
import {useFilter} from '@ark-ui/solid/locale'
import type {AddressItem, AddressSource} from './address-item.js'
import {usePlaces} from './places.js'
import type {StatusBarView} from '../pane/status-bar.js'
import type {TitlebarItem} from '@conciv/frontend-plugin-api'
import {StatusGroup} from './status-group.js'
import {POWER1_OUT, POWER3_IN_OUT, POWER3_OUT} from '../lib/easing.js'

const ADDRESS_FRAME = 'relative flex items-center gap-1 h-10 ps-1 pe-1.5 rounded-chat-lg trans-chip'
const ADDRESS = `${ADDRESS_FRAME} bg-chat-fill outline-2 outline-solid outline-transparent data-focus:bg-chat-bg data-focus:outline-chat-accent`
const ADDRESS_RENAMING = `${ADDRESS_FRAME} bg-chat-bg outline-focus`
const RENAME_ROW = 'absolute inset-0 flex items-center min-w-0 text-chat-md leading-inherit whitespace-nowrap'
const RENAME_ROOT = 'contents'
const RENAME_INPUT =
  'flex-1 min-w-0 h-full bg-transparent border-none p-0 text-chat-md leading-inherit text-chat-text-hi font-medium focus:outline-none shadow-none focus-visible:shadow-none'
const RENAME_BUTTON = 'size-8 rounded-chat-surface-md focus-ring'
const RENAME_ICON = 'size-4 block'
const EMPTY = 'py-1.5 px-optical-inset text-chat-md text-chat-text-3'
const FIELD = 'relative flex-1 min-w-0 h-full flex items-center'
const INPUT =
  'w-full min-w-0 h-full bg-transparent border-none p-0 text-chat-md leading-inherit text-chat-text-hi focus:outline-none'
const INPUT_IDLE = 'text-transparent caret-transparent'
const SHOWN = 'absolute inset-y-0 left-0 flex items-center min-w-0 pointer-events-none text-chat-md leading-inherit'
const SHOWN_HIDDEN = `${SHOWN} invisible`
const SHOWN_TEXT = 'flex items-center min-w-0 overflow-hidden whitespace-nowrap leading-none'
const PATH = 'shrink-0 text-chat-text-3'
const HERE = 'min-w-0 truncate text-chat-text-hi font-medium'
const SITE =
  'inline-flex items-center justify-center size-7 shrink-0 rounded-chat-sm bg-transparent border border-transparent cursor-pointer trans-chip hover:bg-chat-fill-strong aria-expanded:bg-chat-fill-strong'
const INFO = 'p-1.5 w-80 flex flex-col'
const INFO_ROW = 'flex items-baseline gap-3 px-2.5 py-2'
const INFO_STACK = 'flex-1 min-w-0 flex flex-col gap-1'
const INFO_LINE = 'min-w-0 truncate text-chat-sm text-chat-text-3'
const INFO_KEY = 'w-20 shrink-0 text-chat-sm text-chat-text-3'
const INFO_VALUE = 'flex-1 min-w-0 truncate text-chat-md text-chat-text-hi'
const INFO_SUB = 'text-chat-text-3'
const INFO_SEPARATOR = 'px-2.5 py-1'
const INFO_RULE = 'w-full border-chat-line-soft'
const CONTENT = `hidden data-open:flex flex-col max-h-90 overflow-y-auto data-open:anim-combo ${LIST_PANEL}`
const ITEM = `${LIST_PANEL_ITEM} gap-3 data-highlighted:bg-chat-fill-strong data-highlighted:text-chat-text-hi`
const ITEM_HINT = 'flex-1 min-w-0 truncate text-chat-sm text-chat-text-3'
const ITEM_LABEL = 'shrink-0 text-chat-md text-chat-text-hi'

const SLIDE_OPEN = {duration: 340, easing: POWER3_OUT}
const SLIDE_BACK = {duration: 380, easing: POWER3_IN_OUT}
const RING_FADE = {duration: 200, easing: POWER1_OUT}
const RING_COLOR = 'var(--chat-accent)'

type Motion = {readonly duration: number; readonly easing: string}
type Rest = {readonly x: number; readonly room: number}
type BarSizes = {
  readonly width: number
  readonly left: number
  readonly fieldLeft: number
  readonly fieldWidth: number
  readonly text: number
}
type BarParts = {bar?: HTMLElement; group?: HTMLElement; field?: HTMLElement; text?: HTMLElement}

function readAddress(project: string, tail: string): string {
  return tail === '/' ? project : `${project}${tail}`
}

function readDotTone(online: boolean, working: boolean): StatusDotTone {
  if (!online) return 'danger'
  return working ? 'working' : 'success'
}

function SiteInfo(props: {
  project: string
  root: string
  branch: string | null
  agent: string
  model: string | null | undefined
  working: boolean
}): JSX.Element {
  const reachability = useEngineReachability()
  return (
    <Popover.Root positioning={{placement: 'bottom-start', gutter: 8}}>
      <Popover.Trigger
        asChild={(triggerProps) => (
          <TooltipIconButton {...triggerProps()} tooltip="Connection" side="bottom" class={SITE}>
            <StatusDot
              tone={readDotTone(reachability.online(), props.working)}
              pulse={reachability.online() && props.working}
            />
          </TooltipIconButton>
        )}
      />
      <Popover.Positioner>
        <Popover.Content aria-label="Connection" class={INFO}>
          <div class={INFO_ROW}>
            <span class={INFO_KEY}>Engine</span>
            <span class={INFO_VALUE}>{reachability.online() ? 'Connected' : 'Offline'}</span>
          </div>
          <div class={INFO_ROW}>
            <span class={INFO_KEY}>Project</span>
            <span class={INFO_STACK}>
              <span class={INFO_VALUE}>{props.project}</span>
              <span class={INFO_LINE} title={props.root}>
                {props.root}
              </span>
            </span>
          </div>
          <Show when={props.branch}>
            <div class={INFO_ROW}>
              <span class={INFO_KEY}>Branch</span>
              <span class={INFO_VALUE}>{props.branch}</span>
            </div>
          </Show>
          <div class={INFO_SEPARATOR}>
            <hr class={INFO_RULE} />
          </div>
          <div class={INFO_ROW}>
            <span class={INFO_KEY}>Agent</span>
            <span class={INFO_VALUE}>
              {props.agent}
              <Show when={props.model}>{(model) => <span class={INFO_SUB}> · {model()}</span>}</Show>
            </span>
          </div>
        </Popover.Content>
      </Popover.Positioner>
    </Popover.Root>
  )
}

function readQuery(typed: string, project: string): string {
  const trimmed = typed.trim()
  return trimmed === project || trimmed.startsWith(`${project}/`) ? trimmed.slice(project.length) : trimmed
}

function readParent(project: string, tail: string): string {
  return `${project}${tail.slice(0, tail.lastIndexOf('/') + 1)}`
}

function useSession(sessionId: () => string): {
  ready: () => boolean
  saved: () => string
  shown: () => string
  agent: () => string
  model: () => string | null | undefined
  save: (name: string) => void
} {
  const appData = useAppData()
  const announce = useAnnounce()
  const harnesses = useHarnesses()
  const session = useQuery(() => appData.utils.sessions.get.queryOptions({input: {sessionId: sessionId()}}))
  const rename = useMutation(() =>
    appData.utils.sessions.rename.mutationOptions({
      onSuccess: (result) => announce(`Renamed to ${result.title}`),
      onError: () => announce('Rename failed', true),
      onSettled: (_result, _error, input) => appData.invalidateSession(input.sessionId),
    }),
  )
  const ready = () => session.data !== undefined
  const saved = () => session.data?.title || 'New session'
  const renaming = () => (rename.isPending && rename.variables?.sessionId === sessionId() ? rename.variables : null)
  return {
    ready,
    saved,
    shown: () => renaming()?.title ?? (ready() ? saved() : ''),
    agent: () => (session.data ? harnesses.resolveName(session.data.harnessKind) : '…'),
    model: () => session.data?.model,
    save: (name) => {
      const title = name.trim()
      if (title !== '' && title !== saved()) rename.mutate({sessionId: sessionId(), title})
    },
  }
}

function readRest(sizes: BarSizes): Rest {
  const side = Math.max(sizes.left, sizes.width - sizes.fieldLeft - sizes.fieldWidth)
  const room = Math.max(0, sizes.width - 2 * side)
  return {room, x: sizes.width / 2 - Math.min(sizes.text, room) / 2 - sizes.fieldLeft}
}

function readRightEdge(element: HTMLElement | undefined): number {
  return element?.isConnected ? element.offsetLeft + element.offsetWidth : 0
}

function afterFocusFrame(run: () => void): void {
  requestAnimationFrame(() => requestAnimationFrame(run))
}

function useRest(parts: BarParts): Accessor<Rest> {
  const bar = createElementSize(() => parts.bar)
  const field = createElementSize(() => parts.field)
  const text = createElementSize(() => parts.text)
  return createMemo(() => {
    const fieldLeft = parts.field?.offsetLeft ?? 0
    return readRest({
      width: bar.width ?? 0,
      left: Math.max(fieldLeft, readRightEdge(parts.group)),
      fieldLeft,
      fieldWidth: field.width ?? 0,
      text: text.width ?? 0,
    })
  })
}

function motionTiming(motion: Motion): KeyframeAnimationOptions {
  return {duration: prefersReducedMotion() ? 0 : motion.duration, easing: motion.easing}
}

function slide(
  element: HTMLElement | undefined,
  move: {readonly x: number; readonly motion: Motion},
): Promise<unknown> {
  element?.getAnimations().forEach((animation) => animation.cancel())
  const animation = element?.animate([{translate: `${move.x}px 0px`, offset: 0}], motionTiming(move.motion))
  return animation?.finished ?? Promise.resolve()
}

function fadeRing(element: HTMLElement | undefined, from: string): void {
  element?.animate([{outlineColor: from, offset: 0}], motionTiming(RING_FADE))
}

function AddressText(props: {
  project: string
  tail: string
  full: boolean
  shown: boolean
  rest: Rest
  ref: (element: HTMLSpanElement) => void
}): JSX.Element {
  return (
    <span
      ref={props.ref}
      class={props.shown ? SHOWN : SHOWN_HIDDEN}
      style={
        props.full
          ? {translate: '0px 0px', 'max-width': '100%'}
          : {translate: `${props.rest.x}px 0px`, 'max-width': `${props.rest.room}px`}
      }
      aria-hidden="true"
    >
      <span class={SHOWN_TEXT}>
        <Show when={props.tail !== '/'} fallback={<span class={HERE}>{props.project}</span>}>
          <Show when={props.full}>
            <span class={PATH}>{readParent(props.project, props.tail)}</span>
          </Show>
          <span class={HERE}>{props.tail.slice(props.tail.lastIndexOf('/') + 1)}</span>
        </Show>
      </span>
    </span>
  )
}

function NameField(props: {parent: string; shown: boolean}): JSX.Element {
  return (
    <span class={props.shown ? RENAME_ROW : 'hidden'}>
      <span class={PATH}>{props.parent}</span>
      <Editable.Area class="flex-1">
        <Editable.Input class={RENAME_INPUT} spellcheck={false} />
      </Editable.Area>
    </span>
  )
}

function keepsOpen(reason: string | undefined, matches: number): boolean {
  return matches === 0 && reason !== 'escape-key' && reason !== 'interact-outside'
}

function RenameButton(props: {saved: string; ref: (element: HTMLButtonElement) => void}): JSX.Element {
  return (
    <Editable.Context>
      {(editor) => (
        <TooltipIconButton
          ref={props.ref}
          tooltip={editor().editing ? 'Save name' : 'Rename session'}
          side="bottom"
          class={RENAME_BUTTON}
          onClick={() => {
            if (editor().editing) return editor().submit()
            editor().setValue(props.saved)
            editor().edit()
          }}
        >
          <Swap.Root swap={editor().editing}>
            <Swap.Indicator type="on">
              <Check class={RENAME_ICON} strokeWidth={2} aria-hidden="true" />
            </Swap.Indicator>
            <Swap.Indicator type="off">
              <Pencil class={RENAME_ICON} strokeWidth={1.75} aria-hidden="true" />
            </Swap.Indicator>
          </Swap.Root>
        </TooltipIconButton>
      )}
    </Editable.Context>
  )
}

function ItemList(props: {groups: readonly (readonly [string, AddressItem[]])[]; query: string}): JSX.Element {
  return (
    <Combobox.Positioner>
      <Combobox.Content class={CONTENT}>
        <For each={props.groups}>
          {([group, items]) => (
            <Combobox.ItemGroup>
              <Combobox.ItemGroupLabel class={LIST_PANEL_GROUP_LABEL}>{group}</Combobox.ItemGroupLabel>
              <For each={items}>
                {(item) => (
                  <Combobox.Item item={item} class={ITEM}>
                    <Combobox.ItemText class={ITEM_LABEL}>{item.label}</Combobox.ItemText>
                    <span class={ITEM_HINT}>{item.hint}</span>
                  </Combobox.Item>
                )}
              </For>
            </Combobox.ItemGroup>
          )}
        </For>
        <Show when={props.groups.length === 0}>
          <span class={EMPTY}>Nothing here matches “{props.query}”</span>
        </Show>
      </Combobox.Content>
    </Combobox.Positioner>
  )
}

function useProject(): {name: () => string; root: () => string; branch: () => string | null} {
  const appData = useAppData()
  const project = useQuery(() => appData.utils.meta.project.queryOptions())
  return {
    name: () => project.data?.name ?? project.data?.root.split('/').at(-1) ?? 'conciv',
    root: () => project.data?.root ?? '',
    branch: () => project.data?.branch ?? null,
  }
}

function selectOnFirstClick(props: {onFocus: () => void; onBlur: () => void; onFirstClick: () => void}): {
  blur: () => void
  selectAll: () => void
  handlers: JSX.InputHTMLAttributes<HTMLInputElement>
} {
  let element: HTMLInputElement | undefined
  let keepSelection = false
  const blur = () => element?.blur()
  return {
    blur,
    selectAll: () => {
      element?.setSelectionRange(0, element.value.length, 'backward')
      if (element) element.scrollLeft = 0
    },
    handlers: {
      ref: (input) => (element = input),
      onMouseDown: (event) => {
        keepSelection = !event.currentTarget.matches(':focus')
      },
      onFocus: () => props.onFocus(),
      onKeyDown: (event) => {
        if ((event.key === 'Escape' || event.key === 'Enter') && !event.isComposing) requestAnimationFrame(blur)
      },
      onMouseUp: (event) => {
        if (keepSelection) event.preventDefault()
      },
      onClick: () => {
        if (keepSelection) afterFocusFrame(props.onFirstClick)
        keepSelection = false
      },
      onBlur: () => {
        props.onBlur()
        keepSelection = false
      },
    },
  }
}

export function AddressBar(props: {
  sessionId: string
  views: readonly StatusBarView[]
  sources?: readonly AddressSource[]
  actions: JSX.Element
  working: boolean
  status: readonly TitlebarItem[]
}): JSX.Element {
  const project = useProject()
  const projectName = project.name
  const session = useSession(() => props.sessionId)
  const [field, setField] = createStore<{
    typed: string | null
    naming: boolean
    open: boolean
    editing: boolean
    sliding: boolean
  }>({
    typed: null,
    naming: false,
    open: false,
    editing: false,
    sliding: false,
  })
  const [parts, setParts] = createStore<BarParts>({})
  const rest = useRest(parts)
  const places = usePlaces({
    sessionId: () => props.sessionId,
    views: () => props.views,
    sessionName: session.shown,
  })
  const tail = () => places.current()?.hint ?? '/'
  const address = () => readAddress(projectName(), tail())
  const filter = useFilter({sensitivity: 'base'})
  const items = () => [...places.items(), ...(props.sources ?? []).flatMap((source) => source())]
  const query = () => (field.typed === null || field.typed === address() ? '' : readQuery(field.typed, projectName()))
  const collection = createMemo(() =>
    createListCollection<AddressItem>({
      items: items().filter((item) =>
        [item.label, item.hint ?? '', ...(item.keywords ?? [])].some((text) => filter().contains(text, query())),
      ),
      itemToValue: (item) => item.value,
      itemToString: (item) => item.label,
      groupBy: (item) => item.group,
    }),
  )
  const settle = () => {
    if (!field.sliding && field.typed === address()) input.selectAll()
  }
  const opened = () => {
    setField('sliding', false)
    settle()
  }
  const input = selectOnFirstClick({
    onFocus: () => {
      const from = rest().x
      setField({editing: true, sliding: true, typed: address()})
      fadeRing(parts.bar, 'transparent')
      void slide(parts.text, {x: from, motion: SLIDE_OPEN}).then(opened, () => undefined)
    },
    onBlur: () => {
      setField({editing: false, sliding: false, typed: null})
      fadeRing(parts.bar, RING_COLOR)
      void slide(parts.text, {x: 0, motion: SLIDE_BACK}).catch(() => undefined)
    },
    onFirstClick: settle,
  })
  let renameButton: HTMLButtonElement | undefined
  const act = (item: AddressItem | undefined) => {
    setField('typed', null)
    requestAnimationFrame(input.blur)
    item?.action()
  }
  return (
    <Combobox.Root
      collection={collection()}
      inputValue={field.typed ?? address()}
      onInputValueChange={(details) => {
        if (details.reason === 'input-change') setField('typed', details.inputValue)
      }}
      value={[]}
      onValueChange={(details) => act(details.items.at(0))}
      open={field.open}
      onOpenChange={(details) => {
        if (!details.open && keepsOpen(details.reason, collection().size)) return
        setField({open: details.open, typed: details.open ? field.typed : null})
      }}
      allowCustomValue
      openOnClick
      inputBehavior="autohighlight"
      selectionBehavior="preserve"
      positioning={{strategy: 'fixed', placement: 'bottom-start', gutter: 6, sameWidth: true}}
    >
      <Combobox.Control ref={(element) => setParts('bar', element)} class={field.naming ? ADDRESS_RENAMING : ADDRESS}>
        <SiteInfo
          project={projectName()}
          root={project.root()}
          branch={project.branch()}
          agent={session.agent()}
          model={session.model()}
          working={props.working}
        />
        <StatusGroup items={props.status} ref={(element) => setParts('group', element)} />
        <Editable.Root
          class={RENAME_ROOT}
          activationMode="none"
          submitMode="both"
          translations={{edit: 'Rename session', input: 'Session title', submit: 'Save name'}}
          onEditChange={(details) => setField('naming', details.edit)}
          onValueCommit={(details) => session.save(details.value)}
          onInteractOutside={(event) => {
            if (renameButton && event.detail.originalEvent.composedPath().includes(renameButton)) event.preventDefault()
          }}
        >
          <span ref={(element) => setParts('field', element)} class={FIELD}>
            <Combobox.Label class="sr-only">Widget URL</Combobox.Label>
            <Combobox.Input
              {...input.handlers}
              class={field.typed === null || field.sliding ? `${INPUT} ${INPUT_IDLE}` : INPUT}
              spellcheck={false}
            />
            <AddressText
              project={projectName()}
              tail={tail()}
              full={field.editing}
              shown={!field.naming && (field.typed === null || field.sliding)}
              rest={rest()}
              ref={(element) => setParts('text', element)}
            />
            <NameField parent={readParent(projectName(), tail())} shown={field.naming} />
          </span>
          <Show when={places.current()?.value === 'view:chat' && session.ready()}>
            <RenameButton saved={session.saved()} ref={(element) => (renameButton = element)} />
          </Show>
        </Editable.Root>
        {props.actions}
      </Combobox.Control>
      <ItemList groups={collection().group()} query={query().trim()} />
    </Combobox.Root>
  )
}
