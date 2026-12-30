// @vitest-environment node
import {describe} from 'vitest'
import {fileURLToPath} from 'node:url'
import {snapshotApiPerEntry} from 'tsnapi/vitest'

describe('the public API', () => {
  snapshotApiPerEntry(fileURLToPath(new URL('../..', import.meta.url)))
})
