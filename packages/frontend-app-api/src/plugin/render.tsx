import {log} from 'evlog'
import {
  createMemo,
  createResource,
  ErrorBoundary,
  For,
  getOwner,
  onCleanup,
  onMount,
  runWithOwner,
  Show,
  Suspense,
  untrack,
  type Component,
  type JSX,
  type ParentProps,
} from 'solid-js'
import {render} from 'solid-js/web'
import {isShadowRoot} from '@conciv/ui-kit-system'
import {
  MarkdownProvider,
  type MarkdownCodeAction,
  type MarkdownCodeBlock,
  type MarkdownCodeBlocks,
} from '@conciv/ui-kit-chat'
import {
  CodeBlock,
  CodeBlockAction,
  LinkHandler,
  Slot,
  Style,
  type CodeBlockProps,
  type LoadErrorProps,
  type MountedSession,
  type SlotMap,
} from '@conciv/frontend-plugin-api'
import {PluginContext} from '@conciv/frontend-plugin-api/host'
import {usePluginHost, type Item} from './host'
import {createLinkCheck} from './link-check'
import {createStyleSheet} from '../lib/style-sheet'
import {fenceSelector} from '../lib/plugin-fence'
import {PluginArea} from './plugin-area'
import {PluginLoader} from './plugin-loader'
import {widgetPluginErrors} from '@conciv/errors'

export function Contribution(props: {
  plugin: string
  failed?: () => void
  fallback?: () => JSX.Element
  crashed?: (retry: () => void) => JSX.Element
  children: () => JSX.Element
}) {
  const host = usePluginHost()

  return (
    <Show when={host.context(props.plugin)} keyed fallback={props.fallback?.()}>
      {(context) => (
        <PluginArea plugin={props.plugin}>
          <ErrorBoundary
            fallback={(error, reset) => {
              onMount(() => {
                host.fail(props.plugin, error)
                props.failed?.()
              })

              return props.crashed?.(reset) ?? props.fallback?.() ?? null
            }}
          >
            <PluginContext.Provider value={context}>
              <Suspense fallback={<PluginLoader />}>{untrack(props.children)}</Suspense>
            </PluginContext.Provider>
          </ErrorBoundary>
        </PluginArea>
      )}
    </Show>
  )
}

export function isComponent<Props extends object>(part: unknown): part is Component<Props> {
  return typeof part === 'function'
}

export function Loaded<Part>(props: {
  plugin: string
  loader: () => Promise<Part>
  check: (part: unknown) => part is Part
  children: (part: Part) => JSX.Element
  pending?: Component
  error?: Component<LoadErrorProps>
}): JSX.Element {
  const host = usePluginHost()
  const plugin = untrack(() => props.plugin)
  const loader = untrack(() => props.loader)
  const check = untrack(() => props.check)
  const [part, {refetch}] = createResource(
    () => host.parts.read(loader, check) ?? host.parts.load(plugin, loader, check),
  )
  const Pending = untrack(() => props.pending)
  const Failed = untrack(() => props.error)

  return (
    <ErrorBoundary
      fallback={(error: unknown, reset) => {
        if (!Failed) throw error

        onMount(() => host.fail(plugin, error))

        return (
          <Failed
            error={error instanceof Error ? error : widgetPluginErrors.PART_NOT_LOADED({plugin})}
            retry={() => {
              void refetch()
              reset()
            }}
          />
        )
      }}
    >
      <Suspense fallback={Pending ? <Pending /> : <PluginLoader />}>
        <Show when={part()} keyed>
          {(loaded) => untrack(() => props.children(loaded))}
        </Show>
      </Suspense>
    </ErrorBoundary>
  )
}

export function PluginSlot<At extends keyof SlotMap>(props: {at: At; input: SlotMap[At]; fallback?: JSX.Element}) {
  const host = usePluginHost()

  const items = createMemo(() =>
    host
      .items(Slot)
      .filter((item) => item.value.at === props.at)
      .toSorted((a, b) => (a.value.order ?? 0) - (b.value.order ?? 0)),
  )

  return (
    <For each={items()} fallback={props.fallback}>
      {(item) => (
        <Contribution plugin={item.plugin}>
          {() => (item.value.render as (input: SlotMap[At]) => JSX.Element)(props.input)}
        </Contribution>
      )}
    </For>
  )
}

export function AdoptedStyle(props: {root: ShadowRoot | Document; css: string; plugin?: string}) {
  const root = untrack(() => props.root)
  const doc = isShadowRoot(root) ? root.ownerDocument : root
  const sheet = createStyleSheet(
    untrack(() => props.css),
    doc,
  )
  const plugin = untrack(() => props.plugin)

  if (plugin !== undefined) fenceRules(sheet, plugin, readView(doc))

  addSheet(root, sheet)
  if (isShadowRoot(root)) addSheet(doc, createStyleSheet(readPropertyRules(sheet, doc), doc))

  return null
}

function addSheet(root: ShadowRoot | Document, sheet: CSSStyleSheet) {
  root.adoptedStyleSheets = [...root.adoptedStyleSheets, sheet]
  onCleanup(() => {
    root.adoptedStyleSheets = root.adoptedStyleSheets.filter((adopted) => adopted !== sheet)
  })
}

