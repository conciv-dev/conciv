export type Typography = {
  readonly family: string | null
  readonly weight: number | null
  readonly size: number | null
  readonly lineHeight: number | null
  readonly letterSpacing: number | null
  readonly capHeight: number | null
  readonly baseline: number | null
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

export type TextRun = {readonly content: string | null; readonly typography: Typography; readonly case: TextCase}
