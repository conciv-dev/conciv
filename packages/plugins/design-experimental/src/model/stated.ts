import type {Components, Surface} from './paint.js'
import type {Ref} from './ref.js'

export type Agreement = 'agrees' | 'differs' | 'unstated'

export type Read = 'declared' | 'measured'

export type Spacing = {
  readonly inside: number
  readonly around: number
  readonly contained: boolean
}

export type Words = {
  readonly design: string
  readonly page: string | null
  readonly folded: boolean
}

export type Stated = {
  readonly design: Ref
  readonly page: Ref
  readonly channel: 'position' | 'length' | 'angle' | 'area' | 'color' | 'text'
  readonly property: string
  readonly spacing: {readonly design: Spacing; readonly page: Spacing} | null
  readonly inset: {readonly design: Spacing; readonly page: Spacing} | null
  readonly size: {readonly design: number; readonly page: number; readonly read: Read} | null
  readonly share: {readonly design: number; readonly page: number} | null
  readonly separation: {readonly design: number; readonly page: number; readonly apart: number} | null
  readonly paint: {
    readonly design: Components
    readonly page: string
    readonly surface: Surface
    readonly variable: string | null
  } | null
  readonly words: Words | null
}

export type StatedTree = {readonly byPage: Readonly<Record<string, Readonly<Record<string, Stated>>>>}
