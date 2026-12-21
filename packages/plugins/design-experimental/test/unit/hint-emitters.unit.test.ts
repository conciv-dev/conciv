import {readFile, readdir} from 'node:fs/promises'
import {describe, expect, it} from 'vitest'
import {HINT_KINDS, type Hint} from '../../src/hints/hint.js'

describe('a hint kind nothing emits', () => {
  it('is named on the list of kinds not emitted yet, with a reason, and the list names no kind that is emitted', async () => {
    const notEmittedYet: Partial<Record<Hint['kind'], string>> = {
      bleed: 'no reader compares a design edge that runs past its frame to the page, so bleed never reports',
      control: 'no reader reads a control state (hover, focus, disabled) off the page, so control never reports',
      effect: 'no reader reads shadow, blur or blend off the page, so effect never reports',
      media: 'no reader compares an image or video box to its design, so media never reports',
      'painted-by': 'no reader attributes a painted pixel to the rule that painted it, so painted-by never reports',
      place:
        'not a missing reader but a second vocabulary: readSourcePlaces already answers this question through the places field on the check answer, so this kind duplicates it and is a candidate for deletion rather than implementation',
      setup: 'no reader reports a page the check could not set up, so setup never reports',
      stroke: 'no reader compares a border or outline to its design, so stroke never reports',
    }
    const directory = new URL('../../src/', import.meta.url)
    const entries = await readdir(directory, {recursive: true})
    const files = entries.filter((entry) => entry.endsWith('.ts') || entry.endsWith('.tsx'))
    const sources = await Promise.all(files.map((file) => readFile(new URL(file, directory), 'utf8')))
    const source = sources.join('\n')
    const emitted = (kind: Hint['kind']) => new RegExp(String.raw`kind:\s*['"]${kind}['"]`).test(source)
    const silent = HINT_KINDS.filter((kind) => !emitted(kind))

    expect(silent.toSorted()).toEqual(Object.keys(notEmittedYet).toSorted())
    expect(Object.values(notEmittedYet).filter((why) => why.trim().length === 0)).toEqual([])
  })
})
