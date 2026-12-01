import {createHighlighterCore, type HighlighterCore, type LanguageInput} from 'shiki/core'
import {createJavaScriptRawEngine, createJavaScriptRegexEngine} from 'shiki/engine/javascript'
import {memoize, once} from 'es-toolkit'
import type {HastElement} from '@conciv/solid-streamdown'
import {
  HIGHLIGHT_LANGUAGES,
  type HighlightLanguage,
  type MainToWorkerMessage,
  type WorkerToMainMessage,
} from './highlight-shared.js'
import {CODE_THEME_NAME, concivCodeTheme} from '../theme/code-theme-tokens.js'

type Grammar = {engine: 'precompiled' | 'regex'; load: LanguageInput}

const GRAMMARS: Record<HighlightLanguage, Grammar> = {
  typescript: {engine: 'precompiled', load: () => import('@shikijs/langs-precompiled/typescript')},
  tsx: {engine: 'precompiled', load: () => import('@shikijs/langs-precompiled/tsx')},
  javascript: {engine: 'precompiled', load: () => import('@shikijs/langs-precompiled/javascript')},
  jsx: {engine: 'precompiled', load: () => import('@shikijs/langs-precompiled/jsx')},
  json: {engine: 'precompiled', load: () => import('@shikijs/langs-precompiled/json')},
  css: {engine: 'precompiled', load: () => import('@shikijs/langs-precompiled/css')},
  html: {engine: 'precompiled', load: () => import('@shikijs/langs-precompiled/html')},
  markdown: {engine: 'precompiled', load: () => import('@shikijs/langs-precompiled/markdown')},
  scss: {engine: 'precompiled', load: () => import('@shikijs/langs-precompiled/scss')},
  yaml: {engine: 'precompiled', load: () => import('@shikijs/langs-precompiled/yaml')},
  diff: {engine: 'precompiled', load: () => import('@shikijs/langs-precompiled/diff')},
  sql: {engine: 'precompiled', load: () => import('@shikijs/langs-precompiled/sql')},
  python: {engine: 'precompiled', load: () => import('@shikijs/langs-precompiled/python')},
  go: {engine: 'precompiled', load: () => import('@shikijs/langs-precompiled/go')},
  rust: {engine: 'precompiled', load: () => import('@shikijs/langs-precompiled/rust')},
  shellscript: {engine: 'regex', load: () => import('shiki/langs/bash.mjs')},
}

async function grammarFor(language: string): Promise<Grammar | undefined> {
  const builtIn = HIGHLIGHT_LANGUAGES.find((id) => id === language)
  if (builtIn !== undefined) return GRAMMARS[builtIn]
  const {bundledLanguages} = await import('shiki/langs')
  const bundled = Object.entries(bundledLanguages).find(([id]) => id === language)?.[1]
  return bundled === undefined ? undefined : {engine: 'regex', load: bundled}
}

function post(message: WorkerToMainMessage): void {
  postMessage(message)
}

function highlightedPre(highlighter: HighlighterCore, message: MainToWorkerMessage): HastElement | null {
  const root = highlighter.codeToHast(message.code, {lang: message.lang, theme: CODE_THEME_NAME})
  const pre = root.children[0]
  return pre?.type === 'element' ? pre : null
}

function startHighlightWorker(): void {
  const engines = {
    precompiled: once(() =>
      createHighlighterCore({themes: [concivCodeTheme()], langs: [], engine: createJavaScriptRawEngine()}),
    ),
    regex: once(() =>
      createHighlighterCore({themes: [concivCodeTheme()], langs: [], engine: createJavaScriptRegexEngine()}),
    ),
  }
  const highlighterFor = memoize(async (language: string) => {
    const grammar = await grammarFor(language)
    if (grammar === undefined) return undefined
    const highlighter = await engines[grammar.engine]()
    await highlighter.loadLanguage(grammar.load)
    return highlighter
  })

  self.addEventListener('message', (event: MessageEvent<MainToWorkerMessage>) => {
    const message = event.data
    void highlighterFor(message.lang)
      .then((highlighter) => (highlighter === undefined ? null : highlightedPre(highlighter, message)))
      .catch(() => null)
      .then((pre) => post({type: 'result', id: message.id, pre}))
  })
}

startHighlightWorker()
