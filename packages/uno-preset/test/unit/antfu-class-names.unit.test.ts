import {createGenerator} from 'unocss'
import {describe, expect, it} from 'vitest'
import {variablePrefix} from '../../src/theme.js'
import {presetConciv} from '../../src/uno-preset.js'

describe("antfu's class names", () => {
  it('each class resolves to its skin variable, prose to the skin tokens, and brackets generate while margins do not', async () => {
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
      ['text-md', '--chat-text-md'],
      ['text-2xs', '--chat-text-micro'],
      ['text-base', '--chat-text-body'],
      ['font-sans', '--chat-font'],
      ['font-mono', '--chat-mono'],
      ['rounded-pill', '--chat-radius-pill'],
      ['rounded-lg', '--chat-radius-lg'],
      ['ease-out', '--chat-ease'],
      ['ease-expo', '--chat-ease-expo'],
    ] as const
    const generator = await createGenerator({presets: [presetConciv()]})
    const {css: themeLayer} = await generator.generate(new Set<string>())
    const themeValues = new Map(
      [...themeLayer.matchAll(/(--[\w-]+):\s*([^;]+);/g)].map((match) => [match[1], match[2]]),
    )
    const cssFor = async (className: string) =>
      (await generator.generate(new Set([className]), {preflights: false})).css.replace(
        /var\((--[\w-]+)\)/g,
        (reference, name: string) => themeValues.get(name) ?? reference,
      )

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
    expect(await cssFor('prose-chat')).not.toContain('!important')
    expect(css).toContain('}font-size:0.875rem;line-height:1.45;')

    const blocked = async (token: string) =>
      (await generator.generate(new Set([token]), {preflights: false})).css === ''
    for (const allowed of ['w-[3.25rem]', 'grid-cols-[1fr_auto]', '[background:var(--chat-surface)]', 'mx-auto'])
      expect(await blocked(allowed), allowed).toBe(false)
    expect(await blocked('mt-2')).toBe(true)
    for (const gone of ['text-chat-md', 'rounded-chat-sm', 'font-chat', 'ease-chat', 'duration-chat-fast'])
      expect(await blocked(gone), gone).toBe(true)
  })
})
