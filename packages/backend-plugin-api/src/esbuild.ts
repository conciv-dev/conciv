import type {UnpluginInstance} from 'unplugin'
import {experimental as builder, type ExperimentalOptions} from './builder.js'

export const experimental: UnpluginInstance<ExperimentalOptions | undefined>['esbuild'] = builder.esbuild

export type {ExperimentalOptions}
