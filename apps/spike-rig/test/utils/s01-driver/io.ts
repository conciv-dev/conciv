import type {CliIo} from '../../../src/s01/driver/cli.js'

export function silentIo(): CliIo {
  return {out: () => undefined, err: () => undefined}
}

export type CapturedIo = {io: CliIo; out: () => string; err: () => string}

export function capturedIo(): CapturedIo {
  const out: string[] = []
  const err: string[] = []
  return {
    io: {out: (text) => out.push(text), err: (text) => err.push(text)},
    out: () => out.join(''),
    err: () => err.join(''),
  }
}
