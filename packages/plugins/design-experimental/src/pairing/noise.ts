const SPIN = 127.1

const SKEW = 43_758.5453

const PAIR = 2

export const SAMPLES = 4000

const readNoise = (index: number): number => {
  const mixed = Math.sin((index + 1) * SPIN) * SKEW
  return mixed - Math.floor(mixed)
}

export const drawPairs = <Item>(left: readonly Item[], right: readonly Item[]): readonly (readonly [Item, Item])[] => {
  if (left.length === 0 || right.length === 0) return []
  const drawn: (readonly [Item, Item])[] = []
  for (let draw = 0; draw < SAMPLES; draw += 1) {
    const one = left[Math.floor(readNoise(draw * PAIR) * left.length)]
    const other = right[Math.floor(readNoise(draw * PAIR + 1) * right.length)]
    if (one === undefined || other === undefined) continue
    drawn.push([one, other])
  }
  return drawn
}
