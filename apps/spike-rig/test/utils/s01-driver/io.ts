import type {CliIo} from '../../../src/s01/driver/cli.js'

export function silentIo(): CliIo {
  return {out: () => undefined, err: () => undefined}
}
