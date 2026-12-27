import {describe, expect, it} from 'vitest'
import type {Dialect, TokenEntry, UtilityEntry} from '../../src/model/dialect.js'
import {ladderResolver} from '../../src/resolve/ladder-resolver.js'

describe('a length the design states is named by a token only where the token states the same number', () => {
  const radiusToken = (input: {readonly name: string; readonly value: string}): TokenEntry => ({
    name: input.name,
    value: input.value,
    scheme: 'any',
    condition: '',
    roles: ['radius'],
    source: 'styles.css',
    from: 'parsed',
  })

  const roundedTo = (px: number): UtilityEntry => ({
    className: `rounded-${px}`,
    property: 'border-radius',
    value: `${px}px`,
    condition: '',
    roles: ['radius'],
    px,
    source: 'styles.css',
  })

  const buildDialect = (input: {
    readonly tokens: readonly TokenEntry[]
    readonly utilities: readonly UtilityEntry[]
  }): Dialect => ({
    tokens: input.tokens,
    utilities: input.utilities,
    scale: null,
    authored: (token) => `var(${token})`,
    containerQueries: false,
  })

  const NO_UTILITIES: readonly UtilityEntry[] = []

  const NO_TOKENS: readonly TokenEntry[] = []

  const resolvedAt = (input: {readonly px: number; readonly dialect: Dialect}) =>
    ladderResolver.resolve({
      value: {property: 'border-radius', px: input.px},
      dialect: input.dialect,
      unit: null,
      element: null,
    })

  it('escapes a radius between two tokens rather than naming it for the nearer of them, and names the one that states it exactly', () => {
    const dialect = buildDialect({
      tokens: [radiusToken({name: '--radius-lg', value: '10px'}), radiusToken({name: '--radius-xl', value: '14px'})],
      utilities: NO_UTILITIES,
    })

    expect(
      resolvedAt({px: 12, dialect}),
      'a design authoring 12px states a number neither token states, two pixels from each',
    ).toEqual({
      tier: 'escape',
      states: {authored: 'nothing-nameable'},
      built: {authored: 'nothing-nameable'},
      read: null,
      departure: null,
      why: 'the design states border-radius off --radius-lg, the nearest token the project has, so no token of the project names it',
    })
    expect(resolvedAt({px: 10, dialect}), 'the token that states the number names it').toEqual({
      tier: 'token',
      token: '--radius-lg',
      authored: 'var(--radius-lg)',
    })
    expect(resolvedAt({px: 14, dialect}), 'and so does the token on the other side').toEqual({
      tier: 'token',
      token: '--radius-xl',
      authored: 'var(--radius-xl)',
    })
    expect(
      resolvedAt({px: 10.02, dialect}),
      'the slack that is left is a rounding floor well under a pixel, for the division a rem is read through',
    ).toEqual({tier: 'token', token: '--radius-lg', authored: 'var(--radius-lg)'})
    expect(
      resolvedAt({px: 11, dialect}),
      'a pixel off is a pixel off, and the escape says which token it is off; it no longer says by how much, because no arm of the vocabulary carries a pixel, so this reads identically to the two-pixel case above and only the token name distinguishes them',
    ).toEqual({
      tier: 'escape',
      states: {authored: 'nothing-nameable'},
      built: {authored: 'nothing-nameable'},
      read: null,
      departure: null,
      why: 'the design states border-radius off --radius-lg, the nearest token the project has, so no token of the project names it',
    })

    const classes = buildDialect({tokens: NO_TOKENS, utilities: [roundedTo(10), roundedTo(14)]})

    expect(
      resolvedAt({px: 12, dialect: classes}),
      'a utility class is authored the way a token is, so it names the same numbers and no others',
    ).toEqual({
      tier: 'escape',
      states: {authored: 'nothing-nameable'},
      built: {authored: 'nothing-nameable'},
      read: null,
      departure: null,
      why: 'the project names no radius token, so border-radius has none to use',
    })
    expect(resolvedAt({px: 14, dialect: classes})).toEqual({tier: 'utility', className: 'rounded-14'})
  })
})
