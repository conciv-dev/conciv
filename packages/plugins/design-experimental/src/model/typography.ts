export type Typography = {
  readonly family: string
  readonly weight: number
  readonly size: number
  readonly lineHeight: number
  readonly letterSpacing: number
  readonly capHeight: number
  readonly baseline: number
}

export type TextRun = {readonly content: string; readonly typography: Typography}
