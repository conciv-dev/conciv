import {readFileSync} from 'node:fs'
import {CaptureSchema, type Capture} from '@conciv/grab/capture'
import type {CaptureProvider, CaptureRequest} from '../../src/variant.js'

export const SHOP_CAPTURE: Capture = CaptureSchema.parse(
  JSON.parse(readFileSync(new URL('../fixtures/captures/shop-home.json', import.meta.url), 'utf8')),
)

export type RecordingProvider = {provider: CaptureProvider; requests: CaptureRequest[]}

export function recordingProvider(answers: readonly (Capture | undefined)[]): RecordingProvider {
  const requests: CaptureRequest[] = []
  return {
    requests,
    provider: (request) => {
      requests.push(request)
      return Promise.resolve(answers[requests.length - 1])
    },
  }
}
