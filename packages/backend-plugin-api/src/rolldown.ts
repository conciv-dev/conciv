import {experimental as builder, experimentalExports, type ExperimentalOptions} from './builder.js'

export function experimental(options?: ExperimentalOptions) {
  return [builder.rolldown(options), experimentalExports(options)]
}

export type {ExperimentalOptions}
