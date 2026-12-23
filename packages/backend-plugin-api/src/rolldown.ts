import type {UnpluginInstance} from 'unplugin'
import {experimental as builder, type ExperimentalOptions} from './builder.js'

export const experimental: UnpluginInstance<ExperimentalOptions | undefined>['rolldown'] = builder.rolldown

export type {ExperimentalOptions}
