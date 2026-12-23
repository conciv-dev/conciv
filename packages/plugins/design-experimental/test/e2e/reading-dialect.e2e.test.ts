import {describe, expect, test} from 'vitest'
import type {CssomNode} from '../../src/model/nodes.js'
import {readCssom} from '../../src/page/cssom-reader.js'
import {ladderResolver} from '../../src/resolve/ladder-resolver.js'
import {readDialect} from '../../src/vocabulary/css-harvest.js'
import {readReading} from '../../src/vocabulary/reading-harvest.js'

describe('the dialect is read from the page, wherever the page declares its custom properties', () => {
  const SHEET = `
    .panel { --panel-ink: #4b5563; --panel-pad: 8px }
    .dark .panel { --panel-ink: #e5e7eb }
    .ink { color: var(--panel-ink) }
    .pad { padding-top: var(--panel-pad) }
    .flex { display: flex }
    .card-shell { gap: 4px; color: #ff0000 }
    .unworn { gap: 36px }
  `

  const panelled = (): HTMLElement => {
    const panel = document.createElement('div')
    panel.className = 'panel'
    const copy = document.createElement('p')
    copy.className = 'ink pad'
    copy.textContent = 'Spring sale'
    panel.append(copy)
    return panel
  }

  test('a property declared on a component class and overridden in a themed subtree is read at both elements, its role comes from the property that uses it, a single-class rule the page wears becomes a utility while one it does not wear is not read at all, and a design variable of that name is compared against that token rather than against the nearest colour', () => {
    const host = document.createElement('div')
    host.className = 'card-shell flex'
    const sheet = document.createElement('style')
    sheet.textContent = SHEET
    const dark = document.createElement('div')
    dark.className = 'dark'
    dark.append(panelled())
    host.append(sheet, panelled(), dark)
    document.body.append(host)

    const cssom = readCssom({element: host})
    const nodes: readonly CssomNode[] = Object.values(cssom.byKey)
    const read = readReading({nodes})

    expect(read.account.nodes).toBe(nodes.length)
    expect(read.account.carrying).toBe(4)
    expect(
      read.harvest.declared
        .filter((entry) => entry.name === '--panel-ink')
        .map((entry) => entry.value)
        .toSorted(),
    ).toEqual(['#4b5563', '#e5e7eb'])
    expect(read.harvest.declared.every((entry) => entry.from === 'cssom')).toBe(true)
    expect(read.harvest.uses).toEqual(
      expect.arrayContaining([
        {name: '--panel-ink', property: 'color'},
        {name: '--panel-pad', property: 'padding-top'},
      ]),
    )
    expect(read.harvest.utilities.map((utility) => [utility.className, utility.property]).toSorted()).toEqual([
      ['flex', 'display'],
      ['ink', 'color'],
      ['pad', 'padding-top'],
    ])

    const dialect = readDialect(read.harvest)
    expect(dialect.utilities.map((utility) => utility.className)).not.toContain('unworn')
    const roles = (name: string) => dialect.tokens.find((token) => token.name === name)?.roles
    expect(roles('--panel-ink')).toEqual(['color'])
    expect(roles('--panel-pad')).toEqual(['spacing'])
    const resolved = ladderResolver.resolve({
      value: {
        property: 'color',
        color: {r: 0, g: 0, b: 0, a: 1},
        renders: 'rgb(229, 231, 235)',
        variable: 'panel-ink',
      },
      dialect,
      unit: null,
      element: null,
    })
    expect(resolved.tier).toBe('escape')
    expect(resolved.tier === 'escape' && resolved.why).toContain(
      'the design binds panel-ink and the project names --panel-ink, so both sides name one token and state',
    )
  })
})
