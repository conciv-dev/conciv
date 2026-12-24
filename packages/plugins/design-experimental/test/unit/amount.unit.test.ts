import {readFileSync} from 'node:fs'
import {fileURLToPath} from 'node:url'
import {describe, expect, it} from 'vitest'
import {AmountSchema, PercentSchema, SpacedSchema} from '../../src/hints/amount.js'
import type {CssomNode} from '../../src/model/nodes.js'
import {readFingerprint} from '../../src/model/tree.js'
import {NO_DIALECT} from '../../src/pairing/tolerances.js'
import {ladderResolver, PROPOSED_UNIT} from '../../src/resolve/ladder-resolver.js'
import {fitUnit} from '../../src/resolve/unit-fit.js'
import {readDialect, harvestCss, joinHarvests} from '../../src/vocabulary/css-harvest.js'

describe('an amount', () => {
  it('takes a token with its authored form, and the resolver names one only where the project it reads has it', () => {
    expect(AmountSchema.safeParse({token: 'space.4', as: 'gap-4'}).success).toBe(true)

    const css = `
      :root {
        --space-2: 8px;
        --space-3: 0.75rem;
        --radius-sm: 4px;
        --brand: #ff0000;
      }
      .card { --space-9: 36px; }
      .row { gap: var(--space-2); padding-block: var(--space-3); }
      .chip { border-radius: var(--radius-sm); color: var(--brand); }
    `
    const harvest = harvestCss({source: 'app/tokens.css', css, from: 'parsed'})
    expect(harvest.declared.map((entry) => entry.name)).toEqual(['--space-2', '--space-3', '--radius-sm', '--brand'])
    expect(harvest.utilities).toEqual([])

    const dialect = readDialect(harvest)
    const rolesNamed = (name: string) => dialect.tokens.find((token) => token.name === name)?.roles
    expect(rolesNamed('--space-2')).toEqual(['spacing'])
    expect(rolesNamed('--space-3')).toEqual(['spacing'])
    expect(rolesNamed('--radius-sm')).toEqual(['radius'])
    expect(rolesNamed('--brand')).toEqual(['color'])
    expect(dialect.tokens.every((token) => token.from === 'parsed' && token.source === 'app/tokens.css')).toBe(true)
    expect(dialect.authored('--space-2')).toBe('var(--space-2)')
    expect(dialect.authored('--space-9')).toBe(null)

    const gap = ladderResolver.resolve({value: {property: 'gap', px: 8}, dialect, unit: null, element: null})
    expect(gap).toEqual({tier: 'token', token: '--space-2', authored: 'var(--space-2)'})
    expect(gap.tier === 'token' && AmountSchema.safeParse({token: gap.token, as: gap.authored}).success).toBe(true)
    expect(
      ladderResolver.resolve({value: {property: 'padding-block', px: 12}, dialect, unit: null, element: null}),
    ).toMatchObject({
      tier: 'token',
      token: '--space-3',
    })

    const offScale = ladderResolver.resolve({value: {property: 'gap', px: 30}, dialect, unit: null, element: null})
    expect(offScale).toMatchObject({
      tier: 'escape',
      states: {authored: 'nothing-nameable'},
      built: {authored: 'nothing-nameable'},
    })
    expect(offScale.tier === 'escape' && offScale.why).toContain('--space-3')

    const built = `
      @layer theme {
        :root, :host { --spacing: 0.25rem; --accent: #17888c; }
      }
      :root[data-theme='dark'] { --accent: #4fd1c8; }
      @media (prefers-color-scheme: dark) {
        :root:not([data-theme='light']) { --accent: #4fd1c8; }
      }
      @layer utilities {
        .gap-1 { gap: var(--spacing); }
        .gap-x-4 { column-gap: calc(var(--spacing) * 4); }
        .text-accent { color: var(--accent); }
        .flex { display: flex; }
        .card-shell { border: 1px solid var(--accent); background: none; }
        .a .b { gap: var(--spacing); }
      }
    `
    const build = readDialect(joinHarvests([harvestCss({source: 'styles.css', css: built, from: 'bundler'})]))
    expect(build.utilities.map((utility) => [utility.className, utility.property, utility.px])).toEqual([
      ['gap-1', 'gap', 4],
      ['gap-x-4', 'column-gap', 16],
      ['text-accent', 'color', null],
      ['flex', 'display', null],
    ])
    expect(build.utilities.find((utility) => utility.className === 'gap-x-4')?.roles).toEqual(['spacing'])
    expect(build.tokens.find((token) => token.name === '--spacing')?.roles).toEqual(['spacing'])
    expect(
      build.tokens
        .filter((token) => token.name === '--accent')
        .map((token) => [token.value, token.condition, token.scheme]),
    ).toEqual([
      ['#17888c', '', 'any'],
      ['#4fd1c8', "[data-theme='dark']", 'dark'],
      ['#4fd1c8', "@media (prefers-color-scheme: dark) and :not([data-theme='light'])", 'dark'],
    ])
    expect(build.tokens.find((token) => token.name === '--accent')?.roles).toEqual(['color'])
    expect(build.scale).toEqual({name: '--spacing', value: '0.25rem', px: 4})

    const columnGap = ladderResolver.resolve({
      value: {property: 'column-gap', px: 16},
      dialect: build,
      unit: null,
      element: null,
    })
    expect(columnGap).toEqual({tier: 'utility', className: 'gap-x-4'})
    expect(columnGap.tier === 'utility' && AmountSchema.safeParse({utility: columnGap.className}).success).toBe(true)
    expect(
      ladderResolver.resolve({value: {property: 'padding-inline', px: 24}, dialect: build, unit: null, element: null}),
    ).toEqual({
      tier: 'unit',
      multiple: 6,
      declaration: {name: '--spacing', value: '0.25rem'},
    })

    const sheet = fileURLToPath(new URL('../fixtures/vocabulary/tailwind-v4.css', import.meta.url))
    const shipped = readDialect(
      harvestCss({source: 'src/styles.css', css: readFileSync(sheet, 'utf8'), from: 'bundler'}),
    )
    const shippedRoles = (name: string) => shipped.tokens.find((token) => token.name === name)?.roles
    expect(shipped.tokens.map((token) => token.name)).toEqual([
      '--font-sans',
      '--spacing',
      '--radius-lg',
      '--text-sm',
      '--text-sm--line-height',
      '--tracking-normal',
      '--default-font-family',
      '--radius',
      '--background',
      '--card',
      '--border',
    ])
    expect(shippedRoles('--spacing')).toEqual(['spacing'])
    expect(shippedRoles('--card')).toEqual(['color'])
    expect(shippedRoles('--radius-lg')).toEqual(['radius'])
    expect(shippedRoles('--tracking-normal')).toEqual([])
    expect(shippedRoles('--border')).toEqual(['color'])
    expect(shipped.tokens.filter((token) => token.name === '--card').map((token) => token.value)).toEqual([
      'oklch(1 0 0)',
    ])
    expect(shipped.scale).toEqual({name: '--spacing', value: '0.25rem', px: 4})
    expect(
      shipped.utilities.map((utility) => [utility.className, utility.property, utility.px, utility.condition]),
    ).toEqual([
      ['flex', 'display', null, ''],
      ['gap-4', 'gap', 16, ''],
      ['gap-x-6', 'column-gap', 24, ''],
      ['p-6', 'padding', 24, ''],
      ['-mt-2', 'margin-top', -8, ''],
      ['gap-[3px]', 'gap', 3, ''],
      ['w-[368px]', 'width', 368, ''],
      ['rounded-lg', 'border-radius', 8, ''],
      ['bg-card', 'background-color', null, ''],
      ['md:gap-8', 'gap', 32, '@media (min-width: 48rem)'],
    ])
    expect(
      ladderResolver.resolve({value: {property: 'gap', px: 16}, dialect: shipped, unit: null, element: null}),
    ).toEqual({
      tier: 'utility',
      className: 'gap-4',
    })
    expect(
      ladderResolver.resolve({value: {property: 'gap', px: 4}, dialect: shipped, unit: null, element: null}),
    ).toEqual({
      tier: 'token',
      token: '--spacing',
      authored: 'var(--spacing)',
    })

    expect(
      ladderResolver.resolve({value: {property: 'gap', px: 3}, dialect: shipped, unit: null, element: null}),
      'a token one pixel off the 3px stated names another number, so the class that states 3px is the only thing here that states it',
    ).toEqual({tier: 'utility', className: 'gap-[3px]'})

    const rounded = (px: number) =>
      ladderResolver.resolve({value: {property: 'border-radius', px}, dialect: shipped, unit: null, element: null})
    expect(rounded(8), 'the only radius token the project uses states 8px, and it names that number').toEqual({
      tier: 'token',
      token: '--radius-lg',
      authored: 'var(--radius-lg)',
    })
    expect(
      rounded(8.02),
      'the slack left is a rounding floor well under a pixel, for the division a rem is read through',
    ).toEqual({tier: 'token', token: '--radius-lg', authored: 'var(--radius-lg)'})
    expect(
      rounded(10),
      'a design two pixels off the token is a radius the project has no name for, and two pixels is the band a measured geometry is compared in, not the band a declared number is named in',
    ).toMatchObject({
      tier: 'escape',
      states: {authored: 'nothing-nameable'},
      why: 'the design states border-radius off --radius-lg, the nearest token the project has, so no token of the project names it',
    })
    expect(
      rounded(9),
      'a pixel off is a pixel off, for the class the project wrote at 8px as much as for the token',
    ).toMatchObject({tier: 'escape'})

    const card: CssomNode = {
      key: '/card',
      fingerprint: readFingerprint('card'),
      declarations: [
        {
          property: 'border-radius',
          value: '0px',
          authored: '0px',
          specificity: [0, 0, 1],
          order: 1,
        },
        {
          property: 'border-radius',
          value: 'calc(var(--radius-lg) + 4px)',
          authored: 'calc(var(--radius-lg) + 4px)',
          specificity: [0, 1, 0],
          order: 2,
        },
      ],
      properties: {'border-radius': '12px'},
      container: null,
    }
    expect(
      ladderResolver.resolve({
        value: {property: 'border-radius', px: 10},
        dialect: shipped,
        unit: null,
        element: card,
      }),
      'no token states 10px, and the declaration the cascade carries to this element says the page builds its radius from --radius-lg, which is read from that declaration rather than guessed from the number; the element itself is the finding\u2019s own target, so the read does not repeat it',
    ).toEqual({
      tier: 'escape',
      states: {authored: 'nothing-nameable'},
      built: {authored: 'token', token: '--radius-lg'},
      read: {token: '--radius-lg', property: 'border-radius', declared: 'calc(var(--radius-lg) + 4px)'},
      departure: null,
      why: 'the design states border-radius off --radius-lg, the nearest token the project has, so no token of the project names it, and the page builds border-radius at this element from --radius-lg, declared calc(var(--radius-lg) + 4px)',
    })
    expect(
      ladderResolver.resolve({
        value: {property: 'font-size', px: 10},
        dialect: shipped,
        unit: null,
        element: card,
      }).tier === 'escape' &&
        ladderResolver.resolve({
          value: {property: 'font-size', px: 10},
          dialect: shipped,
          unit: null,
          element: card,
        }),
      'the element declares nothing for font-size, so the answer says it read nothing rather than naming a token for it',
    ).toMatchObject({built: {authored: 'nothing-nameable'}, read: null})

    const bracketed = ladderResolver.resolve({
      value: {property: 'width', px: 368},
      dialect: shipped,
      unit: null,
      element: null,
    })
    expect(
      bracketed,
      'width carries no token role, so no token can be named for it and the class the project wrote is the whole answer',
    ).toEqual({tier: 'utility', className: 'w-[368px]'})
    expect(bracketed.tier === 'utility' && AmountSchema.safeParse({utility: bracketed.className}).success).toBe(true)
    expect(
      bracketed.tier === 'utility' &&
        AmountSchema.safeParse({token: bracketed.className, as: bracketed.className}).success,
      'the shape this answer used to take is the shape that refused it, and is still refused',
    ).toBe(false)

    expect(
      ladderResolver.resolve({value: {property: 'flex', text: 'FILL'}, dialect: NO_DIALECT, unit: null, element: null}),
    ).toEqual({
      tier: 'intrinsic',
      value: 'remaining',
    })
    expect(
      ladderResolver.resolve({value: {property: 'gap', px: 8}, dialect: NO_DIALECT, unit: null, element: null}),
    ).toEqual({
      tier: 'escape',
      states: {authored: 'nothing-nameable'},
      built: {authored: 'nothing-nameable'},
      read: null,
      why: 'the project names no spacing token and the design has no unit worth proposing, so gap has none to use',
      departure: null,
    })

    expect(fitUnit([4, 8, 8, 12, 16, 24])).toEqual({base: 4, explained: 6, stated: 6, residuals: []})
    expect(fitUnit([5, 10, 15, 20, 25, 30])).toEqual({base: 5, explained: 6, stated: 6, residuals: []})
    expect(fitUnit([4, 8, 8, 12, 16, 24, 6])).toEqual({base: 4, explained: 6, stated: 7, residuals: [6]})
    expect(fitUnit([5, 13, 22])).toBe(null)
    expect(fitUnit([24, 24, 24])).toBe(null)

    const unit = fitUnit([4, 8, 8, 12, 16, 24, 6])
    const counted = ladderResolver.resolve({value: {property: 'gap', px: 12}, dialect: NO_DIALECT, unit, element: null})
    expect(
      counted,
      'a base nobody declared is a fit over the design\u2019s own numbers, so it is answered as a count off that base and never as a token tier with a name a reader could look up',
    ).toEqual({tier: 'fitted', px: 12, fittedBase: 4, counts: 3})
    expect(
      SpacedSchema.safeParse({fitted: '3 counts of 4px'}).success,
      'the amount states the base beside the count, so a reader converts the finding to pixels from the finding alone',
    ).toBe(true)
    expect(
      JSON.stringify(counted).includes(PROPOSED_UNIT),
      'and nothing in that answer names the --space it would take to write the count as a token, which a reader would otherwise go looking for in a project that declares no such thing',
    ).toBe(false)
    expect(SpacedSchema.safeParse({fitted: '12px'}).success).toBe(false)
    expect(
      ladderResolver.resolve({value: {property: 'gap', px: 4}, dialect: NO_DIALECT, unit, element: null}),
    ).toMatchObject({
      tier: 'fitted',
      counts: 1,
    })
    const residual = ladderResolver.resolve({value: {property: 'gap', px: 6}, dialect: NO_DIALECT, unit, element: null})
    expect(residual).toMatchObject({tier: 'escape', states: {authored: 'nothing-nameable'}})
    expect(
      residual.tier === 'escape' && residual.why,
      'the reason names the base the fit found, so the reader knows which base the design states no count of, and it still names no pixel either side measured',
    ).toBe(
      'the design states gap as no whole multiple of the 4px base its own spacings fit, so no count of that base names it',
    )
  })

  it('takes a named relation', () => {
    expect(AmountSchema.safeParse('min-content').success).toBe(true)
  })

  it('refuses a number', () => {
    expect(AmountSchema.safeParse(16).success).toBe(false)
  })

  it('refuses a named token whose authored form carries a raw length, bare or inside a bracket', () => {
    expect(AmountSchema.safeParse('16px').success).toBe(false)
    expect(AmountSchema.safeParse({token: 'space.4', as: '16px'}).success).toBe(false)
    expect(AmountSchema.safeParse({token: 'text.body', as: 'leading-[18px]'}).success).toBe(false)
    expect(AmountSchema.safeParse({token: 'space.4', as: 'gap-[1.5rem]'}).success).toBe(false)
    expect(AmountSchema.safeParse({token: 'text.body', as: 'leading-[1.4]'}).success).toBe(true)
    expect(AmountSchema.safeParse({token: 'measure.prose', as: 'max-w-[60ch]'}).success).toBe(true)
  })

  it('takes a utility the project writes, bracket and all, because the class is how the project authors the length', () => {
    expect(AmountSchema.safeParse({utility: 'w-[368px]'}).success).toBe(true)
    expect(AmountSchema.safeParse({utility: 'text-[40px]'}).success).toBe(true)
    expect(AmountSchema.safeParse({utility: 'focus-visible:ring-[3px]'}).success).toBe(true)
    expect(AmountSchema.safeParse({utility: 'gap-4'}).success).toBe(true)
    expect(AmountSchema.safeParse({utility: ''}).success).toBe(false)
    expect(AmountSchema.safeParse({utility: 'gap-4', as: 'gap-4'}).success).toBe(false)
  })

  it('refuses a token with no authored form', () => {
    expect(AmountSchema.safeParse({token: 'space.4', as: ''}).success).toBe(false)
  })
})

describe('a percent', () => {
  it.each(['40', '40px', '', 'auto'])('refuses %s', (value) => {
    expect(PercentSchema.safeParse(value).success).toBe(false)
  })

  it('takes 40%', () => {
    expect(PercentSchema.safeParse('40%').success).toBe(true)
  })
})
