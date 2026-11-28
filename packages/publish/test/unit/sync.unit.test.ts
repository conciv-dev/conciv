import {describe, expect, test} from 'vitest'
import {findUnpublished} from '../../src/sync.ts'

describe('the unpublished versions check', () => {
  test('names a package npm has without this version, and skips one npm has it for or does not have at all', () => {
    const records = new Map([
      ['@conciv/app', {exists: true, versions: ['0.0.23']}],
      ['@conciv/cli', {exists: true, versions: ['0.0.23', '0.0.24']}],
      ['@conciv/plugin-new', {exists: false, versions: []}],
    ])

    expect(
      findUnpublished(
        [
          {name: '@conciv/app', version: '0.0.24'},
          {name: '@conciv/cli', version: '0.0.24'},
          {name: '@conciv/plugin-new', version: '0.0.24'},
        ],
        records,
      ),
    ).toEqual([{name: '@conciv/app', version: '0.0.24'}])
  })
})
