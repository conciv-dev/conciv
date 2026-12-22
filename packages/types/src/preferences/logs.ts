import {LogSettingsSchema} from '../config-types.js'
import {preference} from './preference.js'

export const LOG_PREFERENCES = {
  logLevel: preference(LogSettingsSchema.shape.logLevel, undefined),
  logRedact: preference(LogSettingsSchema.shape.logRedact, undefined),
}
