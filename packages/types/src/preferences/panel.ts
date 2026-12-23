import {z} from 'zod'
import {preference} from './preference.js'

export const PANEL_PREFERENCES = {
  closeOnOutsideClick: preference(z.boolean(), false),
}
