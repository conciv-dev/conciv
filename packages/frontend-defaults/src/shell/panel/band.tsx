import {createMemo, untrack, type JSX} from 'solid-js'
import {createSpring} from '@solid-primitives/spring'
import {prefersReducedMotion} from '@conciv/ui-kit-system'
import type {TriggerEdge} from '../launcher/geometry.js'
import type {Box} from '../launcher/layout.js'
import type {PullBend} from '../launcher/place/place.drag.js'
import {bandMap, type Bend} from './bend.js'

type BandPart = 'panel' | 'foot'
export type Band = {follow: (pull: PullBend | null) => void; shown: (edge: TriggerEdge | null) => Bend | null}

const SHOWN_DEPTH = 0.5
const BAND_SPRING = {stiffness: 0.12, damping: 0.4}
const bandId = (part: BandPart) => `conciv-${part}-band`

export function createBand(): Band {
  const [value, setValue] = createSpring({depth: 0, peak: 0}, BAND_SPRING)
  return {
    follow: (pull) => {
      const {depth, peak} = pull ?? {depth: 0, peak: untrack(value).peak}
      void setValue({depth, peak}, {hard: pull !== null || prefersReducedMotion()})
    },
    shown: (edge) => {
      const {depth, peak} = value()
      return edge && Math.abs(depth) > SHOWN_DEPTH ? {edge, depth, peak} : null
    },
  }
}

export function bandFilter(part: BandPart): string {
  return `url(#${bandId(part)})`
}

export function BandFilter(props: {part: BandPart; bend: Bend; box: Box; drawer: Box; reach: number}): JSX.Element {
  const map = createMemo(() => bandMap(props))
  const href = createMemo(() => map().href)
  const channel = (axis: 'x' | 'y') => (map().across === axis ? 'R' : 'B')
  return (
    <svg class="absolute size-0 overflow-hidden pointer-events-none" aria-hidden="true">
      <filter
        id={bandId(props.part)}
        filterUnits="userSpaceOnUse"
        primitiveUnits="userSpaceOnUse"
        color-interpolation-filters="sRGB"
        {...map().region}
      >
        <feImage href={href()} preserveAspectRatio="none" {...map().region} result="ramp" />
        <feDisplacementMap
          in="SourceGraphic"
          in2="ramp"
          scale={2 * props.bend.depth}
          xChannelSelector={channel('x')}
          yChannelSelector={channel('y')}
        />
      </filter>
    </svg>
  )
}
