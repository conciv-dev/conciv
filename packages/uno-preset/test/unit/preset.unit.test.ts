import {createGenerator} from 'unocss'
import {describe, expect, it} from 'vitest'
import {presetConciv} from '../../src/uno-preset.js'

describe('presetConciv layers and blocklist', () => {
  it('refuses plain z and old chat colors, and generates the ladder and its own chat shortcuts', async () => {
    const generator = await createGenerator({presets: [presetConciv()]})
    const generate = async (classes: string) => (await generator.generate(classes, {preflights: false})).css

    const refused = ['z-50', 'z-[70]', '-z-10', 'md:z-50', 'z-0', 'bg-chat-base', 'hover:color-chat-muted']
    for (const className of refused) {
      expect(await generate(className), className).toBe('')
    }

    const css = await generate('z-tooltip z-whiteboard z-auto shadow-chat-pick prose-chat')
    expect(css).toContain('.z-tooltip{z-index:190;}')
    expect(css).toContain('.z-whiteboard{z-index:-30;}')
    expect(css).toContain('.z-auto{z-index:auto;}')
    expect(css).toContain('.shadow-chat-pick{box-shadow:')
    expect(css).toContain('.prose-chat{')
  })
})
