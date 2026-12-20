import {children, createMemo, For, Show, type Accessor, type JSX, type ParentProps} from 'solid-js'
import {createStore} from 'solid-js/store'
import Pencil from 'lucide-solid/icons/pencil'
import RotateCw from 'lucide-solid/icons/rotate-cw'
import Square from 'lucide-solid/icons/square'
import {createElementSize} from '@solid-primitives/resize-observer'
import {createEventSignal, makeEventListener} from '@solid-primitives/event-listener'
import {createMutationObserver} from '@solid-primitives/mutation-observer'
import {clearCache, measureNaturalWidth, prepare} from '@chenglou/pretext'
import {useMutation, useQuery} from '@conciv/client'
import {
  Combobox,
  createListCollection,
  Button,
  Popover,
  StatusDot,
  type StatusDotTone,
  Editable,
  LIST_PANEL,
  LIST_PANEL_GROUP_LABEL,
  LIST_PANEL_ITEM,
  Tooltip,
  TruncatedText,
  prefersReducedMotion,
} from '@conciv/ui-kit-system'
import {SKIN_ATTRIBUTE} from '../lib/color-scheme.js'
import {useAnnounce} from './notice-context.js'
import {useHarnesses} from '../data/harness-meta.js'
import {useFilter} from '@ark-ui/solid/locale'
import type {AddressItem, AddressSource} from './address-item.js'
import {TITLEBAR_BAR_ICON, TITLEBAR_DOT} from './title-bar/title-bar-classes.js'
import {usePlaces} from './places.js'
import type {StatusBarView} from '../pane/status-bar.js'
import type {TitlebarItem} from '@conciv/frontend-plugin-api'
import type {SessionMeta} from '@conciv/protocol'
import {StatusGroup} from './status-group.js'
import {TitleBar, useTitleBar} from './title-bar/title-bar.js'
import {SiteCard} from './title-bar/site-card.js'
import {POWER1_OUT, POWER3_IN_OUT, POWER3_OUT} from '../lib/easing.js'
import {useEngineReachability, useRpc} from '../app/engine-provider.js'

const ROOT = 'flex flex-1 min-w-0 h-full'
const ADDRESS_FRAME = 'relative flex flex-1 items-center gap-1 min-w-0 h-full px-1 rounded-xl trans-chip'
const ADDRESS = `${ADDRESS_FRAME} outline-2 outline-solid outline-transparent data-[focus]:bg-secondary data-[focus]:outline-primary-focus`
const ADDRESS_RENAMING = `${ADDRESS_FRAME} bg-secondary outline-focus`
const RENAME_ROW = 'absolute inset-0 flex items-center min-w-0 text-sm leading-inherit whitespace-nowrap'
const RENAME_ROOT = 'contents'
const RENAME_INPUT =
  'flex-1 min-w-0 h-full bg-transparent border-none p-0 text-sm leading-inherit color-base font-medium focus:outline-none shadow-none focus-visible:shadow-none'
const RENAME_PATH = 'min-w-0 max-w-1/2 truncate color-faint'
const EMPTY = 'py-1.5 px-optical-inset text-sm color-faint'
const FIELD = 'relative flex-1 min-w-0 h-full flex items-center overflow-hidden'
const INPUT =
  'w-full min-w-0 h-full bg-transparent border-none p-0 text-sm leading-inherit color-base focus:outline-none'
const INPUT_IDLE = 'text-transparent caret-transparent'
const SHOWN = 'absolute inset-y-0 left-0 flex items-center min-w-0 pointer-events-none text-sm leading-inherit'
const SHOWN_HIDDEN = `${SHOWN} invisible`
const SHOWN_TEXT = 'flex items-center min-w-0 overflow-hidden whitespace-nowrap leading-none'
const PATH = 'shrink-0 color-faint'
const HERE = 'min-w-0 truncate color-base font-medium'
const SITE = `focus-ring rounded-lg ${TITLEBAR_DOT} shrink-0 aria-expanded:bg-active`
const INFO = 'p-1.5 w-xs'
const INFO_ROW = 'flex items-baseline gap-3 px-2.5 py-2'
const INFO_STACK = 'flex-1 min-w-0 flex flex-col gap-1'
const INFO_LINE = 'min-w-0 text-sm color-faint'
const INFO_KEY = 'w-20 shrink-0 text-sm color-faint'
const INFO_VALUE = 'flex-1 min-w-0 truncate text-sm color-base'
const INFO_SUB = 'color-faint'
const INFO_SEPARATOR = 'px-2.5 py-1'
const INFO_RULE = 'w-full border-base'
const BAR_ACTION = `focus-ring rounded-lg ${TITLEBAR_BAR_ICON} shrink-0`
const BAR_ACTION_ICON = 'block'
const SITE_HOLD = 'site'
const CONTENT = `hidden data-open:flex flex-col max-h-sm overflow-y-auto data-open:anim-combo ${LIST_PANEL}`
const ITEM = `${LIST_PANEL_ITEM} gap-3 data-highlighted:bg-active data-highlighted:color-base`
const ITEM_HINT = 'flex-1 min-w-0 truncate text-sm color-faint'
const ITEM_LABEL = 'shrink-0 text-sm color-base'

