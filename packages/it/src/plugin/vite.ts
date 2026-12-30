import {unplugin} from '../plugin-instance.js'
import type concivPlugin from '@conciv/unplugin/vite'

const plugin: typeof concivPlugin = unplugin.vite

export default plugin
export type {ConcivConfig} from '@conciv/unplugin/vite'
