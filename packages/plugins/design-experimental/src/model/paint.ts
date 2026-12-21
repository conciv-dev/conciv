export const CHANNEL_MAX = 255

export type Surface = 'flat' | 'text-or-edge'

export type Components = {readonly r: number; readonly g: number; readonly b: number; readonly a?: number}

export type Color = {
  readonly r: number
  readonly g: number
  readonly b: number
  readonly a: number
  readonly token: string | null
}

export type FomPaintStop = {readonly color: Color; readonly at: number}

export type FomPaint =
  | {readonly layer: 'solid'; readonly color: Color}
  | {readonly layer: 'gradient'; readonly angle: number; readonly stops: readonly FomPaintStop[]}
  | {
      readonly layer: 'image'
      readonly source: string
      readonly fit: 'cover' | 'contain' | 'none'
      readonly repeat: boolean
    }
