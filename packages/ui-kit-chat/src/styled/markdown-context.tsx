import {createContext, createResource, Show, useContext, type JSX, type ParentProps, type Resource} from 'solid-js'
import {Highlight} from '@conciv/ui-kit-system'
import type {LocalFileExists, OpenLocalFile} from '@conciv/solid-streamdown'

export type MarkdownProps = {
  content: string
  streaming?: boolean
  compact?: boolean
  highlight?: readonly string[]
}

export const PlainTextFallbackContext = createContext(true)

export const MarkdownHighlightContext = createContext<readonly string[]>([])

export const MarkdownHighlightProvider = MarkdownHighlightContext.Provider

export function HighlightedText(props: {text: string}): JSX.Element {
  const words = useContext(MarkdownHighlightContext)
  return (
    <Show when={words.length > 0} fallback={props.text}>
      <Highlight text={props.text} query={[...words]} ignoreCase matchAll exactMatch />
    </Show>
  )
}

export type MarkdownCodeBlock = {
  readonly code: string
  readonly language: string
}

type MarkdownCodeBlockMatch = {
  readonly render: ReadonlySet<string>
  readonly actions: ReadonlySet<string>
}

export type MarkdownCodeAction = {
  readonly icon: string
  readonly title: string
  run(block: MarkdownCodeBlock): void
}

export type MarkdownCodeBlocks = {
  readonly current: () => MarkdownCodeBlockMatch
  readonly render: (target: HTMLElement, block: MarkdownCodeBlock, fallback: () => void) => (() => void) | undefined
  readonly actions: (language: string) => readonly MarkdownCodeAction[]
}

export type LoadedModule<Module> = {module?: Module}

export type LoadedMarkdownRenderer = LoadedModule<typeof import('./markdown-renderer.js')>

export type LoadedCodeViews = LoadedModule<typeof import('../tools/styled/code-diff-view.js')>

export function loadModule<Module>(
  loaded: LoadedModule<Module> | undefined,
  load: () => Promise<Module>,
): Promise<Module> {
  return load().then((module) => {
    if (loaded) loaded.module = module
    return module
  })
}

export function createModuleResource<Module>(
  loaded: LoadedModule<Module> | undefined,
  load: () => Promise<Module>,
): Resource<Module> {
  const [module] = createResource(() => loaded?.module ?? loadModule(loaded, load))
  return module
}

const MarkdownContext = createContext<{
  readonly openLocalFile?: OpenLocalFile
  readonly localFileExists?: LocalFileExists
  readonly codeBlocks?: MarkdownCodeBlocks
  readonly renderer: LoadedMarkdownRenderer
  readonly codeViews: LoadedCodeViews
}>()

export function MarkdownProvider(
  props: ParentProps<{
    openLocalFile?: OpenLocalFile
    localFileExists?: LocalFileExists
    codeBlocks?: MarkdownCodeBlocks | false
  }>,
): JSX.Element {
  const parent = useMarkdown()
  const renderer: LoadedMarkdownRenderer = parent?.renderer ?? {}
  const codeViews: LoadedCodeViews = parent?.codeViews ?? {}
  return (
    <MarkdownContext.Provider
      value={{
        renderer,
        codeViews,
        get openLocalFile() {
          return props.openLocalFile
        },
        get localFileExists() {
          return props.localFileExists ?? parent?.localFileExists
        },
        get codeBlocks() {
          if (props.codeBlocks === false) return undefined
          return props.codeBlocks ?? parent?.codeBlocks
        },
      }}
    >
      {props.children}
    </MarkdownContext.Provider>
  )
}

export const useMarkdown = () => useContext(MarkdownContext)
