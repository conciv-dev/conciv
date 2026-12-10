import {createGenerator} from 'unocss'
import {describe, expect, it} from 'vitest'
import {variablePrefix} from '../../src/theme.js'
import {presetConciv} from '../../src/uno-preset.js'

describe("antfu's class names", () => {
  it('each class resolves to its skin variable, prose to the skin tokens, and the blocklist keeps colors on tokens', async () => {
    const classVariables = [
      ['bg-base', '--chat-surface'],
      ['color-muted', '--chat-text-secondary'],
      ['border-base', '--chat-border'],
      ['hover:bg-hover', '--chat-fill'],
      ['bg-error', '--chat-danger'],
      ['color-error', '--chat-danger-text'],
      ['text-error', '--chat-danger-text'],
      ['bg-primary-hover', '--chat-accent-hover'],
      ['bg-warning-soft', '--chat-warn-soft'],
      ['border-primary-edge', '--chat-accent-edge'],
      ['ring-error-edge', '--chat-danger-edge'],
      ['outline-primary-focus', '--chat-accent-focus'],
      ['color-inverted', '--chat-on-color'],
      ['shadow-sm', '--chat-shadow-sm'],
      ['shadow-lg', '--chat-shadow-lg'],
    ] as const
    const generator = await createGenerator({presets: [presetConciv()]})
    const cssFor = async (className: string) =>
      (await generator.generate(new Set([className]), {preflights: false})).css

    for (const [className, variable] of classVariables) {
      expect(await cssFor(className), className).toContain(`var(${variable})`)
    }
    expect(await cssFor('hover:bg-hover')).toMatch(/:hover\{[^}]*var\(--chat-fill\)/)
    expect(await cssFor('color-error')).not.toMatch(/var\(--chat-danger[),]/)
    expect(await cssFor('text-error')).not.toMatch(/var\(--chat-danger[),]/)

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

    const blocked = async (token: string) =>
      (await generator.generate(new Set([token]), {preflights: false})).css === ''
    for (const allowed of [
      'w-[3.25rem]',
      'grid-cols-[1fr_auto]',
      '[background:var(--chat-surface)]',
      'bg-[color-mix(in_oklch,var(--chat-accent)_12%,transparent)]',
      'mx-auto',
    ])
      expect(await blocked(allowed), allowed).toBe(false)
    for (const banned of [
      'bg-[#fff]',
      'text-[rgb(0_0_0)]',
      '[color:red]',
      'border-[oklch(0.5_0.1_20)]',
      'bg-[hsl(0_0%_0%)]',
      'mt-2',
    ])
      expect(await blocked(banned), banned).toBe(true)
  })
})
