export type Typography = {
  readonly family: string
  readonly weight: number
  readonly size: number
  readonly lineHeight: number
  readonly letterSpacing: number
  readonly capHeight: number
  readonly baseline: number
}

export type TextCase = 'original' | 'upper' | 'lower' | 'title' | 'small-caps'

const TEXT_CASES: Readonly<Record<string, TextCase>> = {
  upper: 'upper',
  uppercase: 'upper',
  lower: 'lower',
  lowercase: 'lower',
  title: 'title',
  capitalize: 'title',
  small_caps: 'small-caps',
  'small-caps': 'small-caps',
  small_caps_forced: 'small-caps',
  original: 'original',
  none: 'original',
}

export const readTextCase = (word: string | null | undefined): TextCase =>
  TEXT_CASES[(word ?? '').trim().toLowerCase()] ?? 'original'

export type TextRun = {readonly content: string; readonly typography: Typography; readonly case: TextCase}
