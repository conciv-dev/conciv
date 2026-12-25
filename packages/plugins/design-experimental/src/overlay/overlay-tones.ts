import type {OverlayLayer} from './overlay-rpc.js'

export type LayerTone = {
  readonly title: string
  readonly edge: string
  readonly line: string
  readonly fill: string
  readonly text: string
  readonly dot: string
  readonly dash: string
}

export const LAYER_TONES: Readonly<Record<OverlayLayer, LayerTone>> = {
  fom: {
    title: 'FOM · the design',
    edge: 'border-primary-edge',
    line: 'border-primary',
    fill: 'bg-primary-soft',
    text: 'color-primary',
    dot: 'bg-primary',
    dash: 'border-solid',
  },
  dom: {
    title: 'DOM · the page',
    edge: 'border-success-edge',
    line: 'border-success',
    fill: 'bg-success-soft',
    text: 'color-success',
    dot: 'bg-success',
    dash: 'border-solid',
  },
  cssom: {
    title: 'CSSOM · what painted it',
    edge: 'border-warning-edge',
    line: 'border-warning',
    fill: 'bg-warning-soft',
    text: 'color-warning',
    dot: 'bg-warning',
    dash: 'border-dotted',
  },
  com: {
    title: 'COM · the component',
    edge: 'border-error-edge',
    line: 'border-error',
    fill: 'bg-error-soft',
    text: 'color-error',
    dot: 'bg-error',
    dash: 'border-dashed',
  },
  src: {
    title: 'SRC · the source that wrote it',
    edge: 'border-base',
    line: 'border-strong',
    fill: 'bg-hover',
    text: 'color-muted',
    dot: 'bg-current color-muted',
    dash: 'border-dotted',
  },
}

export const GHOST_DASH = 'border-dashed'

export const REFUSED_EDGE = 'border-error'

export const REFUSED_DASH = 'border-dashed'

export const NO_FILL = 'bg-transparent'

export const LAYER_LABEL: Readonly<Record<OverlayLayer, string>> = {
  fom: 'FOM',
  dom: 'DOM',
  cssom: 'CSSOM',
  com: 'COM',
  src: 'SRC',
}
