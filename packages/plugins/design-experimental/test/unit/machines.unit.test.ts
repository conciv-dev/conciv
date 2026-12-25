import {readFile, readdir} from 'node:fs/promises'
import {describe, expect, it} from 'vitest'
import type {SettledBy} from '../../src/model/code.js'
import {reuseMachine} from '../../src/store/code-machine.js'

describe('the machines', () => {
  it('keeps every machine free of effect and of services', async () => {
    const machineSources = async (root: URL) => {
      const folders = await readdir(root, {withFileTypes: true})
      const nested = folders
        .filter((entry) => entry.isDirectory())
        .map(async (entry) => {
          const folder = new URL(`${entry.name}/`, root)
          const files = (await readdir(folder)).filter((file) => file.endsWith('-machine.ts'))
          return Promise.all(files.map(async (file) => ({file, text: await readFile(new URL(file, folder), 'utf8')})))
        })
      return (await Promise.all(nested)).flat()
    }
    const sources = await machineSources(new URL('../../src/', import.meta.url))
    const importing = sources.filter(({text}) => text.includes("from 'effect'") || text.includes('../services/'))
    expect(importing).toEqual([])
  })
})

describe('whether a stored pairing may be served as the answer to a call made now', () => {
  const REVISION = '23'

  const asked = (stored: SettledBy, running: SettledBy) =>
    reuseMachine({hash: REVISION, revision: REVISION, stored, running}, null)

  const SETTLED_BY: SettledBy = {version: '1.4.0', commit: 'cafe1', dirty: false, unread: null}

  const INSTALLED: SettledBy = {
    version: '1.4.0',
    commit: null,
    dirty: null,
    unread: 'no commit in the repository this plugin sits in names its own files',
  }

  it('serves what this code settled, re-pairs what another version or another commit settled, and serves a working copy that cannot vouch for itself while saying so', () => {
    expect(asked(SETTLED_BY, SETTLED_BY)).toEqual({hash: REVISION, state: 'current', version: '1.4.0'})
    expect(
      asked(INSTALLED, INSTALLED),
      'an installed copy has no checkout and nothing to be dirty, so its version is the whole of what names its code',
    ).toEqual({hash: REVISION, state: 'current', version: '1.4.0'})

    const released = asked({...SETTLED_BY, version: '1.3.0'}, SETTLED_BY)
    expect(released.state, 'the plugin that settled it is not the plugin running, which is what an install sees').toBe(
      'moved',
    )
    expect(released.state === 'moved' ? released.why : []).toEqual([
      `the pairing at revision ${REVISION} was settled by version 1.3.0 of this plugin and this call runs version 1.4.0`,
    ])

    const merged = asked({...SETTLED_BY, commit: 'beef2'}, SETTLED_BY)
    expect(
      merged.state,
      'a version stands still between commits, so in a checkout the commit that last touched this plugin is what moves',
    ).toBe('moved')

    const unnamed = asked({version: null, commit: null, dirty: null, unread: null}, SETTLED_BY)
    expect(unnamed.state, 'a run written before a run named its code names none, and re-pairing is what heals it').toBe(
      'moved',
    )

    const editing = asked({...SETTLED_BY, dirty: true}, {...SETTLED_BY, dirty: true})
    expect(
      editing.state,
      'a working copy proves neither that the code which settled the pairing is the code running nor that it is not, and refusing every reuse mid-edit would leave a person editing a page with no answer at all',
    ).toBe('unvouched')
    expect(editing.state === 'unvouched' ? editing.why.length : 0).toBe(2)
  })
})