const SLIDE_OPEN = {duration: 340, easing: POWER3_OUT}
const SLIDE_BACK = {duration: 380, easing: POWER3_IN_OUT}
const RING_FADE = {duration: 200, easing: POWER1_OUT}
const RING_COLOR = 'var(--chat-accent-focus)'

type Motion = {readonly duration: number; readonly easing: string}
type Rest = {readonly x: number; readonly room: number}
type BarSizes = {
  readonly width: number
  readonly fieldLeft: number
  readonly fieldWidth: number
  readonly text: number
}
type BarParts = {bar?: HTMLElement; field?: HTMLElement; text?: HTMLElement; here?: HTMLElement}
type HereFont = {readonly font: string; readonly letterSpacing: number}

const NO_FONT: HereFont = {font: '', letterSpacing: 0}

function readAddress(project: string, tail: string): string {
  return tail === '/' ? project : `${project}${tail}`
}

function readHere(project: string, tail: string): string {
  return tail === '/' ? project : tail.slice(tail.lastIndexOf('/') + 1)
}

function readDotTone(online: boolean, working: boolean): StatusDotTone {
  if (!online) return 'danger'
  return working ? 'working' : 'success'
}

function shown(resolved: ReturnType<ReturnType<typeof children>>): boolean {
  const list = Array.isArray(resolved) ? resolved : [resolved]
  return list.some((node) => node !== null && node !== undefined && node !== false)
}

