import type {Props} from './nodes.js'

export type Opening = {
  readonly tag: string
  readonly text: string
  readonly line: number
  readonly column: number
  readonly declared: string | null
  readonly props: Props
}

export type KeyedOpening = {readonly key: string; readonly tag: string; readonly text: string; readonly props: Props}

export type KeyedFile = {readonly file: string; readonly openings: Readonly<Record<number, KeyedOpening>>}
