import type {Revision} from './mapping.js'
import type {AssetRole} from './row.js'

export type ImageRef = {
  readonly digest: string
  readonly bytes: number
  readonly width: number
  readonly height: number
}

export type AssetName =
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
