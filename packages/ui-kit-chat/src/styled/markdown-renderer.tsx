import {
  createContext,
  createMemo,
  createResource,
  createSignal,
  createUniqueId,
  onCleanup,
  onMount,
  Show,
  useContext,
  type JSX,
} from 'solid-js'
import {memoize} from 'es-toolkit'
import {createElementSize} from '@solid-primitives/resize-observer'
import {detectType, load, render, type DiagramType} from 'pele/lazy'
import CodeXml from 'lucide-solid/icons/code-xml'
import {Streamdown, type FenceView, type FencedView, type HighlightCode} from '@conciv/solid-streamdown'
import {MarkdownHighlightContext, useMarkdown, useMarkdownFailed, type MarkdownProps} from './markdown-context.js'
import {
  CodeBlock,
  CodeBlockActions,
  CodeBlockContent,
  CodeBlockCopyButton,
  CodeBlockHeader,
  CodeBlockStream,
  CodeBlockTitle,
} from '../tools/styled/code-block.js'

function readDiagramType(code: string): DiagramType | null {
  try {
    return detectType(code)
  } catch {
    return null
  }
}

type Drawing = {svg: string | undefined; failed: boolean}

type DiagramFonts = {fontFamily: string | undefined; fontFamilyMono: string | undefined}

function readDiagramFonts(element: HTMLElement): DiagramFonts {
  const style = getComputedStyle(element)
  return {
    fontFamily: style.getPropertyValue('--pele-font').trim() || undefined,
    fontFamilyMono: style.getPropertyValue('--pele-font-mono').trim() || undefined,
  }
}

function loadDiagramFonts(fonts: DiagramFonts): Promise<DiagramFonts> {
  const families = [fonts.fontFamily, fonts.fontFamilyMono].filter((family) => family !== undefined)
  return Promise.all(families.map((family) => document.fonts.load(`1em ${family}`))).then(
    () => fonts,
    () => fonts,
  )
}

function parseDiagram(svg: string): Element | null {
  const parsed = new DOMParser().parseFromString(svg, 'text/html').body.firstElementChild
  return parsed && document.importNode(parsed, true)
}

function MermaidDiagram(props: {code: string}): JSX.Element {
  const streaming = useContext(MarkdownStreamingContext)
  const idPrefix = `conciv-diagram-${createUniqueId()}`
  const [frame, setFrame] = createSignal<HTMLElement>()
  const size = createElementSize(frame)
  const [loaded] = createResource(() => readDiagramType(props.code), load)
  const declaredFonts = createMemo(
    () => {
      const element = frame()
      return element && size.width ? readDiagramFonts(element) : undefined
    },
    undefined,
    {
      equals: (previous, next) =>
        previous === next ||
        (previous !== undefined &&
          next !== undefined &&
          previous.fontFamily === next.fontFamily &&
          previous.fontFamilyMono === next.fontFamilyMono),
    },
  )
  const [fonts] = createResource(declaredFonts, loadDiagramFonts)
  const drawing = createMemo<Drawing>(
    (previous) => {
      if (loaded.state !== 'ready' || fonts.state !== 'ready') return {svg: previous.svg, failed: true}
      try {
        const {svg} = render(props.code, {
          ...fonts(),
          idPrefix,
          maxWidth: size.width || undefined,
          linkRel: 'noopener nofollow',
        })
        return {svg, failed: false}
      } catch {
        return {svg: previous.svg, failed: true}
      }
    },
    {svg: undefined, failed: false},
    {equals: (previous, next) => previous.svg === next.svg && previous.failed === next.failed},
  )
  const shown = createMemo(() => {
    const {svg, failed} = drawing()
    if (svg !== undefined && (streaming() || !failed)) return parseDiagram(svg)
    return null
  })
  const busy = () => streaming() || loaded.loading || fonts.loading
  return (
    <div ref={setFrame} class="chat-diagram" aria-busy={busy() ? 'true' : undefined}>
      <Show when={shown()} fallback={<FenceCard language="mermaid" code={props.code} />}>
        {(diagram) => <>{diagram()}</>}
      </Show>
    </div>
  )
}

const NO_LINK_PREFIXES: string[] = []

const PROSE = 'prose-chat code-surface-gap-2'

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

const MarkdownStreamingContext = createContext<() => boolean>(() => false)

function codeFile(language: string, code: string) {
  const name = language || 'text'
  return {name, lang: name, contents: fenceCode(code)}
}

export function FenceCard(props: {language: string; code: string; title?: string; collapsed?: boolean}): JSX.Element {
  const streaming = useContext(MarkdownStreamingContext)
  const file = () => codeFile(props.language, props.code)
  const title = () => props.title ?? file().name
  return (
    <CodeBlock
      label={title()}
      text={file().contents}
      maxHeight={props.collapsed ? 'log' : 'scroll'}
      collapsed={props.collapsed}
    >
      <CodeBlockHeader>
        <CodeBlockTitle icon={<CodeXml class="shrink-0 size-3.5" aria-hidden="true" />}>{title()}</CodeBlockTitle>
        <CodeBlockActions>
          <CodeBlockCopyButton />
        </CodeBlockActions>
      </CodeBlockHeader>
      <Show when={streaming()} fallback={<CodeBlockContent file={file()} />}>
        <CodeBlockStream file={file()} />
      </Show>
    </CodeBlock>
  )
}

const compactFenceView = memoize((language: string): FenceView => (props) => (
  <CodeBlockContent file={codeFile(language, props.code)} />
))

const compactHighlightCode: HighlightCode = (_code, lang) => compactFenceView(fenceLanguage(lang))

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
  const markdownFailed = useMarkdownFailed()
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
        highlightCode={compactHighlightCode}
        highlight={highlight()}
        onViewFailed={(failure) => markdownFailed({type: 'view', ...failure})}
      >
        {props.content}
      </Streamdown>
    </Show>
  )
}

function FullMarkdown(props: Omit<MarkdownProps, 'compact'>): JSX.Element {
  const markdown = useMarkdown()
  const markdownFailed = useMarkdownFailed()
  const streaming = () => props.streaming === true
  const fenceFallback = (language: string): FencedView['fallback'] => {
    if (language !== 'mermaid') return sharedFenceView(language)
    return MermaidDiagram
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
        onViewFailed={(failure) => markdownFailed({type: 'view', ...failure})}
      >
        {props.content}
      </Streamdown>
    </MarkdownStreamingContext.Provider>
  )
}
