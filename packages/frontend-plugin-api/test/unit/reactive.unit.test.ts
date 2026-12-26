// @vitest-environment happy-dom
import {createRenderEffect, createRoot, createSignal, getOwner, onCleanup, runWithOwner} from 'solid-js'
import {describe, expect, it} from 'vitest'
import {createKeyed} from '../../src/reactive.js'

describe('reactive helpers and scope', () => {
  it('createKeyed runs once per value, ends each run before the next, and runs otherwise while there is no value', () => {
    const seen: string[] = []
    const [tab, setTab] = createSignal<string | undefined>('files')
    const end = createRoot((dispose) => {
      createKeyed(
        tab,
        (value) => {
          seen.push(`start ${value}`)
          onCleanup(() => seen.push(`end ${value}`))
        },
        {otherwise: () => onCleanup(() => seen.push('end no tab'))},
      )
      return dispose
    })

    expect(seen).toEqual(['start files'])

    setTab('search')
    expect(seen).toEqual(['start files', 'end files', 'start search'])

    setTab(undefined)
    expect(seen).toEqual(['start files', 'end files', 'start search', 'end search'])

    end()
    expect(seen).toEqual(['start files', 'end files', 'start search', 'end search', 'end no tab'])
  })

  it('a keyed run runs every cleanup it holds, whichever of them throws and whenever it was registered, including one a child of the run appends while the run is already ending and one a cleanup of the run itself appends while the run is running its own', () => {
    const seen: string[] = []
    const end = createRoot((dispose) => {
      createKeyed(
        () => 'files',
        () => {
          const run = getOwner()
          onCleanup(() => seen.push('first'))
          onCleanup(() => {
            seen.push('second')
            throw new Error('the second cleanup throws')
          })
          onCleanup(() => {
            seen.push('third')
            runWithOwner(run, () =>
              onCleanup(() => {
                seen.push('appended')
                throw new Error('the appended cleanup throws')
              }),
            )
          })
          createRenderEffect(() => {
            onCleanup(() =>
              runWithOwner(run, () =>
                onCleanup(() => {
                  seen.push('late')
                  throw new Error('the late cleanup throws')
                }),
              ),
            )
          })
        },
      )
      return dispose
    })

    expect(() => end()).not.toThrow()
    expect(seen).toEqual(['late', 'third', 'appended', 'second', 'first'])
  })
})
