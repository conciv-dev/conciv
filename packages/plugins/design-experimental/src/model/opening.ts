import type {Props, Source} from './nodes.js'

export type Opening = {
  readonly tag: string
  readonly text: string
  readonly line: number
  readonly column: number
  readonly declared: string | null
  readonly props: Props
  readonly source: Source | null
}

export type KeyedOpening = {
  readonly key: string
  readonly tag: string
  readonly text: string
  readonly props: Props
  readonly source: Source | null
}

export type KeyedFile = {readonly file: string; readonly openings: Readonly<Record<number, KeyedOpening>>}

const ELEMENT = /^[a-z]/u

export const readOpenedComponent = (tag: string): string | null => (ELEMENT.test(tag) ? null : tag)
