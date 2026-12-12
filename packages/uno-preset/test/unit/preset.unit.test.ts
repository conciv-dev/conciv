import {createGenerator} from 'unocss'
import {describe, expect, it} from 'vitest'
import {variablePrefix} from '../../src/theme.js'
import {presetConciv} from '../../src/uno-preset.js'

describe('presetConciv', () => {
  it('maps class names to skin variables, theme values and z layers, themes prose to the skin, and blocks margins, plain z and !', async () => {
    const skinClasses = {
      'bg-base': 'var(--chat-surface)',
      'color-muted': 'var(--chat-text-secondary)',
      'border-base': 'var(--chat-border)',
      'hover:bg-hover': 'var(--chat-fill)',
      'bg-error': 'var(--chat-danger)',
      'color-error': 'var(--chat-danger-text)',
      'bg-primary-hover': 'var(--chat-accent-hover)',
      'bg-warning-soft': 'var(--chat-warn-soft)',
      'border-primary-edge': 'var(--chat-accent-edge)',
      'ring-error-edge': 'var(--chat-danger-edge)',
      'outline-primary-focus': 'var(--chat-accent-focus)',
      'color-inverted': 'var(--chat-on-color)',
      'shadow-sm': 'var(--shadow-sm)',
      'shadow-lg': 'var(--shadow-lg)',
    }

    const themeClasses = {
      'ease-out': ['--ease-out', 'cubic-bezier(0.22, 1, 0.36, 1)'],
      'ease-expo': ['--ease-expo', 'cubic-bezier(0.16, 1, 0.3, 1)'],
      'font-sans': ['--font-sans', "'Source Sans 3',"],
      'font-mono': ['--font-mono', "'JetBrains Mono',"],
      'rounded-pill': ['--radius-pill', '999px'],
      'rounded-lg': ['--radius-lg', '8px'],
      'text-xs': ['--text-xs-fontSize', '0.75rem'],
      'text-sm': ['--text-sm-fontSize', '0.875rem'],
    }

    const zLayers = {'z-dropdown': '180', 'z-panel-side-ruler': '-20', 'z-toast-stack': 'var(--z-index)'}

    const allowed = [
      'w-[3.25rem]',
      'grid-cols-[1fr_auto]',
      '[background:var(--chat-surface)]',
      'mx-auto',
      'm-0',
      'p-0',
      'not-disabled:aria-busy:opacity-60',
      'z-auto',
      'z-dropdown',
    ]

    const blocked = [
      'text-error',
      'hover:text-primary-hover',
      'text-inherit',
      'text-transparent',
      'mt-2',
      'm-2',
      '!p-0',
      'hover:!bg-active',
      '!size-5',
      'p-0!',
      'z-10',
      '-z-1',
      'z-[5]',
    ]

    const notInTheTypeScale = ['text-2xs', 'text-md']

    const generator = await createGenerator({presets: [presetConciv()]})
    const {css: theme} = await generator.generate(new Set<string>())
    const cssFor = async (className: string) =>
      (await generator.generate(new Set([className]), {preflights: false})).css

    for (const [className, variable] of Object.entries(skinClasses)) {
      expect(await cssFor(className), className).toContain(variable)
    }
    expect(await cssFor('hover:bg-hover')).toMatch(/:hover\{[^}]*var\(--chat-fill\)/)
    expect(await cssFor('color-error')).not.toMatch(/var\(--chat-danger[),]/)
    for (const [className, [variable, value]] of Object.entries(themeClasses)) {
      expect(await cssFor(className), className).toContain(`var(${variable})`)
      expect(theme, variable).toContain(`${variable}: ${value}`)
    }
    for (const key of ['out', 'expo', 'in-out']) {
      expect(await cssFor(`animate-ease-${key}`), key).toContain(`animation-timing-function:var(--ease-${key})`)
    }
    expect(await cssFor('animate-ease-linear')).toContain('animation-timing-function:linear;')
    expect(await cssFor('animate-ease-[var(--drawer-curve)]')).toContain(
      'animation-timing-function:var(--drawer-curve)',
    )
    expect(await cssFor('anim-rise-snap')).toMatch(/animation:rise[^}]*animation-timing-function:var\(--ease-expo\)/)
    const animationSheet = (
      await generator.generate(new Set(['animate-ease-out', 'animate-rise']), {preflights: false})
    ).css
    expect(animationSheet.indexOf('.animate-ease-out{')).toBeGreaterThan(animationSheet.indexOf('.animate-rise{'))
    expect(await cssFor('group-data-[invalid]:animate-pin-input-shake')).toContain(
      'animation:pin-input-shake 300ms var(--ease-out) 1;',
    )
    for (const [className, zIndex] of Object.entries(zLayers)) {
      expect(await cssFor(className), className).toContain(`z-index:${zIndex}`)
    }

    const prose = await cssFor('prose-chat')
    const proseVariable = `--${variablePrefix}prose-`
    const read = new Set(
      [...prose.matchAll(new RegExp(`var\\((${proseVariable}[\\w-]+)`, 'g'))].map((match) => match[1]),
    )
    const defined = new Map(
      [...prose.matchAll(new RegExp(`(${proseVariable}[\\w-]+):([^;]+);`, 'g'))].map((match) => [match[1], match[2]]),
    )
    expect(read.size).toBeGreaterThan(0)
    expect([...read].filter((variable) => !defined.has(variable))).toEqual([])
    expect(prose).toMatch(new RegExp(`:where\\(hr\\)[^{]*\\{[^}]*border-color:var\\(${proseVariable}hr\\)`))
    expect(prose).toMatch(new RegExp(`:where\\(a\\)[^{]*\\{[^}]*color:var\\(${proseVariable}links\\)`))
    expect(defined.get(`${proseVariable}hr`)).toBe('var(--chat-border)')
    expect(defined.get(`${proseVariable}links`)).toBe('var(--chat-accent-text)')
    expect(prose).not.toContain('!important')
    expect(prose).toContain('font-size:0.875rem')
    expect(prose).toContain('line-height:1.45')

    for (const className of allowed) expect(generator.isBlocked(className), className).toBe(false)
    for (const className of blocked) expect(generator.isBlocked(className), className).toBe(true)
    for (const className of notInTheTypeScale) expect(await cssFor(className), className).toBe('')
  })
})
