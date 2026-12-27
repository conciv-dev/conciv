import {z} from 'zod'
import {preference} from './preference.js'

export const AGENT_PREFERENCES = {
  inspectable: preference(z.boolean(), false),
}
