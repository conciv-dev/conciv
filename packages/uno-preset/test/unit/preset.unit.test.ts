import {extendTailwindMerge} from 'tailwind-merge'
import {createGenerator} from 'unocss'
import {describe, expect, it} from 'vitest'
import {mergeConfig} from '../../src/merge.js'
import {ruleDefinitions} from '../../src/rules.js'
import {layers} from '../../src/shortcuts.js'
import {presetConciv, rules} from '../../src/uno-preset.js'

describe('presetConciv layers, merge and blocklist', () => {
  it('refuses plain z, old chat colors and !, generates its own classes, and every rule merges over what it replaces', async () => {
    const generator = await createGenerator({presets: [presetConciv()]})
    const generate = async (classes: string) => (await generator.generate(classes, {preflights: false})).css

    const refused = [
      'z-50',
      'z-[70]',
      '-z-10',
      'md:z-50',
      'z-0',
      'bg-chat-base',
      'hover:color-chat-muted',
      '!p-2',
      'p-2!',
      'hover:!bg-hover',
      '*:!static',
      'important:p-2',
      'hover:important:p-2',
    ]
    for (const className of refused) {
      expect(await generate(className), className).toBe('')
    }

    const css = await generate('z-tooltip z-whiteboard z-auto shadow-chat-pick prose-chat children-over-inline-styles')
    expect(css).toContain('.z-tooltip{z-index:190;}')
    expect(css).toContain('.z-whiteboard{z-index:-30;}')
    expect(css).toContain('.z-auto{z-index:auto;}')
    expect(css).toContain('.shadow-chat-pick{box-shadow:')
    expect(css).toContain('.prose-chat{')
    expect(css).toContain('.children-over-inline-styles > *{')
    expect(css).toContain('position:static !important;')

    expect(presetConciv().rules).toBe(rules)
    expect(generator.config.presets.map((preset) => preset.name)).toEqual([
      '@internal/uno-preset',
      '@unocss/preset-wind4',
      '@unocss/preset-typography',
    ])

    const REPLACED_SAMPLE: Record<string, string> = {
      p: 'p-2',
      px: 'px-2',
      ps: 'ps-2',
      pe: 'pe-2',
      pr: 'pr-2',
      pl: 'pl-2',
      py: 'py-2',
      pbs: 'pbs-2',
      pbe: 'pbe-2',
      pt: 'pt-2',
      pb: 'pb-2',
      size: 'size-4',
      w: 'w-4',
      h: 'h-4',
      mx: 'mx-2',
      ms: 'ms-2',
      me: 'me-2',
      mr: 'mr-2',
      ml: 'ml-2',
      'min-h': 'min-h-4',
    }
    const cn = extendTailwindMerge<string>(mergeConfig)
    expect(cn('shadow-lg', 'shadow-chat')).toBe('shadow-chat')
    const [lowerLayer = '', upperLayer = ''] = Object.keys(layers)
    expect(cn(lowerLayer, upperLayer)).toBe(upperLayer)
    expect(cn('not-data-open:hidden data-open:flex', 'flex')).toBe('not-data-open:hidden data-open:flex flex')
    expect(await generate('not-data-open:hidden')).toContain(
      String.raw`.not-data-open\:hidden:not([data-state="open"]){display:none;}`,
    )
    for (const rule of ruleDefinitions) {
      const ruleClass = 'value' in rule ? `${rule.name}-2` : rule.name
      expect(await generate(ruleClass), ruleClass).not.toBe('')
      for (const group of rule.replaces) {
        const replaced = REPLACED_SAMPLE[group]
        expect(replaced, group).toBeDefined()
        expect(cn(`${replaced}`, ruleClass), `${replaced} ${ruleClass}`).toBe(ruleClass)
      }
    }
  })
})
