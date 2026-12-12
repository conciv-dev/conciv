// @vitest-environment node
import {fileURLToPath} from 'node:url'
import {snapshotApiPerEntry} from 'tsnapi/vitest'
import {describe} from 'vitest'

describe('the public API', () => {
  snapshotApiPerEntry(fileURLToPath(new URL('../..', import.meta.url)))
})
