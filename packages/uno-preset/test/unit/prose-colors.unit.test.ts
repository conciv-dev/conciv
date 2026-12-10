import {createGenerator} from 'unocss'
import {describe, expect, it} from 'vitest'
import {variablePrefix} from '../../src/theme.js'
import {presetConciv} from '../../src/uno-preset.js'

describe('prose colors', () => {
  it('every prose variable the typography rules read is defined, and links and rules take the skin tokens', async () => {
    const generator = await createGenerator({presets: [presetConciv()]})
    const {css} = await generator.generate(new Set(['prose-chat']), {preflights: false})
    const prose = `--${variablePrefix}prose-`
    const read = new Set([...css.matchAll(new RegExp(`var\\((${prose}[\\w-]+)`, 'g'))].map((match) => match[1]))
    const defined = new Map(
      [...css.matchAll(new RegExp(`(${prose}[\\w-]+):([^;]+);`, 'g'))].map((match) => [match[1], match[2]]),
    )

    expect(read.size).toBeGreaterThan(0)
    expect([...read].filter((variable) => !defined.has(variable))).toEqual([])
    expect(css).toMatch(new RegExp(`:where\\(hr\\)[^{]*\\{[^}]*border-color:var\\(${prose}hr\\)`))
    expect(css).toMatch(new RegExp(`:where\\(a\\)[^{]*\\{[^}]*color:var\\(${prose}links\\)`))
    expect(defined.get(`${prose}hr`)).toBe('var(--chat-border)')
    expect(defined.get(`${prose}links`)).toBe('var(--chat-accent-text)')
  })
})
