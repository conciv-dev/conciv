import type {AuthoredForm} from './dialect.js'

export type Specificity = readonly [number, number, number]

export type Declaration = {
  readonly property: string
  readonly value: string
  readonly authored: AuthoredForm
  readonly specificity: Specificity
  readonly important?: boolean
  readonly order: number
  readonly sheet?: string
  readonly selector?: string
}

export type ContainerContext = {readonly name: string | null; readonly type: 'normal' | 'inline-size' | 'size'}
