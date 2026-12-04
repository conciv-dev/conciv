import type {Buttons, Saved} from './devtools-flight-machine.js'
import type {ButtonsRecord} from './rpc.js'

export type Seen = {readonly revision: number; readonly sent: number}

export type Arrival = {readonly record: ButtonsRecord; readonly own: boolean; readonly write: number}

export function admitRecord(seen: Seen, arrival: Arrival): [readonly Buttons<Saved>[], Seen] {
  const {record, own, write} = arrival
  const stale = record.revision <= seen.revision || (own && write < seen.sent)
  return [stale ? [] : [record.buttons], {...seen, revision: Math.max(seen.revision, record.revision)}]
}
