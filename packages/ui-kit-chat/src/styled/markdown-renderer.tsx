import {
  createContext,
  createMemo,
  createResource,
  createSignal,
  createUniqueId,
  Index,
  onCleanup,
  onMount,
  Show,
  useContext,
  type JSX,
} from 'solid-js'
import {mapValues, memoize, once} from 'es-toolkit'
import CodeXml from 'lucide-solid/icons/code-xml'
import {ReactiveMap} from '@solid-primitives/map'
import {EXTENSION_TO_FILE_FORMAT, getFiletypeFromFileName, getResolvedOrResolveLanguage} from '@conciv/solid-diffs'
import {
  Streamdown,
  type FenceView,
  type FencedView,
  type HastElement,
  type HighlightCode,
} from '@conciv/solid-streamdown'
import {HIGHLIGHT_LANGUAGES, type HighlightLanguage, type WorkerToMainMessage} from './highlight-shared.js'
import {loadMermaid, MarkdownHighlightContext, useMarkdown, type MarkdownProps} from './markdown-context.js'
import {
  CodeBlock,
  CodeBlockActions,
  CodeBlockContent,
  CodeBlockCopyButton,
  CodeBlockHeader,
  CodeBlockTitle,
  CodeBlockViewport,
} from '../tools/styled/code-block.js'

const MAX_CACHE_ENTRIES = 512

function createBoundedCache<Value>() {
  const entries = new ReactiveMap<string, Value>()
  function remember(key: string, value: Value): void {
    entries.set(key, value)
    if (entries.size <= MAX_CACHE_ENTRIES) return
    const oldestKey = entries.keys().next().value
    if (oldestKey === undefined) return
    entries.delete(oldestKey)
  }
  return {entries, remember}
}

const highlights = createBoundedCache<HastElement>()
const diagrams = createBoundedCache<string>()
const latestStreamedCode = createBoundedCache<string>()

function cacheKey(language: string, code: string): string {
  return `${language}::${code}`
}

type HighlightBackend = {
  isSupported(language: string): boolean
  requestHighlight(key: string, language: string, code: string, streaming: boolean): void
}

type DeferredHighlight = {key: string; code: string}

const LANGUAGE_NAMES: Record<HighlightLanguage, string> = {
  typescript: 'TypeScript',
  tsx: 'TSX',
  javascript: 'JavaScript',
  jsx: 'JSX',
  json: 'JSON',
  css: 'CSS',
  html: 'HTML',
  markdown: 'Markdown',
  scss: 'SCSS',
  yaml: 'YAML',
  diff: 'Diff',
  sql: 'SQL',
  python: 'Python',
  go: 'Go',
  rust: 'Rust',
  shellscript: 'Shell',
}

const LANGUAGE_ALIASES: Record<string, HighlightLanguage> = {
  ts: 'typescript',
  cts: 'typescript',
  mts: 'typescript',
  js: 'javascript',
  cjs: 'javascript',
  mjs: 'javascript',
  md: 'markdown',
  yml: 'yaml',
  py: 'python',
  rs: 'rust',
  bash: 'shellscript',
  sh: 'shellscript',
  shell: 'shellscript',
  zsh: 'shellscript',
}

function highlightLanguage(language: string): HighlightLanguage | undefined {
  const known = HIGHLIGHT_LANGUAGES.find((id) => id === language)
  if (known !== undefined) return known
  return Object.hasOwn(LANGUAGE_ALIASES, language) ? LANGUAGE_ALIASES[language] : undefined
}

function createWorkerBackend(worker: Worker): HighlightBackend {
  let nextId = 0
  const resultCallbacks = new Map<string, (pre: HastElement | null) => void>()
  const streamingRequests = new Map<string, DeferredHighlight | null>()
  const pendingHighlights = new Set<string>()

  function postHighlight(
    key: string,
    language: string,
    lang: HighlightLanguage,
    code: string,
    streaming: boolean,
  ): void {
    pendingHighlights.add(key)
    if (streaming) streamingRequests.set(language, null)
    const id = String(nextId)
    nextId += 1
    resultCallbacks.set(id, (pre) => {
      pendingHighlights.delete(key)
      if (pre) highlights.remember(key, pre)
      if (!streaming) return
      if (pre) latestStreamedCode.remember(language, code)
      const deferred = streamingRequests.get(language)
      streamingRequests.delete(language)
      if (deferred === null || deferred === undefined) return
      if (!highlights.entries.has(deferred.key)) postHighlight(deferred.key, language, lang, deferred.code, true)
    })
    worker.postMessage({type: 'highlight', id, code, lang})
  }

  worker.addEventListener('message', (event: MessageEvent<WorkerToMainMessage>) => {
    const callback = resultCallbacks.get(event.data.id)
    if (!callback) return
    resultCallbacks.delete(event.data.id)
    callback(event.data.pre)
  })

  return {
    isSupported(language) {
      return highlightLanguage(language) !== undefined
    },
    requestHighlight(key, language, code, streaming) {
      const lang = highlightLanguage(language)
      if (lang === undefined) return
      if (pendingHighlights.has(key)) return
      if (streaming && streamingRequests.has(language)) {
        streamingRequests.set(language, {key, code})
        return
      }
      postHighlight(key, language, lang, code, streaming)
    },
  }
}

