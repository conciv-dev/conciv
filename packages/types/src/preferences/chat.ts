import {z} from 'zod'
import {preference} from './preference.js'

export const CHAT_PREFERENCES = {
  chatWidth: preference(z.enum(['full', 'wide', 'centered', 'focused']), 'full'),
}
