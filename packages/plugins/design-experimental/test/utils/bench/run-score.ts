export type Stood = {
  readonly matched: number
  readonly tentative: number
  readonly lost: number
  readonly orphan: number
}

export type Verdicted = {
  readonly honoured: number
  readonly violated: number
  readonly advisory: number
  readonly absent: number
}

export type Reach = {
  readonly unserved: number
  readonly unreached: number
  readonly unread: number
  readonly unexpressible: number
  readonly advisory: number
  readonly absent: number
}

export type RunScore = {
  readonly decided: number | null
  readonly agreed: number | null
  readonly key: number | null
  readonly reach: Reach
}

const NOTHING = 0

const rate = (part: number, whole: number): number | null => (whole === NOTHING ? null : part / whole)

const joined = (decided: number | null, agreed: number | null): number | null =>
  decided === null || agreed === null ? null : decided * agreed

export const readRunScore = (input: {
  readonly stood: Stood
  readonly verdicted: Verdicted
  readonly reach: Omit<Reach, 'advisory' | 'absent'>
}): RunScore => {
  const {stood, verdicted} = input
  const decided = rate(stood.matched, stood.matched + stood.tentative + stood.lost + stood.orphan)
  const agreed = rate(verdicted.honoured, verdicted.honoured + verdicted.violated)
  return {
    decided,
    agreed,
    key: joined(decided, agreed),
    reach: {...input.reach, advisory: verdicted.advisory, absent: verdicted.absent},
  }
}

export const sameReach = (one: Reach, other: Reach): boolean =>
  one.unserved === other.unserved &&
  one.unreached === other.unreached &&
  one.unread === other.unread &&
  one.unexpressible === other.unexpressible

const DECIMALS = 4

const UNSCORED = 'unscored'

export const writtenRate = (value: number | null): string => (value === null ? UNSCORED : value.toFixed(DECIMALS))

export const writtenReach = (reach: Reach): string =>
  `unserved ${String(reach.unserved)} unreached ${String(reach.unreached)} unread ${String(reach.unread)} unexpressible ${String(reach.unexpressible)} advisory ${String(reach.advisory)} absent ${String(reach.absent)}`