function readView(doc: Document): Window & typeof globalThis {
  const view = doc.defaultView

  if (!view) throw widgetPluginErrors.NO_WINDOW({purpose: 'register CSS in'})

  return view
}

function fenceRules(group: CSSStyleSheet | CSSGroupingRule, plugin: string, view: Window & typeof globalThis): void {
  Array.from(group.cssRules).forEach((rule) => {
    if (rule instanceof view.CSSStyleRule) {
      rule.selectorText = fenceSelector(rule.selectorText, plugin)
      return
    }
    if (rule instanceof view.CSSGroupingRule) fenceRules(rule, plugin, view)
  })
}

function readPropertyRules(sheet: CSSStyleSheet, doc: Document): string {
  const view = readView(doc)

  return Array.from(sheet.cssRules)
    .filter((rule) => rule instanceof view.CSSPropertyRule)
    .map((rule) => rule.cssText)
    .join('\n')
}

export function PluginStyles(props: {root: ShadowRoot | Document}) {
  const host = usePluginHost()

  return (
    <For each={host.items(Style)}>
      {(item) => <AdoptedStyle root={props.root} css={item.value} plugin={item.plugin} />}
    </For>
  )
}

export function PluginLinks(props: ParentProps<{session: MountedSession | undefined; active?: boolean}>) {
  const host = usePluginHost()
  const handled = createMemo(() => props.session !== undefined && host.items(LinkHandler).length > 0)

  const localFileExists = createLinkCheck(
    () => props.active !== false,
    (href) => {
      const session = props.session

      return session ? host.links.exists({href, session}) : false
    },
  )

  const openLocalFile = (href: string) => {
    const session = props.session

    if (session) host.links.open({href, session})
  }

  const Links = (inner: ParentProps<{codeBlocks: MarkdownCodeBlocks | false}>) => (
    <MarkdownProvider
      openLocalFile={handled() ? openLocalFile : undefined}
      localFileExists={handled() ? localFileExists : undefined}
      codeBlocks={inner.codeBlocks}
    >
      {inner.children}
    </MarkdownProvider>
  )

  const codeBlocks = createCodeBlocks(() => props.session, Links)

  return <Links codeBlocks={codeBlocks}>{props.children}</Links>
}

const noCodeBlocks = () => ({
  renderers: new Map<string, Item<CodeBlock>>(),
  items: [],
  render: new Set<string>(),
  actions: new Set<string>(),
})

function createCodeBlocks(
  session: () => MountedSession | undefined,
  Provider: Component<ParentProps<{codeBlocks: false}>>,
): MarkdownCodeBlocks {
  const host = usePluginHost()
  const owner = getOwner()
  const wrapped = new WeakMap<Item<CodeBlockAction>, MarkdownCodeAction>()

  const current = createMemo(
    () => {
      if (!session()) return noCodeBlocks()
      const renderers = new Map<string, Item<CodeBlock>>()
      host.items(CodeBlock).forEach((item) =>
        item.value.languages.forEach((language) => {
          const key = language.toLowerCase()

          if (!renderers.has(key)) renderers.set(key, item)
        }),
      )
      const actions = host.items(CodeBlockAction).toSorted((a, b) => (a.value.order ?? 0) - (b.value.order ?? 0))

      return {
        renderers,
        items: actions,
        render: new Set(renderers.keys()),
        actions: new Set(actions.flatMap((item) => item.value.languages.map((language) => language.toLowerCase()))),
      }
    },
    undefined,
    {
      equals: (a, b) =>
        a.items.length === b.items.length &&
        a.items.every((item, index) => item === b.items[index]) &&
        a.renderers.size === b.renderers.size &&
        [...a.renderers].every(([language, item]) => b.renderers.get(language) === item),
    },
  )

  const input = (block: MarkdownCodeBlock, view: MountedSession): CodeBlockProps => ({
    code: block.code,
    language: block.language,
    get session() {
      return session() ?? view
    },
  })

  const action = (item: Item<CodeBlockAction>) => {
    const known = wrapped.get(item)

    if (known) return known

    const next: MarkdownCodeAction = {
      get icon() {
        return item.value.icon
      },
      get title() {
        return item.value.title
      },
      run: (block) => {
        const view = untrack(session)

        if (!view) return
        void Promise.try(() => item.value.run(input(block, view))).catch((cause: unknown) =>
          log.error({action: 'plugin', message: 'a code block action failed', plugin: item.plugin, error: cause}),
        )
      },
    }

    wrapped.set(item, next)

    return next
  }

  return {
    current,
    render(target, block, fallback) {
      const item = untrack(current).renderers.get(block.language)
      const view = untrack(session)

      if (!item || !view) return

      return runWithOwner(owner, () =>
        render(
          () => (
            <Provider codeBlocks={false}>
              <Contribution plugin={item.plugin} failed={fallback}>
                {() => {
                  const drawn = item.value.render(input(block, view))

                  if (drawn === undefined || drawn === null) queueMicrotask(fallback)

                  return drawn
                }}
              </Contribution>
            </Provider>
          ),
          target,
        ),
      )
    },
    actions: (language) =>
      current()
        .items.filter((item) => item.value.languages.some((name) => name.toLowerCase() === language))
        .map(action),
  }
}
