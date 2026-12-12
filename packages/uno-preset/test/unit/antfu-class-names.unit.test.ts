import {createGenerator} from 'unocss'
import {describe, expect, it} from 'vitest'
import {variablePrefix} from '../../src/theme.js'
import {presetConciv} from '../../src/uno-preset.js'

describe("antfu's class names", () => {
  it('each class resolves to its skin or theme variable, animation curves to the ease variable, status text to the text step, prose to the skin tokens', async () => {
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
      ['shadow-sm', '--shadow-sm'],
      ['shadow-lg', '--shadow-lg'],
      ['rounded-xl', '--radius-xl'],
      ['font-sans', '--font-sans'],
      ['ease-expo', '--ease-expo'],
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

    const animation = (await generator.generate(new Set(['animate-chat-shake', 'animate-ease-expo']))).css
    expect(animation).toContain('--radius-xl: 12px;')
    expect(animation).toContain('.animate-ease-expo{animation-timing-function:var(--ease-expo);}')
    expect(animation.indexOf('.animate-ease-expo{')).toBeGreaterThan(animation.indexOf('.animate-chat-shake{'))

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
