import {describe, expect, it} from 'vitest'
import {readRoles} from '../../src/model/roles.js'
import type {Dialect, Resolved} from '../../src/model/dialect.js'
import {ladderResolver} from '../../src/resolve/ladder-resolver.js'
import {harvestCss, readDialect} from '../../src/vocabulary/css-harvest.js'

describe('a property the project states carries a role, so rung three has something to look its value up by', () => {
  const readProjectDialect = (css: string): Dialect =>
    readDialect(harvestCss({source: 'styles.css', css, from: 'parsed'}))

  const resolvedBy = (input: {readonly dialect: Dialect; readonly property: string; readonly px: number}): Resolved =>
    ladderResolver.resolve({
      value: {property: input.property, px: input.px},
      dialect: input.dialect,
      unit: null,
      element: null,
    })

  const ROUNDED = [
    ':root {--radius-sm: 4px; --radius-md: 8px; --radius-lg: 12px}',
    '.rounded-sm {border-radius: var(--radius-sm)}',
    '.rounded-md {border-radius: var(--radius-md)}',
  ].join('\n')

  const EDGED = [
    ':root {--edge-hairline: 1px; --edge-strong: 2px}',
    '.edge {border-width: var(--edge-hairline)}',
    '.edge-strong {border-top-width: var(--edge-strong)}',
  ].join('\n')

  const SIZED = [':root {--size-2: 2px; --size-4: 4px}', '.w-2 {width: var(--size-2)}'].join('\n')

  const CAST = [
    ':root {--shadow-sm: 0 1px 2px rgba(0, 0, 0, 0.1); --shadow-lg: 0 16px 44px rgba(0, 0, 0, 0.2)}',
    '.shadow-sm {box-shadow: var(--shadow-sm)}',
    '.shadow-lg {box-shadow: var(--shadow-lg)}',
  ].join('\n')

  it('names a radius, a border width and a size by the project word for each, and escapes a shadow offset saying the shadow tokens state no length', () => {
    expect(readRoles('border-width'), 'a border width is a role of its own, neither a size nor a spacing').toEqual([
      'border',
    ])
    expect(readRoles('box-shadow'), 'and so is a shadow').toEqual(['shadow'])
    expect(readRoles('width'), 'a size stays a size, so no border width can be named by a width token').toEqual([
      'size',
    ])

    const rounded = readProjectDialect(ROUNDED)
    expect(
      resolvedBy({dialect: rounded, property: 'border-radius', px: 8}),
      'a radius the project writes a class for is named by the token that class resolves to',
    ).toEqual({tier: 'token', token: '--radius-md', authored: 'var(--radius-md)'})
    expect(
      resolvedBy({dialect: rounded, property: 'border-radius', px: 12}),
      'and so is one the project declares beside it and has written no class for yet, since its family is used for radius alone',
    ).toEqual({tier: 'token', token: '--radius-lg', authored: 'var(--radius-lg)'})

    const inline = readProjectDialect(
      [
        '@theme inline { --radius-md: calc(var(--radius) - 2px) }',
        ':root { --radius: 0.625rem }',
        '.rounded-md { border-radius: calc(var(--radius) - 2px) }',
      ].join('\n'),
    )
    expect(resolvedBy({dialect: inline, property: 'border-radius', px: 8})).toEqual({
      tier: 'utility',
      className: 'rounded-md',
    })
    expect(resolvedBy({dialect: inline, property: 'border-radius', px: 12}).tier).toBe('escape')

    const derived = readProjectDialect(
      [
        ':root { --radius: 10px; --radius-md: calc(var(--radius) - 2px) }',
        ':root { --spacing: 4px; --spacing-lg: calc(var(--spacing) * 3) }',
        ':root { --text: 1rem; --text-lg: calc(var(--text) + 0.25rem) }',
        ':root { --shadow: 2px; --shadow-blur: calc(var(--shadow) + 2px) }',
        '.button { border-radius: var(--radius-md); padding: var(--spacing-lg); font-size: var(--text-lg) }',
        '.shadow { box-shadow: 0 1px var(--shadow-blur) currentColor }',
      ].join('\n'),
    )
    expect(resolvedBy({dialect: derived, property: 'border-radius', px: 8})).toEqual({
      tier: 'token',
      token: '--radius-md',
      authored: 'var(--radius-md)',
    })
    expect(resolvedBy({dialect: derived, property: 'padding', px: 12})).toMatchObject({token: '--spacing-lg'})
    expect(resolvedBy({dialect: derived, property: 'font-size', px: 20})).toMatchObject({token: '--text-lg'})
    expect(resolvedBy({dialect: derived, property: 'box-shadow', px: 4})).toMatchObject({token: '--shadow-blur'})

    const edged = readProjectDialect(EDGED)
    expect(
      resolvedBy({dialect: edged, property: 'border-width', px: 2}),
      'a border width the project names is named, which no token could be before border was a role',
    ).toEqual({tier: 'token', token: '--edge-strong', authored: 'var(--edge-strong)'})

    const sized = readProjectDialect(SIZED)
    expect(
      resolvedBy({dialect: sized, property: 'border-width', px: 2}),
      'a project that names only sizes names no border width, and a size is never handed back for one',
    ).toEqual({
      tier: 'escape',
      states: {authored: 'nothing-nameable'},
      built: {authored: 'nothing-nameable'},
      read: null,
      departure: null,
      refused: {reads: 'length', px: 2, roles: ['border'], named: [], nearest: null, step: null, base: null},
    })

    const cast = readProjectDialect(CAST)
    expect(
      resolvedBy({dialect: cast, property: 'box-shadow', px: 16}),
      'a shadow the project names whole states no length, so the escape says that rather than that nothing matched',
    ).toEqual({
      tier: 'escape',
      states: {authored: 'nothing-nameable'},
      built: {authored: 'nothing-nameable'},
      read: null,
      departure: null,
      refused: {
        reads: 'length',
        px: 16,
        roles: ['shadow'],
        named: ['--shadow-sm', '--shadow-lg'],
        nearest: null,
        step: null,
        base: null,
      },
    })
  })
})
