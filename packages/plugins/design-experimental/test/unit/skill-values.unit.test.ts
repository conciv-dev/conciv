import {globSync, readFileSync} from 'node:fs'
import {describe, expect, it} from 'vitest'
import {RefusedWhySchema} from '../../src/model/mapping.js'
import {DOCUMENT_SOURCES} from '../../src/model/tree.js'
import {CheckOutputSchema, SawSchema} from '../../src/tools/schemas.js'

describe('the design skill', () => {
  it('quotes only values the instrument can answer', () => {
    const read = (file: string) => readFileSync(file, 'utf8')
    const markdown = globSync('skills/design/**/*.md').map(read).join('\n\n')
    const skill = read('skills/design/SKILL.md')
    const check = read('skills/design/references/check-answer.md')
    const rows = read('skills/design/references/rows.md')
    const pixels = check.split('`readings[].seen[].pixels`')[1]?.split('\n\n')[0] ?? ''
    const {verdict, departures} = CheckOutputSchema.shape
    const snippets = [...markdown.matchAll(/\b(\w+)['"]?\s*:\s*(['"])(.*?)\2/g)]

    const quotes = (text: string, pattern: RegExp) => Array.from(text.matchAll(pattern), (match) => match[1])

    function definitions(text: string, field: string) {
      const after = text.split(`\`${field}\``)[1]
      const list = after?.split('\n\n').find((block) => /^(?:-|\d+\.) `/.test(block))
      return quotes(list ?? '', /^(?:-|\d+\.) `([^`]+)`/gm)
    }

    for (const {field, allowed, floor, prose} of [
      {
        field: 'designSource',
        allowed: Object.values(DOCUMENT_SOURCES),
        floor: 5,
        prose: quotes(markdown, /\bdesignSource`\s+(?:is|answers)\s+`([^`]+)`/g),
      },
      {
        field: 'verdict',
        allowed: verdict.options,
        floor: 10,
        prose: [...definitions(skill, 'verdict'), ...definitions(check, 'verdict')],
      },
      {
        field: 'refusedWhy',
        allowed: RefusedWhySchema.options,
        floor: 8,
        prose: definitions(rows, 'refusedWhy'),
      },
      {
        field: 'suspect',
        allowed: departures.element.options[0].shape.suspect.options,
        floor: 7,
        prose: definitions(check, 'departures[].suspect'),
      },
      {field: 'saw', allowed: SawSchema.options, floor: 4, prose: quotes(pixels, /`([^`]+)`/g)},
    ]) {
      const found = [...prose, ...snippets.filter((match) => match[1] === field).map((match) => match[3])]
      expect(found.length, field).toBeGreaterThanOrEqual(floor)
      for (const value of found) expect(allowed, field).toContain(value)
    }
  })
})
