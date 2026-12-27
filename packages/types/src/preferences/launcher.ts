import {z} from 'zod'
import {preference} from './preference.js'

const LauncherChoiceSchema = z.enum(['mascot', 'native', 'hidden'])

export type LauncherChoice = z.infer<typeof LauncherChoiceSchema>

export const LAUNCHER_PREFERENCES = {
  launcher: preference(LauncherChoiceSchema, 'mascot'),
  openOnLoad: preference(z.boolean(), false),
}
