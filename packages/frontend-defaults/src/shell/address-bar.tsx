import {createMemo, For, Show, type JSX} from 'solid-js'
import {createStore} from 'solid-js/store'
import Pencil from 'lucide-solid/icons/pencil'
import Check from 'lucide-solid/icons/check'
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
  TooltipIconButtonSlot,
} from '@conciv/ui-kit-system'
import {useEngineReachability} from '../app/reachability.js'
import {useAnnounce, useAppData} from '../app/context.js'
import {useHarnesses} from '../data/harness-meta.js'
import {useFilter} from '@ark-ui/solid/locale'
import type {AddressItem, AddressSource} from './address-item.js'
import {usePlaces} from './places.js'
import type {StatusBarView} from '../pane/status-bar.js'

const ADDRESS_FRAME = 'relative flex items-center gap-1 h-10 ps-1 pe-1.5 rounded-chat-lg trans-chip'
const ADDRESS = `${ADDRESS_FRAME} bg-chat-fill data-focus:bg-chat-bg data-focus:outline-focus`
const ADDRESS_RENAMING = `${ADDRESS_FRAME} bg-chat-bg outline-focus`
const RENAME_ROW = 'absolute inset-0 flex items-center min-w-0 text-chat-md leading-inherit whitespace-nowrap'
const RENAME_ROOT = 'contents'
const RENAME_INPUT =
  'flex-1 min-w-0 h-full bg-transparent border-none p-0 text-chat-md leading-inherit text-chat-text-hi font-medium focus:outline-none shadow-none focus-visible:shadow-none'
const SWAP = 'inline-grid *:col-start-1 *:row-start-1'
const SWAP_BUTTON = 'size-8 rounded-chat-surface-md focus-ring pointer-events-auto is-hidden:invisible'
const SWAP_ICON = 'size-4 block trans-op-scale'
const EMPTY = 'py-1.5 px-optical-inset text-chat-md text-chat-text-3'
const FIELD = 'relative flex-1 min-w-0 h-full flex items-center'
const INPUT =
  'w-full min-w-0 h-full bg-transparent border-none p-0 text-chat-md leading-inherit text-chat-text-hi focus:outline-none'
const INPUT_IDLE = 'text-transparent caret-transparent'
const SHOWN = 'absolute inset-0 flex items-center min-w-0 pointer-events-none text-chat-md leading-inherit'
const SHOWN_TEXT = 'flex items-center min-w-0 overflow-hidden whitespace-nowrap leading-none'
const PATH = 'shrink-0 text-chat-text-3'
const HERE = 'min-w-0 truncate text-chat-text-hi font-medium'
const SITE =
  'inline-flex items-center justify-center size-7 shrink-0 me-1 rounded-chat-sm bg-transparent border border-transparent cursor-pointer trans-chip hover:bg-chat-fill-strong aria-expanded:bg-chat-fill-strong'
const INFO = 'p-1.5 w-80 flex flex-col'
const INFO_ROW = 'flex items-baseline gap-3 px-2.5 py-2'
const INFO_STACK = 'flex-1 min-w-0 flex flex-col gap-1'
const INFO_LINE = 'min-w-0 truncate text-chat-sm text-chat-text-3'
const INFO_KEY = 'w-20 shrink-0 text-chat-sm text-chat-text-3'
const INFO_VALUE = 'flex-1 min-w-0 truncate text-chat-md text-chat-text-hi'
const INFO_SUB = 'text-chat-text-3'
const INFO_SEPARATOR = 'mx-2.5 my-1 border-chat-line-soft'
const CONTENT = `hidden data-open:flex flex-col max-h-90 overflow-y-auto data-open:anim-combo ${LIST_PANEL}`
const ITEM = `${LIST_PANEL_ITEM} gap-3 data-highlighted:bg-chat-fill-strong data-highlighted:text-chat-text-hi`
const ITEM_HINT = 'flex-1 min-w-0 truncate text-chat-sm text-chat-text-3'
const ITEM_LABEL = 'shrink-0 text-chat-md text-chat-text-hi'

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
          <hr class={INFO_SEPARATOR} />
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

