import {defersToTheSystem, stackFamilies, type Drawn} from '../hints/typeface.js'

type View = Window & typeof globalThis

export type FaceProbe = (stack: string | undefined) => Drawn

const SAMPLE = 'mmmmmmmmmmlliWOA0123'

const PROBE_SIZE = '72px'

const BASELINES: readonly string[] = ['monospace', 'serif', 'sans-serif']

const NO_CANVAS = 'this document gave the reader no canvas to measure a face on, so which face drew here was never read'

const NO_STACK = 'the page names no font-family here, so which face drew here was never read'

const QUOTES = /["']/gu

const quoted = (family: string): string => `"${family.replaceAll(QUOTES, '')}"`

const spelledAs = (family: string): string => family.replaceAll(QUOTES, '').trim().toLowerCase()

const named = (family: string): string => (defersToTheSystem(family) ? family : quoted(family))

const stillArriving = (family: string): string =>
  `this document declares a face for ${family} that it has not finished loading, so which face drew here is not settled and no face is named as absent: a width measured now would read a face that is on its way as one that is not there`

const measureWidth = (input: {readonly context: CanvasRenderingContext2D; readonly font: string}): number => {
  input.context.font = input.font
  return input.context.measureText(SAMPLE).width
}

const canSupply = (input: {
  readonly context: CanvasRenderingContext2D
  readonly family: string
  readonly baselines: readonly number[]
}): boolean =>
  BASELINES.some(
    (generic, at) =>
      measureWidth({context: input.context, font: `${PROBE_SIZE} ${named(input.family)}, ${generic}`}) !==
      input.baselines[at],
  )

export const createFaceProbe = (view: View): FaceProbe => {
  const context = view.document.createElement('canvas').getContext('2d')
  if (context === null) return () => ({drew: 'unread', why: NO_CANVAS})
  const baselines = BASELINES.map((generic) => measureWidth({context, font: `${PROBE_SIZE} ${generic}`}))
  const held = new Map<string, Drawn>()
  const declaredFaces = (family: string): readonly FontFace[] => {
    try {
      return [...view.document.fonts].filter((face) => spelledAs(face.family) === spelledAs(family))
    } catch {
      return []
    }
  }
  const arriving = (family: string): boolean => declaredFaces(family).some((face) => face.status === 'loading')
  const declared = (family: string): boolean => declaredFaces(family).some((face) => face.status !== 'error')
  const supplies = (family: string): boolean => declared(family) || canSupply({context, family, baselines})
  const read = (stack: string): Drawn => {
    const asked = stackFamilies(stack)
    const absent = asked.filter((family) => !defersToTheSystem(family) && !arriving(family) && !supplies(family))
    for (const family of asked) {
      if (defersToTheSystem(family)) {
        if (supplies(family)) return {drew: 'deferred', to: family, absent}
        continue
      }
      if (arriving(family)) return {drew: 'unread', why: stillArriving(family)}
      if (!absent.includes(family)) return {drew: 'family', family, absent}
    }
    return {drew: 'default', absent}
  }
  return (stack) => {
    const written = (stack ?? '').trim()
    if (written === '') return {drew: 'unread', why: NO_STACK}
    const seen = held.get(written)
    if (seen !== undefined) return seen
    const drawn = read(written)
    held.set(written, drawn)
    return drawn
  }
}
