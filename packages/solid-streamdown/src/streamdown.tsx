import {
  createComputed,
  createContext,
  createMemo,
  createRenderEffect,
  type Accessor,
  ErrorBoundary,
  For,
  from,
  Index,
  type JSX,
  mapArray,
  Match,
  on,
  onMount,
  Show,
  Switch,
  untrack,
  useContext,
} from 'solid-js'
import {createStore, reconcile} from 'solid-js/store'
import {Dynamic} from 'solid-js/web'
import {unified, type Pluggable} from 'unified'
import remarkParse from 'remark-parse'
import remarkRehype from 'remark-rehype'
import remarkGfm from 'remark-gfm'
import remend, {type RemendOptions} from 'remend'
import {harden} from 'rehype-harden'
import rehypeRaw from 'rehype-raw'
import rehypeSanitize, {defaultSchema} from 'rehype-sanitize'
import {parseMarkdownIntoBlocks} from './parse-blocks.js'
import {highlightWord} from '@zag-js/highlight-word'
import {
  isInlineCodePath,
  localLinkPath,
  localLinkTarget,
  type LocalFileExists,
  type OpenLocalFile,
} from './local-file-links.js'

export type FenceView = (props: {code: string; fallback: () => void}) => JSX.Element

export type FencedView = {view: FenceView; fallback: HastElement | FenceView | undefined}

export type HighlightCode = (code: string, lang: string | undefined) => HastElement | FenceView | FencedView | undefined

export type CaretVariant = 'block' | 'circle'