function AddressText(props: {project: string; tail: string}): JSX.Element {
  return (
    <span class={SHOWN} aria-hidden="true">
      <span class={SHOWN_TEXT}>
        <Show when={props.tail !== '/'} fallback={<span class={HERE}>{props.project}</span>}>
          <span class={PATH}>{readParent(props.project, props.tail)}</span>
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

function swapIcon(shown: boolean): string {
  return shown ? SWAP_ICON : `${SWAP_ICON} opacity-0 scale-92`
}

function RenameButton(props: {saved: string}): JSX.Element {
  return (
    <Editable.Context>
      {(editor) => (
        <span class={SWAP}>
          <TooltipIconButtonSlot
            tooltip="Rename session"
            side="bottom"
            class={SWAP_BUTTON}
            wrapperClass="pointer-events-none"
          >
            {(buttonProps) => (
              <Editable.EditTrigger
                asChild={(triggerProps) => (
                  <button {...buttonProps()} {...triggerProps({onClick: () => editor().setValue(props.saved)})}>
                    <Pencil class={swapIcon(!editor().editing)} strokeWidth={1.75} aria-hidden="true" />
                  </button>
                )}
              />
            )}
          </TooltipIconButtonSlot>
          <TooltipIconButtonSlot
            tooltip="Save name"
            side="bottom"
            class={SWAP_BUTTON}
            wrapperClass="pointer-events-none"
          >
            {(buttonProps) => (
              <Editable.SubmitTrigger
                asChild={(triggerProps) => (
                  <button {...buttonProps()} {...triggerProps()}>
                    <Check class={swapIcon(editor().editing)} strokeWidth={2} aria-hidden="true" />
                  </button>
                )}
              />
            )}
          </TooltipIconButtonSlot>
        </span>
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

function selectOnFirstClick(props: {onFocus: () => void; onBlur: () => void}): {
  blur: () => void
  handlers: JSX.InputHTMLAttributes<HTMLInputElement>
} {
  let element: HTMLInputElement | undefined
  let keepSelection = false
  return {
    blur: () => element?.blur(),
    handlers: {
      ref: (input) => (element = input),
      onMouseDown: (event) => {
        keepSelection = !event.currentTarget.matches(':focus')
      },
      onFocus: (event) => {
        props.onFocus()
        event.currentTarget.select()
      },
      onMouseUp: (event) => {
        if (keepSelection) event.preventDefault()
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
}): JSX.Element {
  const project = useProject()
  const projectName = project.name
  const session = useSession(() => props.sessionId)
  const [field, setField] = createStore<{typed: string | null; naming: boolean; open: boolean}>({
    typed: null,
    naming: false,
    open: false,
  })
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
  const input = selectOnFirstClick({
    onFocus: () => setField('typed', address()),
    onBlur: () => setField('typed', null),
  })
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
      <Combobox.Control class={field.naming ? ADDRESS_RENAMING : ADDRESS}>
        <SiteInfo
          project={projectName()}
          root={project.root()}
          branch={project.branch()}
          agent={session.agent()}
          model={session.model()}
          working={props.working}
        />
        <Editable.Root
          class={RENAME_ROOT}
          activationMode="none"
          submitMode="both"
          translations={{edit: 'Rename session', input: 'Session name', submit: 'Save name'}}
          onEditChange={(details) => setField('naming', details.edit)}
          onValueCommit={(details) => session.save(details.value)}
        >
          <span class={FIELD}>
            <Combobox.Label class="sr-only">Widget URL</Combobox.Label>
            <Combobox.Input
              {...input.handlers}
              class={field.typed === null ? `${INPUT} ${INPUT_IDLE}` : INPUT}
              spellcheck={false}
            />
            <Show when={!field.naming && field.typed === null}>
              <AddressText project={projectName()} tail={tail()} />
            </Show>
            <NameField parent={readParent(projectName(), tail())} shown={field.naming} />
          </span>
          <Show when={places.current()?.value === 'view:chat' && session.ready()}>
            <RenameButton saved={session.saved()} />
          </Show>
        </Editable.Root>
        {props.actions}
      </Combobox.Control>
      <ItemList groups={collection().group()} query={query().trim()} />
    </Combobox.Root>
  )
}
