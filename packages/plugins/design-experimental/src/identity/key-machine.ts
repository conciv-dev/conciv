import type {Machine} from '../model/machine.js'
import type {KeyedFile, Opening} from '../model/opening.js'
import type {Hashed} from '../model/tree.js'

export type KeyInput = Hashed & {readonly before: KeyedFile | null; readonly after: readonly Opening[]}

export type Reminted = {readonly opening: number; readonly copied: string; readonly minted: string}

export type KeyOutput = Hashed & {
  readonly keys: Readonly<Record<number, string>>
  readonly reminted: readonly Reminted[]
}

export type KeyMachine = Machine<KeyInput, KeyOutput>