const carets: Record<CaretVariant, string> = {block: ' ▋', circle: ' ●'}
const codeFencePattern = /^[ \t]{0,3}(`{3,}|~{3,})(.*)$/

const rawSchema = {
  ...defaultSchema,
  attributes: {
    ...defaultSchema.attributes,
    code: [...(defaultSchema.attributes?.code ?? []), ['className', /^language-./]],
  },
}
const rawPlugins: Pluggable[] = [rehypeRaw, [rehypeSanitize, rawSchema]]
const defaultLinkPrefixes: string[] = ['*']
const defaultImagePrefixes: string[] = ['*']
const unmarkedTags = ['code', 'pre']
const heldLocalLinkTag = 'sd-local-link'

export type StreamdownProps = {
  children: string
  animated?: boolean
  isAnimating?: boolean
  caret?: CaretVariant | boolean
  parseIncompleteMarkdown?: boolean
  remendOptions?: RemendOptions
  allowRawHtml?: boolean
  allowedLinkPrefixes?: string[]
  allowedImagePrefixes?: string[]
  linkBlockPolicy?: 'indicator' | 'text-only'
  highlightCode?: HighlightCode
  highlight?: readonly string[]
  openLocalFile?: OpenLocalFile
  localFileExists?: LocalFileExists
  onViewFailed: ViewFailed
  class?: string
}

type ViewFailed = (failure: {language: string; cause: unknown}) => void

const ViewFailedContext = createContext<ViewFailed>((failure) => {
  throw failure.cause
})

type MarkdownElementNode = {
  key: string
  type: 'element'
  tag: string
  attributes: Record<string, unknown>
  children: MarkdownNode[]
  animate?: true
}
type MarkdownTextNode = {key: string; type: 'text'; text: string}
type MarkdownWordNode = {key: string; type: 'word'; text: string; animate?: true}
type MarkdownViewNode = {
  key: string
  type: 'view'
  code: string
  language: string | undefined
  view: FenceView
  fallback: MarkdownNode[]
}
type MarkdownNode = MarkdownElementNode | MarkdownTextNode | MarkdownWordNode | MarkdownViewNode

type HastRoot = ReturnType<MarkdownProcessor['runSync']>
type HastText = {type: 'text'; value: string}
type HastLiteral = {type: 'comment' | 'raw'; value: string}
export type HastElement = {
  type: 'element'
  tagName: string
  properties: Record<string, unknown>
  children: HastContent[]
}
type HastContent = HastElement | HastText | HastLiteral

type HastWalk = {words: boolean; animate: boolean; inlineCode: boolean; highlightCode: HighlightCode | undefined}

function elementAttributes(properties: Record<string, unknown>): Record<string, unknown> {
  const {className, ...rest} = properties
  if (className === undefined || className === null) return rest
  return {...rest, class: Array.isArray(className) ? className.join(' ') : className}
}

function hastText(node: HastContent): string {
  if (node.type === 'text') return node.value
  if (node.type !== 'element') return ''
  return node.children.map(hastText).join('')
}

function fenceCode(node: HastElement): HastElement | undefined {
  return node.children.find((child): child is HastElement => child.type === 'element' && child.tagName === 'code')
}

function highlightedFence(node: HastElement, path: string, walk: HastWalk): MarkdownNode[] | undefined {
  if (node.tagName !== 'pre' || !walk.highlightCode) return undefined
  const code = fenceCode(node)
  if (!code) return undefined
  const text = hastText(code)
  const language = codeLang(elementAttributes(code.properties).class)
  const result = walk.highlightCode(text, language)
  if (!result) return undefined
  const unhighlighted = {...walk, highlightCode: undefined}
  if (typeof result !== 'function' && !('view' in result)) return hastNode(result, path, unhighlighted)
  const fence = {path, code: text, language}
  return [fenceViewNode(fence, result, hastNode(node, path, unhighlighted), unhighlighted)]
}

type Fence = {path: string; code: string; language: string | undefined}

function viewNode(fence: Fence, key: string, view: FenceView, fallback: MarkdownNode[]): MarkdownViewNode {
  return {key: `${fence.path}:${key}`, type: 'view', code: fence.code, language: fence.language, view, fallback}
}

function fenceViewNode(fence: Fence, result: FenceView | FencedView, plain: MarkdownNode[], walk: HastWalk) {
  if (typeof result === 'function') return viewNode(fence, 'view', result, plain)
  return viewNode(fence, 'view', result.view, fencedFallback(fence, result.fallback, plain, walk))
}

function fencedFallback(
  fence: Fence,
  fallback: FencedView['fallback'],
  plain: MarkdownNode[],
  walk: HastWalk,
): MarkdownNode[] {
  if (!fallback) return plain
  if (typeof fallback === 'function') return [viewNode(fence, 'fallback-view', fallback, plain)]
  return hastNode(fallback, fence.path, walk)
}

function textNodes(node: HastText, path: string, walk: HastWalk): MarkdownNode[] {
  if (!walk.words) return [{key: path, type: 'text', text: node.value}]
  const parts = walk.inlineCode ? Array.from(node.value) : node.value.split(/(\s+)/)
  return parts.flatMap((text, index): MarkdownNode[] => {
    if (!text) return []
    if (/^\s+$/.test(text)) return [{key: `${path}:${index}`, type: 'text', text}]
    return [{key: `${path}:${index}`, type: 'word', text, ...(walk.animate ? {animate: true as const} : {})}]
  })
}

function hastNode(node: HastContent, path: string, walk: HastWalk): MarkdownNode[] {
  if (node.type === 'text') return textNodes(node, path, walk)
  if (node.type !== 'element') return []
  const fence = highlightedFence(node, path, walk)
  if (fence) return fence
  const isInlineCode = walk.words && node.tagName === 'code'
  const childWalk = {
    ...walk,
    words: walk.words && node.tagName !== 'pre',
    inlineCode: walk.inlineCode || isInlineCode,
  }
  return [
    {
      key: `${path}:${node.tagName}`,
      type: 'element',
      tag: node.tagName,
      attributes: elementAttributes(node.properties),
      children: node.children.flatMap((child, index) => hastNode(child, `${path}.${index}`, childWalk)),
      ...(walk.animate && isInlineCode ? {animate: true as const} : {}),
    },
  ]
}

function rootContent(root: HastRoot): HastContent[] {
  return root.children.flatMap((node) => (node.type === 'doctype' ? [] : [node]))
}

function hastToMarkdownNodes(content: HastContent[], walk: HastWalk): MarkdownNode[] {
  return content.flatMap((node, index) => hastNode(node, `${index}`, walk))
}

function codeLang(className: unknown): string | undefined {
  return /language-(\w+)/.exec(typeof className === 'string' ? className : '')?.[1]
}

function findIncompleteCodeFence(markdown: string): boolean {
  const lines = markdown.split('\n')
  let openFenceChar: string | undefined
  let openFenceLength = 0
  for (const line of lines) {
    const match = codeFencePattern.exec(line)
    if (!match) continue
    const fence = match[1] ?? ''
    if (!openFenceChar) {
      openFenceChar = fence[0]
      openFenceLength = fence.length
      continue
    }
    if (fence[0] === openFenceChar && fence.length >= openFenceLength) {
      openFenceChar = undefined
      openFenceLength = 0
    }
  }
  return openFenceChar !== undefined
}

function HastText(props: {value: string}): JSX.Element {
  const node = document.createTextNode('')
  createRenderEffect(() => {
    node.data = props.value
  })
  return node
}

function markEntering(element: HTMLElement, animate: boolean | undefined): void {
  if (animate) element.setAttribute('data-sd-animate', '')
}

function MarkdownWord(props: {node: MarkdownWordNode}): JSX.Element {
  return (
    <span ref={(element) => markEntering(element, props.node.animate)} data-sd-word="">
      {props.node.text}
    </span>
  )
}

function MarkdownElement(props: {node: MarkdownElementNode}): JSX.Element {
  return (
    <Dynamic
      component={props.node.tag}
      ref={(element: HTMLElement) => markEntering(element, props.node.animate)}
      {...props.node.attributes}
    >
      <For each={props.node.children}>{(child) => <MarkdownDomNode node={child} />}</For>
    </Dynamic>
  )
}

function asText(node: MarkdownNode): MarkdownTextNode | undefined {
  return node.type === 'text' ? node : undefined
}

function asWord(node: MarkdownNode): MarkdownWordNode | undefined {
  return node.type === 'word' ? node : undefined
}

function asElement(node: MarkdownNode): MarkdownElementNode | undefined {
  return node.type === 'element' ? node : undefined
}

function asView(node: MarkdownNode): MarkdownViewNode | undefined {
  return node.type === 'view' ? node : undefined
}

function MarkdownView(props: {node: MarkdownViewNode}): JSX.Element {
  const viewFailed = useContext(ViewFailedContext)
  const [declined, setDeclined] = createStore<{code?: string}>({})
  const decline = (): void => {
    setDeclined('code', props.node.code)
  }
  const plain = (): JSX.Element => <For each={props.node.fallback}>{(child) => <MarkdownDomNode node={child} />}</For>
  return (
    <Show when={declined.code !== props.node.code} fallback={plain()}>
      <ErrorBoundary
        fallback={(error: unknown) => {
          onMount(() => {
            viewFailed({language: props.node.language ?? 'plain', cause: error})
            decline()
          })
          return null
        }}
      >
        <Dynamic component={props.node.view} code={props.node.code} fallback={decline} />
      </ErrorBoundary>
    </Show>
  )
}

function MarkdownDomNode(props: {node: MarkdownNode}): JSX.Element {
  return (
    <Switch>
      <Match when={asText(props.node)}>{(node) => <HastText value={node().text} />}</Match>
      <Match when={asWord(props.node)}>{(node) => <MarkdownWord node={node()} />}</Match>
      <Match when={asElement(props.node)}>{(node) => <MarkdownElement node={node()} />}</Match>
      <Match when={asView(props.node)}>{(node) => <MarkdownView node={node()} />}</Match>
    </Switch>
  )
}

type MarkdownProcessorOptions = {
  allowRawHtml: boolean
  linkPrefixes: string[]
  imagePrefixes: string[]
  linkBlockPolicy: 'indicator' | 'text-only'
  highlight: readonly string[]
  localLinks: boolean
}

function createMarkdownProcessor(options: MarkdownProcessorOptions) {
  return unified()
    .use(remarkParse)
    .use(remarkGfm)
    .use(remarkRehype, {allowDangerousHtml: true})
    .use([
      ...(options.allowRawHtml ? rawPlugins : []),
      ...(options.localLinks ? [rehypeHoldLocalLinks] : []),
      [
        harden,
        {
          allowedLinkPrefixes: options.linkPrefixes,
          allowedImagePrefixes: options.imagePrefixes,
          linkBlockPolicy: options.linkBlockPolicy,
        },
      ],
      ...(options.localLinks ? [rehypeRestoreLocalLinks] : []),
      ...(options.highlight.length === 0 ? [] : [[rehypeMark, options.highlight] satisfies Pluggable]),
    ])
}

function rehypeMark(words: readonly string[]) {
  return (tree: {children: HastContent[]}): void => {
    tree.children = markedChildren(tree.children, words)
  }
}

function markedChildren(children: HastContent[], words: readonly string[]): HastContent[] {
  return children.flatMap((child): HastContent[] => {
    if (child.type === 'text') return markedText(child.value, words)
    if (child.type !== 'element' || unmarkedTags.includes(child.tagName)) return [child]
    return [{...child, children: markedChildren(child.children, words)}]
  })
}

function markedText(value: string, words: readonly string[]): HastContent[] {
  const chunks = highlightWord({text: value, query: [...words], ignoreCase: true, matchAll: true, exactMatch: true})
  return chunks.map((chunk): HastContent => {
    if (!chunk.match) return {type: 'text', value: chunk.text}
    return {type: 'element', tagName: 'mark', properties: {}, children: [{type: 'text', value: chunk.text}]}
  })
}

function rehypeHoldLocalLinks() {
  return (tree: {children: HastContent[]}): void => {
    tree.children = heldLocalLinks(tree.children)
  }
}

function heldLocalLinks(children: HastContent[]): HastContent[] {
  return children.map((child): HastContent => {
    if (child.type !== 'element') return child
    const href = child.properties.href
    const path = child.tagName === 'a' && typeof href === 'string' ? localLinkPath(href) : undefined
    if (path === undefined) return {...child, children: heldLocalLinks(child.children)}
    const {href: _href, target: _target, ...properties} = child.properties
    return {...child, tagName: heldLocalLinkTag, properties: {...properties, 'data-local-link': path}}
  })
}

function rehypeRestoreLocalLinks() {
  return (tree: {children: HastContent[]}): void => {
    tree.children = restoredLocalLinks(tree.children)
  }
}

function restoredLocalLinks(children: HastContent[]): HastContent[] {
  return children.map((child): HastContent => {
    if (child.type !== 'element') return child
    if (child.tagName !== heldLocalLinkTag) return {...child, children: restoredLocalLinks(child.children)}
    return {...child, tagName: 'a', properties: {...child.properties, role: 'link', tabindex: '0'}}
  })
}

function inlineCodePaths(children: HastContent[]): string[] {
  return children.flatMap((child): string[] => {
    if (child.type !== 'element' || child.tagName === 'pre' || child.tagName === 'a') return []
    if (child.tagName !== 'code') return inlineCodePaths(child.children)
    const text = hastText(child).trim()
    return isInlineCodePath(text) ? [text] : []
  })
}

function markedLocalPaths(children: HastContent[], paths: readonly string[], openable: boolean): HastContent[] {
  return children.map((child): HastContent => {
    if (child.type !== 'element' || child.tagName === 'pre' || child.tagName === 'a') return child
    if (child.tagName !== 'code') return {...child, children: markedLocalPaths(child.children, paths, openable)}
    if (!paths.includes(hastText(child).trim())) return child
    const link = openable ? {role: 'link', tabindex: '0'} : {}
    return {...child, properties: {...child.properties, 'data-inline-code-kind': 'path', ...link}}
  })
}

function fileExistence(check: LocalFileExists | undefined, path: string): Accessor<boolean> {
  if (!check) return () => false
  const answer = askFileExists(check, path)
  if (typeof answer === 'boolean') return () => answer
  return from<boolean>((set) => {
    void answer.then(
      (found) => set(found),
      () => undefined,
    )
    return () => undefined
  }, false)
}

function askFileExists(check: LocalFileExists, path: string): boolean | Promise<boolean> {
  try {
    return check(path)
  } catch {
    return false
  }
}

type MarkdownProcessor = ReturnType<typeof createMarkdownProcessor>

function Block(props: {
  text: string
  streaming: boolean
  live: boolean
  enter: boolean
  processor: MarkdownProcessor
  highlightCode: HighlightCode | undefined
  localFileExists: LocalFileExists | undefined
  openable: boolean
}): JSX.Element {
  const hast = createMemo(() => rootContent(props.processor.runSync(props.processor.parse(props.text))))
  const candidatePaths = createMemo(() => {
    if (props.live || !props.localFileExists) return []
    return Array.from(new Set(inlineCodePaths(hast())))
  })
  const answers = mapArray(candidatePaths, (path) => ({
    path,
    exists: fileExistence(
      untrack(() => props.localFileExists),
      path,
    ),
  }))
  const existingPaths = createMemo(() => answers().flatMap((answer) => (answer.exists() ? [answer.path] : [])))
  const parsed = createMemo(
    on([hast, () => props.streaming], ([root, streaming], previous) => ({
      root,
      words: streaming,
      animate: previous ? streaming : props.enter,
    })),
  )
  const [nodes, setNodes] = createStore<MarkdownNode[]>([])
  createComputed(() => {
    const {root, words, animate} = parsed()
    const paths = existingPaths()
    const marked = paths.length === 0 ? root : markedLocalPaths(root, paths, props.openable)
    setNodes(
      reconcile(hastToMarkdownNodes(marked, {words, animate, inlineCode: false, highlightCode: props.highlightCode}), {
        key: 'key',
      }),
    )
  })
  return <For each={nodes}>{(node) => <MarkdownDomNode node={node} />}</For>
}

function pressedLocalPath(event: KeyboardEvent): string | undefined {
  if (!(event.target instanceof HTMLElement)) return undefined
  if (event.key === 'Enter' && event.target.matches('a[data-local-link]')) return event.target.dataset.localLink
  if (event.key !== 'Enter' && event.key !== ' ') return undefined
  if (!event.target.matches('code[data-inline-code-kind="path"]')) return undefined
  return localLinkTarget(event.target)
}

function normalizeCaret(caret: StreamdownProps['caret']): CaretVariant | undefined {
  if (caret === true) return 'block'
  return caret || undefined
}

function hideCaret(lastBlock: string | undefined): boolean {
  if (!lastBlock) return false
  if (findIncompleteCodeFence(lastBlock)) return true
  return /^\s*\|.*\|/m.test(lastBlock)
}

export function Streamdown(props: StreamdownProps): JSX.Element {
  const viewFailed: ViewFailed = (failure) => props.onViewFailed(failure)
  const blocks = createMemo(() => {
    const source = props.children ?? ''
    const healed = props.parseIncompleteMarkdown === false ? source : remend(source, props.remendOptions)
    return parseMarkdownIntoBlocks(healed).filter((block) => block.trim())
  })

  const highlight = createMemo(() => (props.highlight ?? []).filter((word) => word !== ''))
  const processor = createMemo(() =>
    createMarkdownProcessor({
      allowRawHtml: props.allowRawHtml === true,
      linkPrefixes: props.allowedLinkPrefixes ?? defaultLinkPrefixes,
      imagePrefixes: props.allowedImagePrefixes ?? defaultImagePrefixes,
      linkBlockPolicy: props.linkBlockPolicy ?? 'indicator',
      highlight: highlight(),
      localLinks: props.openLocalFile !== undefined,
    }),
  )

  const shouldAnimate = () => props.animated !== false && props.isAnimating === true
  let ready = false
  onMount(() => {
    ready = true
  })

  const caretStyle = (): JSX.CSSProperties => {
    const variant = normalizeCaret(props.caret)
    if (!variant || !props.isAnimating || hideCaret(blocks().at(-1))) return {}
    return {'--sd-caret': `"${carets[variant]}"`}
  }

  const openLocalFile = (event: Event, path: string | undefined): void => {
    const open = props.openLocalFile
    if (!path || !open) return
    event.preventDefault()
    open(path)
  }

  const openClicked = (event: MouseEvent): void => {
    if (event.defaultPrevented || event.button !== 0) return
    openLocalFile(event, localLinkTarget(event.target))
  }

  const openPressed = (event: KeyboardEvent): void => {
    if (event.defaultPrevented) return
    openLocalFile(event, pressedLocalPath(event))
  }

  return (
    <div
      class={`sd-root${props.class ? ` ${props.class}` : ''}`}
      style={caretStyle()}
      data-local-links={props.openLocalFile ? '' : undefined}
      on:click={openClicked}
      on:keydown={openPressed}
    >
      <ViewFailedContext.Provider value={viewFailed}>
        <Index each={blocks()}>
          {(block, index) => (
            <Block
              text={block()}
              streaming={shouldAnimate()}
              live={props.isAnimating === true && index === blocks().length - 1}
              enter={ready && shouldAnimate()}
              processor={processor()}
              highlightCode={props.highlightCode}
              localFileExists={props.localFileExists}
              openable={props.openLocalFile !== undefined}
            />
          )}
        </Index>
      </ViewFailedContext.Provider>
    </div>
  )
}
