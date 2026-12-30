import type {Revision} from './mapping.js'
import type {Measurement} from '../page/measurement.js'

export type Recorded =
  | {readonly state: 'read'; readonly run: Revision; readonly said: Measurement}
  | {readonly state: 'reclaimed'; readonly run: Revision; readonly at: number}