function createBackend(): HighlightBackend | null {
  if (typeof Worker === 'undefined') return null
  try {
    return createWorkerBackend(new Worker(new URL('./highlight-worker.js', import.meta.url), {type: 'module'}))
  } catch {
    return null
  }
}

const ensureBackend = once(createBackend)

export function warmHighlighter(): void {
  ensureBackend()
}

const DIAGRAM_TOKENS = {
  background: '--chat-bg',
  primaryColor: '--chat-fill-strong',
  secondaryColor: '--chat-fill',
  tertiaryColor: '--chat-fill-soft',
  primaryBorderColor: '--chat-line-2',
  secondaryBorderColor: '--chat-line-2',
  tertiaryBorderColor: '--chat-line',
  primaryTextColor: '--chat-text',
  secondaryTextColor: '--chat-text',
  tertiaryTextColor: '--chat-text-2',
  textColor: '--chat-text',
  lineColor: '--chat-text-3',
  edgeLabelBackground: '--chat-bg',
  clusterBkg: '--chat-fill-soft',
  clusterBorder: '--chat-line',
  noteBkgColor: '--chat-perm-chip-bg',
  noteBorderColor: '--chat-perm-line',
  noteTextColor: '--chat-text',
} as const

type DiagramStyle = {
  darkMode: boolean
  fontFamily: string
  themeVariables: Record<keyof typeof DIAGRAM_TOKENS, string>
}

function resolvedColor(element: HTMLElement, token: string): string {
  const probe = document.createElement('span')
  probe.style.color = `var(${token})`
  element.append(probe)
  const color = getComputedStyle(probe).color
  probe.remove()
  return color
}

function diagramStyle(element: HTMLElement): DiagramStyle {
  const computed = getComputedStyle(element)
  const themeVariables = mapValues(DIAGRAM_TOKENS, (token) => resolvedColor(element, token))
  return {darkMode: computed.colorScheme.trim() === 'dark', fontFamily: computed.fontFamily, themeVariables}
}

function parseDiagram(svg: string): Node[] {
  const parsed = new DOMParser().parseFromString(svg, 'text/html').body
  return Array.from(parsed.childNodes, (node) => document.importNode(node, true))
}

async function renderDiagram(id: string, source: string, style: DiagramStyle): Promise<string> {
  const {default: mermaid} = await loadMermaid()
  mermaid.initialize({
    startOnLoad: false,
    securityLevel: 'strict',
    suppressErrorRendering: true,
    fontFamily: style.fontFamily,
    theme: 'base',
    layout: 'dagre',
    themeVariables: {...style.themeVariables, darkMode: style.darkMode, fontFamily: style.fontFamily},
  })
  const {svg} = await mermaid.render(id, source)
  return svg
}

type DiagramState = {status: 'drawing'} | {status: 'drawn'; svg: string} | {status: 'source'}

function MermaidDiagram(props: {code: string}): JSX.Element {
  const id = `conciv-diagram-${createUniqueId()}`
  const [diagram, setDiagram] = createSignal<DiagramState>({status: 'drawing'})
  const drawn = createMemo(() => {
    const current = diagram()
    return current.status === 'drawn' ? current.svg : undefined
  })
  let source: HTMLPreElement | undefined
  onMount(() => {
    if (!source) return setDiagram({status: 'source'})
    const style = diagramStyle(source)
    const key = cacheKey(`mermaid:${JSON.stringify(style)}`, props.code)
    const cached = diagrams.entries.get(key)
    if (cached !== undefined) return setDiagram({status: 'drawn', svg: cached})
    void renderDiagram(id, props.code, style)
      .then((markup) => {
        diagrams.remember(key, markup)
        setDiagram({status: 'drawn', svg: markup})
      })
      .catch(() => setDiagram({status: 'source'}))
  })
  return (
    <Show
      when={drawn()}
      fallback={
        <pre
          ref={(element) => {
            source = element
          }}
          aria-busy={diagram().status === 'drawing' ? 'true' : undefined}
        >
          <code>{props.code}</code>
        </pre>
      }
    >
      {(markup) => (
        <div
          class="chat-diagram"
          ref={(element) => {
            element.replaceChildren(...parseDiagram(markup()))
          }}
        />
      )}
    </Show>
  )
}

type HastChild = HastElement['children'][number]

