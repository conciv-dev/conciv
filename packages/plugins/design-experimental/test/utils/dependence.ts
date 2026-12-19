const BINS = 8

const BASE = 2

export type Sample = {readonly one: number; readonly other: number; readonly truth: boolean}

export type Dependence = {
  readonly pairs: number
  readonly correlation: number
  readonly shared: number
  readonly truthOne: number
  readonly truthOther: number
  readonly gainOne: number
  readonly gainOther: number
  readonly disjoint: number
  readonly gainWhereMeeting: number
  readonly floor: number
}

const readCuts = (values: readonly number[]): readonly number[] => {
  const sorted = values.toSorted((first, second) => first - second)
  return Array.from({length: BINS - 1}, (_, at) => sorted[Math.floor(((at + 1) * sorted.length) / BINS)] ?? 0)
}

const readBin = (value: number, cuts: readonly number[]): number => cuts.filter((cut) => value > cut).length

const readMean = (values: readonly number[]): number =>
  values.length === 0 ? 0 : values.reduce((sum, value) => sum + value, 0) / values.length

const readCorrelation = (one: readonly number[], other: readonly number[]): number => {
  const meanOne = readMean(one)
  const meanOther = readMean(other)
  let covariance = 0
  let spreadOne = 0
  let spreadOther = 0
  for (const [at, value] of one.entries()) {
    const left = value - meanOne
    const right = (other[at] ?? 0) - meanOther
    covariance += left * right
    spreadOne += left * left
    spreadOther += right * right
  }
  const spread = Math.sqrt(spreadOne * spreadOther)
  return spread === 0 ? 0 : covariance / spread
}

const countBy = (values: readonly number[]): ReadonlyMap<number, number> => {
  const counted = new Map<number, number>()
  for (const value of values) counted.set(value, (counted.get(value) ?? 0) + 1)
  return counted
}

const readInformation = (one: readonly number[], other: readonly number[]): number => {
  const total = one.length
  if (total === 0) return 0
  const joint = new Map<string, number>()
  for (const [at, value] of one.entries()) {
    const key = `${value}:${other[at]}`
    joint.set(key, (joint.get(key) ?? 0) + 1)
  }
  let bits = 0
  for (const [valueOne, countOne] of countBy(one))
    for (const [valueOther, countOther] of countBy(other)) {
      const both = joint.get(`${valueOne}:${valueOther}`) ?? 0
      if (both === 0) continue
      bits += (both / total) * (Math.log((both * total) / (countOne * countOther)) / Math.log(BASE))
    }
  return bits
}

const readConditional = (input: {
  readonly one: readonly number[]
  readonly other: readonly number[]
  readonly given: readonly number[]
}): number => {
  const groups = new Map<number, number[]>()
  for (const [at, value] of input.given.entries()) {
    const members = groups.get(value)
    if (members) members.push(at)
    else groups.set(value, [at])
  }
  let bits = 0
  for (const members of groups.values()) {
    const one = members.map((at) => input.one[at] ?? 0)
    const other = members.map((at) => input.other[at] ?? 0)
    bits += (members.length / input.given.length) * readInformation(one, other)
  }
  return bits
}

const TRUE = 1

const FALSE = 0

const NOTHING = 0

const STEP = 1_103_515_245

const WRAP = 2 ** 31

const OFFSET = 12_345

const SHUFFLES = 5

const shuffled = (values: readonly number[], seed: number): readonly number[] => {
  const drawn = [...values]
  let state = seed
  for (let at = drawn.length - 1; at > 0; at -= 1) {
    state = (state * STEP + OFFSET) % WRAP
    const swap = state % (at + 1)
    const held = drawn[at] ?? 0
    drawn[at] = drawn[swap] ?? 0
    drawn[swap] = held
  }
  return drawn
}

const readGain = (samples: readonly Sample[]): number => {
  const cutsOne = readCuts(samples.map((sample) => sample.one))
  const cutsOther = readCuts(samples.map((sample) => sample.other))
  return readConditional({
    one: samples.map((sample) => readBin(sample.other, cutsOther)),
    other: samples.map((sample) => (sample.truth ? TRUE : FALSE)),
    given: samples.map((sample) => readBin(sample.one, cutsOne)),
  })
}

export const measureDependence = (samples: readonly Sample[]): Dependence => {
  const meeting = samples.filter((sample) => sample.other > NOTHING)
  const ones = samples.map((sample) => sample.one)
  const others = samples.map((sample) => sample.other)
  const cutsOne = readCuts(ones)
  const cutsOther = readCuts(others)
  const binnedOne = ones.map((value) => readBin(value, cutsOne))
  const binnedOther = others.map((value) => readBin(value, cutsOther))
  const truth = samples.map((sample) => (sample.truth ? TRUE : FALSE))
  return {
    pairs: samples.length,
    correlation: readCorrelation(ones, others),
    shared: readInformation(binnedOne, binnedOther),
    truthOne: readInformation(binnedOne, truth),
    truthOther: readInformation(binnedOther, truth),
    gainOne: readConditional({one: binnedOne, other: truth, given: binnedOther}),
    gainOther: readConditional({one: binnedOther, other: truth, given: binnedOne}),
    disjoint: samples.length === 0 ? 0 : (samples.length - meeting.length) / samples.length,
    gainWhereMeeting: readGain(meeting),
    floor:
      Array.from({length: SHUFFLES}, (_, draw) =>
        readConditional({one: binnedOther, other: shuffled(truth, draw + 1), given: binnedOne}),
      ).reduce((sum, bits) => sum + bits, 0) / SHUFFLES,
  }
}
