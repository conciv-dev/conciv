import {preference} from './preference.js'
import {LogSettingsSchema} from '../config-types.js'

export const LOG_PREFERENCES = {
  logLevel: preference(LogSettingsSchema.shape.logLevel, undefined),
  logRedact: preference(LogSettingsSchema.shape.logRedact, undefined),
}
