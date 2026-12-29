import {defersToTheSystem, stackFamilies, type Drawn} from '../hints/typeface.js'

type View = Window & typeof globalThis

export type FaceProbe = (stack: string | undefined) => Drawn

const SAMPLE = 'mmmmmmmmmmlliWOA0123'

const PROBE_SIZE = '72px'

const BASELINES: readonly string[] = ['monospace', 'serif', 'sans-serif']

const FAILED = 'error'

const DRAWN = 'loaded'

const NO_CANVAS = 'this document gave the reader no canvas to measure a face on, so which face drew here was never read'

const NO_STACK = 'the page names no font-family here, so which face drew here was never read'

const QUOTES = /["']/gu

const quoted = (family: string): string => `"${family.replaceAll(QUOTES, '')}"`

const plainly = (family: string): string => family.replaceAll(QUOTES, '').trim()

const spelledAs = (family: string): string => plainly(family).toLowerCase()

export const familiesLeftUndrawn = (input: {
  readonly drew: Iterable<FontFace>
  readonly asked: Iterable<FontFace>
}): readonly string[] => {
  const faces = Array.from(input.drew)
  const declared = new Set(faces.map((face) => spelledAs(face.family)))
  const failed = faces.filter((face) => face.status === FAILED).map((face) => plainly(face.family))
  const undeclared = Array.from(input.asked)
    .filter((face) => face.status === DRAWN && !declared.has(spelledAs(face.family)))
    .map((face) => plainly(face.family))
  return Array.from(new Set([...failed, ...undeclared]))
}

const named = (family: string): string => (defersToTheSystem(family) ? family : quoted(family))

const stillArriving = (family: string): string =>
  `this document declares a face for ${family} that it has not finished loading, so which face drew here is not settled and no face is named as absent: a width measured now would read a face that is on its way as one that is not there`

const notYetDrawn = (family: string): string =>
  `this document declares a face for ${family} and no face it declares has loaded, so nothing here has drawn it and these glyphs measure the width of the fallback: whether that face would draw once something asks for it is not established, and no face is named as absent`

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
  const resting = (family: string): boolean => declaredFaces(family).some((face) => face.status === 'unloaded')
  const arriving = (family: string): boolean => declaredFaces(family).some((face) => face.status === 'loading')
  const loaded = (family: string): boolean => declaredFaces(family).some((face) => face.status === 'loaded')
  const supplies = (family: string): boolean => loaded(family) || canSupply({context, family, baselines})
  const unsettled = (family: string): boolean => !supplies(family) && (arriving(family) || resting(family))
  const read = (stack: string): Drawn => {
    const asked = stackFamilies(stack)
    const absent = asked.filter((family) => !defersToTheSystem(family) && !unsettled(family) && !supplies(family))
    for (const family of asked) {
      if (defersToTheSystem(family)) {
        if (supplies(family)) return {drew: 'deferred', to: family, absent}
        continue
      }
      if (unsettled(family))
        return {drew: 'unread', why: arriving(family) ? stillArriving(family) : notYetDrawn(family)}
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
