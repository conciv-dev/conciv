import {unplugin} from './index.js'
import type {UnpluginInstance} from 'unplugin'
import type {ConcivConfig} from '@conciv/types/config-types'

const plugin: UnpluginInstance<ConcivConfig | undefined>['esbuild'] = unplugin.esbuild

export default plugin
export type {ConcivConfig}
