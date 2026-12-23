import {existsSync, writeFileSync} from 'node:fs'
import {join} from 'node:path'
import {describe, expect, it} from 'vitest'
import {designFolder, emptyStoreFolder} from '../../scripts/store-folder.js'

describe('where a design script keeps the store of a run', () => {
  const KIND = 'unit-store-folder'

  const PAIR = '/pricing-02@1440'

  const ANOTHER_PAIR = '/pricing-01@375'

  const LEFTOVER = 'left-by-the-run-before.txt'

  const SOMETHING = 'bytes a previous run wrote'

  it('answers one folder per name a person can type, empties it so the run that follows settles afresh, and leaves the folders of other names alone', () => {
    const first = emptyStoreFolder({of: KIND, named: PAIR})
    const beside = emptyStoreFolder({of: KIND, named: ANOTHER_PAIR})

    expect(
      first,
      'the folder is named after the pair it holds and sits under the folder this kind of run keeps, so the path the run prints is one a reader can type back',
    ).toBe(join(designFolder(KIND), 'pricing-02@1440'))
    expect(beside, 'a second pair is a second folder, not a second run of the first').not.toBe(first)

    writeFileSync(join(first, LEFTOVER), SOMETHING)
    writeFileSync(join(beside, LEFTOVER), SOMETHING)

    const again = emptyStoreFolder({of: KIND, named: PAIR})

    expect(again, 'the same pair answers the same folder, so the folders do not multiply with the runs').toBe(first)
    expect(
      existsSync(join(again, LEFTOVER)),
      'what the run before left is gone, so a settled pairing is never read back as this run',
    ).toBe(false)
    expect(existsSync(join(beside, LEFTOVER)), 'emptying one pair leaves every other pair where it was').toBe(true)
  })
})
