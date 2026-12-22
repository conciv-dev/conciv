import {z} from 'zod'
import {DEFAULT_SKIN_NAME, isSkinName, type SkinName} from '../skins.js'
import {preference} from './preference.js'

const SkinSchema = z.custom<SkinName>((value) => typeof value === 'string' && isSkinName(value))

export const APPEARANCE_PREFERENCES = {
  colorScheme: preference(z.enum(['page', 'light', 'dark']), 'page'),
  skin: preference(SkinSchema, DEFAULT_SKIN_NAME),
}
