import {buildPluginSheet} from '@internal/uno-preset/plugin-sheet'

console.log(await buildPluginSheet(import.meta.url))
