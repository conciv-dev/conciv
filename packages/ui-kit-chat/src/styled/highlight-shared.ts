import type {HastElement} from '@conciv/solid-streamdown'

export const HIGHLIGHT_LANGUAGES = [
  'typescript',
  'tsx',
  'javascript',
  'jsx',
  'json',
  'css',
  'html',
  'markdown',
  'scss',
  'yaml',
  'diff',
  'sql',
  'python',
  'go',
  'rust',
  'shellscript',
] as const

export type HighlightLanguage = (typeof HIGHLIGHT_LANGUAGES)[number]

export type HighlightRequestMessage = {type: 'highlight'; id: string; code: string; lang: HighlightLanguage}

export type HighlightResultMessage = {type: 'result'; id: string; pre: HastElement | null}

export type WorkerToMainMessage = HighlightResultMessage

export type MainToWorkerMessage = HighlightRequestMessage
