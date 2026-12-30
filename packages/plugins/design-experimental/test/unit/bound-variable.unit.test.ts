import {describe, expect, it} from 'vitest'
import type {Components} from '../../src/model/paint.js'
import {ladderResolver} from '../../src/resolve/ladder-resolver.js'
import {harvestCss, readDialect} from '../../src/vocabulary/css-harvest.js'

describe('a bound design variable names which token to compare against, and the values still decide', () => {
  const PROJECT_INK = 'oklch(0.556 0 0)'

  const KIT_INK = {r: 0x4b / 0xff, g: 0x55 / 0xff, b: 0x63 / 0xff, a: 1}

  const SAME_INK = {r: 0x76 / 0xff, g: 0x76 / 0xff, b: 0x76 / 0xff, a: 1}

  const dialect = readDialect(
    harvestCss({
      source: 'app/styles.css',
      css: `:root { --muted-foreground: ${PROJECT_INK}; --radius: 0.625rem }`,
      from: 'parsed',
    }),
  )

  const named = (input: {readonly variable: string | null; readonly color: Components}) =>
    ladderResolver.resolve({
      value: {property: 'color', color: input.color, renders: PROJECT_INK, variable: input.variable},
      dialect,
      unit: null,
      element: null,
    })

  it('names the token where the design states the colour that token holds, keeps a shared name whose colours differ as a departure that says so, and refuses a name it would have to guess at', () => {
    expect(dialect.tokens.map((token) => [token.name, token.roles])).toEqual([
      ['--muted-foreground', ['color']],
      ['--radius', []],
    ])

    expect(named({variable: 'muted-foreground', color: SAME_INK})).toEqual({
      tier: 'token',
      token: '--muted-foreground',
      authored: 'var(--muted-foreground)',
    })
    expect(named({variable: '--muted-foreground', color: SAME_INK})).toMatchObject({
      tier: 'token',
      token: '--muted-foreground',
    })

    const apart = named({variable: 'muted-foreground', color: KIT_INK})
    expect(apart.tier).toBe('escape')
    const refused = apart.tier === 'escape' && apart.refused.reads === 'colour' ? apart.refused : null
    expect(
      refused?.bound?.token,
      'both sides name one token, so the answer names the token the project has for the variable the design bound',
    ).toBe('--muted-foreground')
    expect(
      refused?.bound?.deltaE ?? 0,
      'and says how far apart the two state it, which is what a binding must not swallow',
    ).toBeGreaterThan(0)

    expect(named({variable: 'Muted Foreground', color: SAME_INK}).tier).toBe('escape')
    expect(named({variable: 'Outline/Content', color: SAME_INK}).tier).toBe('escape')
    expect(named({variable: 'color-muted-foreground', color: SAME_INK}).tier).toBe('escape')
    expect(named({variable: 'radius', color: SAME_INK}).tier).toBe('escape')
    expect(named({variable: null, color: SAME_INK}).tier).toBe('escape')
  })
})
