import {z} from 'zod'
import {preference} from './preference.js'

const ShortcutCommandSchema = z.enum(['togglePanel', 'quickTerminal', 'quickNewPane', 'toggleMagnetic', 'stopTurn'])

export type ShortcutCommand = z.infer<typeof ShortcutCommandSchema>

const CommandShortcutsSchema = z.partialRecord(ShortcutCommandSchema, z.array(z.string()))

export type CommandShortcuts = z.infer<typeof CommandShortcutsSchema>

export const SHORTCUT_PREFERENCES = {
  commandShortcuts: preference(CommandShortcutsSchema, {}),
}

export function foldCommandShortcuts(
  layers: readonly {readonly commandShortcuts?: CommandShortcuts}[],
): CommandShortcuts {
  return Object.assign({}, ...layers.map((layer) => layer.commandShortcuts ?? {}))
}
