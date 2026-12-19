import {describe, expect, it} from 'vitest'
import {AmountSchema, PercentSchema} from '../../src/hints/amount.js'
import {NO_DIALECT} from '../../src/pairing/tolerances.js'
import {ladderResolver} from '../../src/resolve/ladder-resolver.js'
import {fitUnit} from '../../src/resolve/unit-fit.js'
import {makeDialect, readTokens} from '../../src/vocabulary/project-vocabulary.js'

describe('an amount', () => {
  it('takes a token with its authored form, and the resolver names one only where the project it reads has it', () => {
    expect(AmountSchema.safeParse({token: 'space.4', as: 'gap-4'}).success).toBe(true)

    const css = `
      :root {
        --space-2: 8px;
        --space-3: 0.75rem;
        --radius-sm: 4px;
        --brand: #ff0000;
        --space-brand: var(--brand);
      }
      .card { --space-9: 36px; }
    `
    const tokens = readTokens({source: 'app/tokens.css', css})
    expect(tokens.map((token) => token.name)).toEqual(['--space-2', '--space-3'])
    expect(tokens.every((token) => token.from === 'parsed' && token.source === 'app/tokens.css')).toBe(true)

    const dialect = makeDialect({tokens, containerQueries: false})
    expect(dialect.authored('--space-2')).toBe('var(--space-2)')
    expect(dialect.authored('--radius-sm')).toBe(null)

    const gap = ladderResolver.resolve({value: {property: 'gap', px: 8}, dialect, unit: null})
    expect(gap).toEqual({tier: 'token', token: '--space-2', authored: 'var(--space-2)'})
    expect(gap.tier === 'token' && AmountSchema.safeParse({token: gap.token, as: gap.authored}).success).toBe(true)
    expect(ladderResolver.resolve({value: {property: 'padding-block', px: 12}, dialect, unit: null})).toMatchObject({
      tier: 'token',
      token: '--space-3',
    })

    const offScale = ladderResolver.resolve({value: {property: 'gap', px: 30}, dialect, unit: null})
    expect(offScale).toMatchObject({tier: 'escape', px: 30})
    expect(offScale.tier === 'escape' && offScale.why).toContain('--space-3')

    expect(ladderResolver.resolve({value: {property: 'flex', text: 'FILL'}, dialect: NO_DIALECT, unit: null})).toEqual({
      tier: 'intrinsic',
      value: 'remaining',
    })
    expect(ladderResolver.resolve({value: {property: 'gap', px: 8}, dialect: NO_DIALECT, unit: null})).toEqual({
      tier: 'escape',
      px: 8,
      why: 'the project names no spacing token and the design has no unit worth proposing, so gap has none to use',
    })

    expect(fitUnit([4, 8, 8, 12, 16, 24])).toEqual({base: 4, explained: 6, stated: 6, residuals: []})
    expect(fitUnit([5, 10, 15, 20, 25, 30])).toEqual({base: 5, explained: 6, stated: 6, residuals: []})
    expect(fitUnit([4, 8, 8, 12, 16, 24, 6])).toEqual({base: 4, explained: 6, stated: 7, residuals: [6]})
    expect(fitUnit([5, 13, 22])).toBe(null)
    expect(fitUnit([24, 24, 24])).toBe(null)

    const unit = fitUnit([4, 8, 8, 12, 16, 24, 6])
    const counted = ladderResolver.resolve({value: {property: 'gap', px: 12}, dialect: NO_DIALECT, unit})
    expect(counted).toEqual({tier: 'unit', multiple: 3, declaration: {name: '--space', value: '4px'}})
    expect(AmountSchema.safeParse({token: '--space', as: 'calc(var(--space) * 3)'}).success).toBe(true)
    expect(ladderResolver.resolve({value: {property: 'gap', px: 4}, dialect: NO_DIALECT, unit})).toMatchObject({
      tier: 'unit',
      multiple: 1,
    })
    const residual = ladderResolver.resolve({value: {property: 'gap', px: 6}, dialect: NO_DIALECT, unit})
    expect(residual).toMatchObject({tier: 'escape', px: 6})
    expect(residual.tier === 'escape' && residual.why).toContain('no whole multiple of the 4px unit')
  })

  it('takes a named relation', () => {
    expect(AmountSchema.safeParse('min-content').success).toBe(true)
  })

  it('refuses a number', () => {
    expect(AmountSchema.safeParse(16).success).toBe(false)
  })

  it('refuses a raw length, bare or inside an authored bracket', () => {
    expect(AmountSchema.safeParse('16px').success).toBe(false)
    expect(AmountSchema.safeParse({token: 'space.4', as: '16px'}).success).toBe(false)
    expect(AmountSchema.safeParse({token: 'text.body', as: 'leading-[18px]'}).success).toBe(false)
    expect(AmountSchema.safeParse({token: 'space.4', as: 'gap-[1.5rem]'}).success).toBe(false)
    expect(AmountSchema.safeParse({token: 'text.body', as: 'leading-[1.4]'}).success).toBe(true)
    expect(AmountSchema.safeParse({token: 'measure.prose', as: 'max-w-[60ch]'}).success).toBe(true)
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