type CodeToken = {content: string; style?: string}

type CodeLine = readonly CodeToken[]

function cachedHighlight(language: string, code: string): HastElement | undefined {
  const active = ensureBackend()
  if (!active || !active.isSupported(language)) return undefined
  const exact = highlights.entries.get(cacheKey(language, code))
  if (exact) return exact
  active.requestHighlight(cacheKey(language, code), language, code, true)
  const prefix = latestStreamedCode.entries.get(language)
  if (prefix === undefined || !code.startsWith(prefix)) return undefined
  return highlights.entries.get(cacheKey(language, prefix))
}

function trimTrailingNewlines(text: string): string {
  return text.replace(/\n+$/, '')
}

function hastStyle(element: HastElement): string | undefined {
  const style = element.properties.style
  return typeof style === 'string' ? style : undefined
}

function hastText(node: HastChild): string {
  if (node.type === 'text') return node.value
  if (node.type !== 'element') return ''
  return node.children.map(hastText).join('')
}

function lineTokens(line: HastElement): CodeLine {
  return line.children.map((child) => ({
    content: hastText(child),
    ...(child.type === 'element' ? {style: hastStyle(child)} : {}),
  }))
}

function highlightedLines(pre: HastElement): readonly CodeLine[] {
  const code = pre.children.find((child): child is HastElement => child.type === 'element' && child.tagName === 'code')
  return (code?.children ?? []).flatMap((child) => (child.type === 'element' ? [lineTokens(child)] : []))
}

function rawLines(code: string): readonly CodeLine[] {
  return code.split('\n').map((line) => [{content: line}])
}

function lineText(line: CodeLine): string {
  return line.map((token) => token.content).join('')
}

function withRawRest(highlighted: readonly CodeLine[], raw: readonly CodeLine[]): readonly CodeLine[] {
  const shared = Math.min(highlighted.length, raw.length)
  const open = highlighted[shared - 1]
  const typed = raw[shared - 1]
  if (open === undefined || typed === undefined) return raw
  const rest = lineText(typed).slice(lineText(open).length)
  return [...highlighted.slice(0, shared - 1), rest ? [...open, {content: rest}] : open, ...raw.slice(shared)]
}

function reuseToken(previous: CodeToken | undefined, next: CodeToken): CodeToken {
  return previous?.content === next.content && previous.style === next.style ? previous : next
}

function reuseLine(previous: CodeLine | undefined, next: CodeLine): CodeLine {
  if (previous === undefined) return next
  const tokens = next.map((token, index) => reuseToken(previous[index], token))
  return tokens.length === previous.length && tokens.every((token, index) => token === previous[index])
    ? previous
    : tokens
}

function reuseLines(previous: readonly CodeLine[], next: readonly CodeLine[]): readonly CodeLine[] {
  return next.map((line, index) => reuseLine(previous[index], line))
}

const STREAMED_CODE =
  'not-prose min-w-0 [--shiki-background:transparent] [&_pre]:m-0 [&_pre]:p-2 [&_pre]:whitespace-pre-wrap [&_pre]:[overflow-wrap:anywhere] [&_pre]:[font-family:var(--chat-mono)]'

function StreamedCodeRows(props: {style: string | undefined; lines: readonly CodeLine[]}): JSX.Element {
  return (
    <div class={STREAMED_CODE}>
      <pre style={props.style}>
        <code>
          <Index each={props.lines}>
            {(line) => (
              <span class="block">
                <Show when={lineText(line()) !== ''} fallback={'\n'}>
                  <Index each={line()}>{(token) => <span style={token().style}>{token().content}</span>}</Index>
                </Show>
              </span>
            )}
          </Index>
        </code>
      </pre>
    </div>
  )
}

function StreamedCodeBody(props: {language: string; code: string}): JSX.Element {
  const code = createMemo(() => trimTrailingNewlines(props.code))
  const raw = createMemo(() => rawLines(code()))
  const cached = createMemo(() => cachedHighlight(props.language, code()))
  const style = createMemo(() => {
    const pre = cached()
    return pre && hastStyle(pre)
  })
  const highlighted = createMemo(() => {
    const pre = cached()
    return pre && highlightedLines(pre)
  })
  const lines = createMemo((previous: readonly CodeLine[]) => {
    const current = highlighted()
    return reuseLines(previous, current ? withRawRest(current, raw()) : raw())
  }, [])
  return <StreamedCodeRows style={style()} lines={lines()} />
}

const NO_LINK_PREFIXES: string[] = []

const PROSE = 'prose-chat [&>[data-code-surface]]:my-2'

