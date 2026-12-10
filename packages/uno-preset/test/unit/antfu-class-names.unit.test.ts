import {createGenerator} from 'unocss'
import {describe, expect, it} from 'vitest'
import {presetConciv} from '../../src/uno-preset.js'

describe("antfu's class names", () => {
  it('each class resolves to its skin variable, status text to the text step', async () => {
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
  })
})
