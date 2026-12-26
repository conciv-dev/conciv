export type ReuseOutput =
  | {readonly state: 'current'; readonly version: string}
  | {readonly state: 'moved'; readonly why: readonly string[]}
  | {readonly state: 'settled-otherwise'; readonly why: readonly string[]}
  | {readonly state: 'unvouched'; readonly why: readonly string[]}

export type SettledBy = {
  readonly version: string | null
  readonly commit: string | null
  readonly dirty: boolean | null
  readonly unread: string | null
}
