import type {Revision} from './mapping.js'
import type {AssetProducer} from './shot.js'
import type {AssetRole} from './row.js'

export type BytesRead =
  | {readonly state: 'read'; readonly ref: ImageRef; readonly bytes: Uint8Array}
  | {readonly state: 'unread'; readonly digest: string; readonly why: string; readonly reclaimed: number | null}

export type ImageRef = {
  readonly digest: string
  readonly bytes: number
  readonly width: number
  readonly height: number
}

export type ImageFormat = 'png' | 'svg'

export type KeptImage = ImageRef & {readonly path: string}

export type AssetName = {readonly producer: AssetProducer} & (
  | {
      readonly of: 'run'
      readonly role: AssetRole
      readonly run: Revision
      readonly region: string
      readonly picturedNode: string | null
    }
  | {
      readonly of: 'export'
      readonly role: AssetRole
      readonly file: string
      readonly node: string
      readonly render: string
      readonly scale: number
    }
)