function SiteInfo(
  props: ParentProps<{
    project: string
    root: string
    branch: string | null
    agent: string
    model: string | null | undefined
    working: boolean
  }>,
): JSX.Element {
  const reachability = useEngineReachability()
  const titleBar = useTitleBar()
  const rows = children(() => props.children)
  return (
    <Popover.Root
      positioning={{placement: 'bottom-start', gutter: 8}}
      onOpenChange={(details) => {
        if (details.open) titleBar?.().hold(SITE_HOLD)
        else titleBar?.().release(SITE_HOLD)
      }}
    >
      <TitleBar.Fade
        asChild={(fadeProps) => (
          <Popover.Trigger
            asChild={(popoverProps) => (
              <Tooltip.Root ids={{trigger: popoverProps().id}}>
                <Tooltip.Trigger
                  {...popoverProps(fadeProps({class: SITE}))}
                  asChild={(triggerProps) => (
                    <Button {...triggerProps()} variant="ghost" size="none" aria-label="Connection">
                      <StatusDot
                        tone={readDotTone(reachability.online(), props.working)}
                        pulse={reachability.online() && props.working}
                      />
                    </Button>
                  )}
                />
                <Tooltip.Content>Connection</Tooltip.Content>
              </Tooltip.Root>
            )}
          />
        )}
      />
      <Popover.Positioner>
        <Popover.Content aria-label="Connection" class={INFO}>
          {rows()}
          <Show when={shown(rows())}>
            <div class={INFO_SEPARATOR}>
              <hr class={INFO_RULE} />
            </div>
          </Show>
          <div class={INFO_ROW}>
            <span class={INFO_KEY}>Engine</span>
            <span class={INFO_VALUE}>{reachability.online() ? 'Connected' : 'Offline'}</span>
          </div>
          <div class={INFO_ROW}>
            <span class={INFO_KEY}>Project</span>
            <span class={INFO_STACK}>
              <span class={INFO_VALUE}>{props.project}</span>
              <TruncatedText class={INFO_LINE} text={props.root} />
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

function useSession(
  sessionId: () => string,
  session: () => SessionMeta | undefined,
): {
  ready: () => boolean
  saved: () => string
  shown: () => string
  agent: () => string
  model: () => string | null | undefined
  save: (name: string) => void
} {
  const {utils} = useRpc()
  const announce = useAnnounce()
  const harnesses = useHarnesses()
  const rename = useMutation(() =>
    utils.sessions.rename.mutationOptions({
      onSuccess: (result) => announce(`Renamed to ${result.title}`),
      onError: () => announce('Rename failed', true),
    }),
  )
  const ready = () => session() !== undefined
  const saved = () => session()?.title || 'New session'
  const renaming = () => (rename.isPending && rename.variables?.sessionId === sessionId() ? rename.variables : null)
  return {
    ready,
    saved,
    shown: () => renaming()?.title ?? saved(),
    agent: () => {
      const row = session()
      return row ? harnesses.resolveName(row.harnessKind) : '…'
    },
    model: () => session()?.model,
    save: (name) => {
      const title = name.trim()
      if (title !== '' && title !== saved()) rename.mutate({sessionId: sessionId(), title})
    },
  }
}

function readRest(sizes: BarSizes): Rest {
  const room = sizes.fieldWidth
  const shown = Math.min(sizes.text, room)
  const centred = sizes.width / 2 - shown / 2 - sizes.fieldLeft
  return {room, x: Math.min(Math.max(centred, 0), room - shown)}
}

function afterFocusFrame(run: () => void): void {
  requestAnimationFrame(() => requestAnimationFrame(run))
}

function readHereFont(element: HTMLElement): HereFont {
  const style = getComputedStyle(element)
  const fontStyle = style.fontStyle === 'normal' ? '' : `${style.fontStyle} `
  return {
    font: `${fontStyle}${style.fontWeight} ${style.fontSize} ${style.fontFamily}`,
    letterSpacing: style.letterSpacing === 'normal' ? 0 : Number.parseFloat(style.letterSpacing),
  }
}

function readSkinHosts(element: HTMLElement | undefined): Element[] {
  const root = element?.getRootNode()
  return root instanceof ShadowRoot ? [root.host] : []
}

function useRest(parts: BarParts, here: Accessor<string>): Accessor<Rest> {
  const bar = createElementSize(() => parts.bar)
  const field = createElementSize(() => parts.field)
  const [skin, setSkin] = createStore({changes: 0})
  createMutationObserver(
    () => readSkinHosts(parts.here),
    {attributes: true, attributeFilter: [SKIN_ATTRIBUTE]},
    () => setSkin('changes', (changes) => changes + 1),
  )
  const hereFont = createMemo(
    () => {
      void [bar.width, bar.height, field.width, field.height, skin.changes]
      return parts.here?.isConnected ? readHereFont(parts.here) : NO_FONT
    },
    NO_FONT,
    {equals: (before, after) => before.font === after.font && before.letterSpacing === after.letterSpacing},
  )
  makeEventListener(document.fonts, 'loadingdone', clearCache)
  const fontsLoaded = createEventSignal(document.fonts, 'loadingdone')
  const hereWidth = createMemo(() => {
    void fontsLoaded()
    const font = hereFont()
    return font.font ? measureNaturalWidth(prepare(here(), font.font, {letterSpacing: font.letterSpacing})) : 0
  })
  return createMemo(() =>
    readRest({
      width: bar.width ?? 0,
      fieldLeft: parts.field?.offsetLeft ?? 0,
      fieldWidth: field.width ?? 0,
      text: hereWidth(),
    }),
  )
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
  hereRef: (element: HTMLSpanElement) => void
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
        <Show when={props.full && props.tail !== '/'}>
          <span class={PATH}>{readParent(props.project, props.tail)}</span>
        </Show>
        <span ref={props.hereRef} class={HERE}>
          {readHere(props.project, props.tail)}
        </span>
      </span>
    </span>
  )
}

function NameField(props: {parent: string; shown: boolean}): JSX.Element {
  return (
    <span class={props.shown ? RENAME_ROW : 'hidden'}>
      <span class={RENAME_PATH}>{props.parent}</span>
      <Editable.Area class="flex-1">
        <Editable.Input class={RENAME_INPUT} spellcheck={false} />
      </Editable.Area>
    </span>
  )
}

function keepsOpen(reason: string | undefined, matches: number): boolean {
  return matches === 0 && reason !== 'escape-key' && reason !== 'interact-outside'
}

function RenameRow(props: {onRename: () => void}): JSX.Element {
  return (
    <SiteCard.Row
      asChild={(rowProps) => (
        <button type="button" {...rowProps({onClick: () => props.onRename()})}>
          <Pencil strokeWidth={1.75} aria-hidden="true" />
          Rename session
        </button>
      )}
    />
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
  const {utils} = useRpc()
  const project = useQuery(() => utils.meta.project.queryOptions())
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

export function AddressBar(
  props: ParentProps<{
    sessionId: string
    session: SessionMeta | undefined
    views: readonly StatusBarView[]
    sources?: readonly AddressSource[]
    working: boolean
    status: readonly TitlebarItem[]
    actions?: JSX.Element
    onReload: () => void
    onStop: () => void
  }>,
): JSX.Element {
  const project = useProject()
  const projectName = project.name
  const session = useSession(
    () => props.sessionId,
    () => props.session,
  )
  const [field, setField] = createStore<{
    typed: string | null
    naming: boolean
    draft: string
    open: boolean
    editing: boolean
    sliding: boolean
  }>({
    typed: null,
    naming: false,
    draft: '',
    open: false,
    editing: false,
    sliding: false,
  })
  const [parts, setParts] = createStore<BarParts>({})
  const places = usePlaces({
    sessionId: () => props.sessionId,
    views: () => props.views,
    sessionName: session.shown,
  })
  const tail = () => places.current()?.hint ?? '/'
  const rest = useRest(parts, () => readHere(projectName(), tail()))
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
  const idle = () => field.typed === null || field.sliding
  const renamable = () => places.current()?.value === 'view:chat' && session.ready()
  const act = (item: AddressItem | undefined) => {
    setField('typed', null)
    requestAnimationFrame(input.blur)
    item?.action()
  }
  return (
    <Combobox.Root
      class={ROOT}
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
        >
          <Show when={renamable()}>
            <RenameRow onRename={() => setField({draft: session.saved(), naming: true})} />
          </Show>
          <SiteCard.StatusRows items={props.status} />
          {props.children}
        </SiteInfo>
        <StatusGroup items={props.status} />
        <Editable.Root
          class={RENAME_ROOT}
          activationMode="none"
          submitMode="both"
          translations={{edit: 'Rename session', input: 'Session title', submit: 'Save name'}}
          edit={field.naming}
          value={field.draft}
          onValueChange={(details) => setField('draft', details.value)}
          onEditChange={(details) => setField('naming', details.edit)}
          onValueCommit={(details) => session.save(details.value)}
        >
          <TitleBar.Keep
            asChild={(keepProps) => (
              <span {...keepProps({class: FIELD})} ref={(element) => setParts('field', element)}>
                <Combobox.Label class="sr-only">Widget URL</Combobox.Label>
                <Combobox.Input
                  {...input.handlers}
                  class={idle() ? `${INPUT} ${INPUT_IDLE}` : INPUT}
                  spellcheck={false}
                />
                <AddressText
                  project={projectName()}
                  tail={tail()}
                  full={field.editing}
                  shown={!field.naming && idle()}
                  rest={rest()}
                  ref={(element) => setParts('text', element)}
                  hereRef={(element) => setParts('here', element)}
                />
                <NameField parent={readParent(projectName(), tail())} shown={field.naming} />
              </span>
            )}
          />
        </Editable.Root>
        <Show
          when={props.working}
          fallback={
            <TitleBar.Fade
              asChild={(fadeProps) => (
                <Tooltip.Root>
                  <Tooltip.Trigger
                    {...fadeProps({class: BAR_ACTION})}
                    asChild={(triggerProps) => (
                      <Button
                        {...triggerProps({onClick: () => props.onReload()})}
                        variant="ghost"
                        size="none"
                        aria-label="Reload"
                      >
                        <RotateCw class={BAR_ACTION_ICON} strokeWidth={1.75} aria-hidden="true" />
                      </Button>
                    )}
                  />
                  <Tooltip.Content>Reload</Tooltip.Content>
                </Tooltip.Root>
              )}
            />
          }
        >
          <TitleBar.Fade
            asChild={(fadeProps) => (
              <Tooltip.Root>
                <Tooltip.Trigger
                  {...fadeProps({class: BAR_ACTION})}
                  asChild={(triggerProps) => (
                    <Button
                      {...triggerProps({onClick: () => props.onStop()})}
                      variant="ghost"
                      size="none"
                      aria-label="Stop"
                    >
                      <Square class={BAR_ACTION_ICON} strokeWidth={2} aria-hidden="true" />
                    </Button>
                  )}
                />
                <Tooltip.Content>Stop</Tooltip.Content>
              </Tooltip.Root>
            )}
          />
        </Show>
        {props.actions}
      </Combobox.Control>
      <ItemList groups={collection().group()} query={query().trim()} />
    </Combobox.Root>
  )
}
