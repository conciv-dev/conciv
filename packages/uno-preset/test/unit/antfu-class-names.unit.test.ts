import {createGenerator} from 'unocss'
import {describe, expect, it} from 'vitest'
import {variablePrefix} from '../../src/theme.js'
import {presetConciv} from '../../src/uno-preset.js'

describe("antfu's class names", () => {
  it('each class resolves to its skin variable or theme value, prose to the skin tokens, and brackets generate while margins do not', async () => {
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
    expect(await cssFor('font-sans')).toContain("font-family:'Source Sans 3',")
    expect(await cssFor('font-mono')).toContain("font-family:'JetBrains Mono',")
    expect(await cssFor('rounded-pill')).toContain('border-radius:999px')
    expect(await cssFor('rounded-lg')).toContain('border-radius:8px')
    expect(await cssFor('text-xs')).toContain('font-size:0.75rem')
    expect(await cssFor('text-sm')).toContain('font-size:0.875rem')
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
    const proseChat = await cssFor('prose-chat')
    expect(proseChat).not.toContain('!important')
    expect(proseChat).toContain('font-size:0.875rem')
    expect(proseChat).toContain('line-height:1.45')
    expect(await cssFor('z-dropdown')).toContain('z-index:2147483647')
    expect(await cssFor('z-panel-side-ruler')).toContain('z-index:-1')
    expect(await cssFor('z-toast-stack')).toContain('z-index:var(--z-index)')

    const blocked = async (token: string) =>
      (await generator.generate(new Set([token]), {preflights: false})).css === ''
    for (const allowed of [
      'w-[3.25rem]',
      'grid-cols-[1fr_auto]',
      '[background:var(--chat-surface)]',
      'mx-auto',
      'm-0',
      'p-0',
      'not-disabled:aria-busy:opacity-60',
      'z-auto',
      'z-dropdown',
      'z-panel-side-ruler',
    ])
      expect(await blocked(allowed), allowed).toBe(false)
    for (const blockedClass of [
      'text-2xs',
      'text-md',
      'mt-2',
      'm-2',
      '!p-0',
      'hover:!bg-active',
      '!size-5',
      'p-0!',
      'z-10',
      '-z-1',
      'z-[5]',
    ])
      expect(await blocked(blockedClass), blockedClass).toBe(true)
  })
})