function RenderedFenceContent(props: {language: string; code: string; fallback: () => void}): JSX.Element {
  const markdown = useMarkdown()
  const block = createMemo(() => ({code: fenceCode(props.code), language: props.language}))
  return (
    <Show when={block()} keyed>
      {(current) => (
        <div
          ref={(target) =>
            onMount(() => {
              const dispose = markdown?.codeBlocks?.render(target, current, props.fallback)
              if (!dispose) return props.fallback()
              onCleanup(dispose)
            })
          }
        />
      )}
    </Show>
  )
}

const codeBlockView = memoize((language: string): FenceView => (props) => (
  <RenderedFenceContent language={language} code={props.code} fallback={props.fallback} />
))

function codeFileLanguage(language: string): string {
  const known = highlightLanguage(language)
  if (known !== undefined) return known
  const byExtension = getFiletypeFromFileName(language)
  if (byExtension !== 'text') return byExtension
  return Object.values(EXTENSION_TO_FILE_FORMAT).includes(language) ? language : 'text'
}

async function resolvedLanguageName(language: string): Promise<string | undefined> {
  if (language === 'text') return undefined
  try {
    const resolved = await getResolvedOrResolveLanguage(language)
    return resolved.data.at(-1)?.displayName
  } catch {
    return undefined
  }
}

const MarkdownStreamingContext = createContext<() => boolean>(() => false)

function knownLanguageName(language: string): string | undefined {
  if (!language) return 'Text'
  const known = highlightLanguage(language)
  return known === undefined ? undefined : LANGUAGE_NAMES[known]
}

function FenceCard(props: {language: string; code: string}): JSX.Element {
  const streaming = useContext(MarkdownStreamingContext)
  const fileLanguage = createMemo(() => codeFileLanguage(props.language))
  const knownName = createMemo(() => knownLanguageName(props.language))
  const [resolvedName] = createResource(
    () => (knownName() === undefined ? fileLanguage() : undefined),
    resolvedLanguageName,
    {initialValue: undefined},
  )
  const title = () => knownName() ?? resolvedName.latest ?? props.language
  const code = () => fenceCode(props.code)
  return (
    <CodeBlock label={title()} text={code()} maxHeight="log">
      <CodeBlockHeader>
        <CodeBlockTitle icon={<CodeXml class="shrink-0 size-3.5" aria-hidden="true" />}>{title()}</CodeBlockTitle>
        <CodeBlockActions>
          <CodeBlockCopyButton />
        </CodeBlockActions>
      </CodeBlockHeader>
      <Show
        when={streaming()}
        fallback={<CodeBlockContent file={{name: props.language || 'text', lang: fileLanguage(), contents: code()}} />}
      >
        <CodeBlockViewport>
          <StreamedCodeBody language={props.language} code={props.code} />
        </CodeBlockViewport>
      </Show>
    </CodeBlock>
  )
}

const sharedFenceView = memoize((language: string): FenceView => (props) => (
  <FenceCard language={language} code={props.code} />
))

function fenceLanguage(lang: string | undefined): string {
  return (lang ?? '').trim().toLowerCase()
}

function fenceCode(fenceText: string): string {
  return fenceText.endsWith('\n') ? fenceText.slice(0, -1) : fenceText
}

export function MarkdownRenderer(props: MarkdownProps): JSX.Element {
  const inherited = useContext(MarkdownHighlightContext)
  const highlight = () => props.highlight ?? inherited
  return (
    <Show
      when={props.compact}
      fallback={<FullMarkdown content={props.content} streaming={props.streaming} highlight={highlight()} />}
    >
      <Streamdown
        class="chat-markdown-compact"
        allowedLinkPrefixes={NO_LINK_PREFIXES}
        linkBlockPolicy="text-only"
        highlight={highlight()}
      >
        {props.content}
      </Streamdown>
    </Show>
  )
}

function FullMarkdown(props: Omit<MarkdownProps, 'compact'>): JSX.Element {
  warmHighlighter()
  const markdown = useMarkdown()
  const streaming = () => props.streaming === true
  const fenceFallback = (language: string): FencedView['fallback'] => {
    if (language !== 'mermaid') return sharedFenceView(language)
    return streaming() ? undefined : MermaidDiagram
  }
  const highlightCode: HighlightCode = (_code, lang) => {
    const language = fenceLanguage(lang)
    const fallback = fenceFallback(language)
    if (streaming() || !markdown?.codeBlocks?.current().render.has(language)) return fallback
    return {view: codeBlockView(language), fallback}
  }
  return (
    <MarkdownStreamingContext.Provider value={streaming}>
      <Streamdown
        class={props.streaming ? `${PROSE} chat-caret-live` : PROSE}
        isAnimating={props.streaming === true}
        caret={props.streaming ? 'block' : false}
        highlightCode={highlightCode}
        highlight={props.highlight}
        openLocalFile={markdown?.openLocalFile}
        localFileExists={markdown?.localFileExists}
      >
        {props.content}
      </Streamdown>
    </MarkdownStreamingContext.Provider>
  )
}
