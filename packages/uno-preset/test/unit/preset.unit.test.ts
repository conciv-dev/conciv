import {createGenerator} from 'unocss'
import {describe, expect, it} from 'vitest'
import {layers} from '../../src/shortcuts.js'
import {mergeConfig} from '../../src/merge.js'
import {extendTailwindMerge} from 'tailwind-merge'
import {ruleDefinitions} from '../../src/rules.js'
import {presetConciv, rules} from '../../src/uno-preset.js'

describe('presetConciv layers, merge and blocklist', () => {
  it('refuses plain z, old chat colors, ! and off-list spacing and size numbers, generates its own classes, and every rule merges over what it replaces', async () => {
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
      'p-2.75',
      'gap-1.25',
      '-translate-x-0.75',
      'w-37.5',
      'size-5.5',
      'hover:h-13',
      'w-64',
      'max-h-80',
    ]
    for (const className of refused) {
      expect(await generate(className), className).toBe('')
    }

    const allowed = [
      'p-2.5',
      'gap-1',
      '-translate-x-1',
      'w-56',
      'w-md',
      'max-h-xs',
      'size-3.5',
      'w-full',
      'w-1/2',
      'w-[calc(100%-2rem)]',
    ]
    for (const className of allowed) {
      expect(await generate(className), className).not.toBe('')
    }

    const css = await generate('z-tooltip z-under z-auto shadow-chat-pick prose-chat children-over-inline-styles')
    expect(css).toContain('.z-tooltip{z-index:80;}')
    expect(css).toContain('.z-under{z-index:-10;}')
    expect(css).toContain('.z-auto{z-index:auto;}')
    expect(css).toContain('.shadow-chat-pick{box-shadow:')
    expect(css).toContain('.prose-chat{')
    expect(css).toContain('.children-over-inline-styles > *{')
    expect(css).toContain('position:static !important;')
    expect((await generator.generate('', {preflights: true})).css).toContain(
      ':where(svg.lucide){width:var(--icon-size,1em);height:var(--icon-size,1em);margin-block:calc((1lh - var(--icon-size,1em)) / 2);vertical-align:top;}',
    )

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
      'min-h': 'min-h-4',
      gap: 'gap-2',
      'gap-x': 'gap-x-2',
    }
    const cn = extendTailwindMerge<string>(mergeConfig)
    expect(cn('shadow-lg', 'shadow-chat')).toBe('shadow-chat')
    const [lowerLayer = '', upperLayer = ''] = Object.keys(layers)
    expect(cn(lowerLayer, upperLayer)).toBe(upperLayer)
    expect(cn('not-data-open:hidden data-open:flex', 'flex')).toBe('not-data-open:hidden data-open:flex flex')
    expect(await generate('not-data-open:hidden')).toContain(
      String.raw`.not-data-open\:hidden:not([data-state="open"]){display:none;}`,
    )
    const padOptical = await generate('pad-optical-2')
    expect(padOptical).toContain('padding-inline:var(--optical-px);')
    expect(padOptical).not.toContain('gap:')
    expect(await generate('gap-optical')).toContain('.gap-optical{gap:var(--optical-px);}')
    expect(await generate('gap-x-optical')).toContain('.gap-x-optical{column-gap:var(--optical-px);}')

    const VALUE_SAMPLE: Record<string, string> = {icon: 'icon-lg'}
    expect(await generate('icon-lg')).toContain('--icon-size:0.875lh;')
    for (const rule of ruleDefinitions) {
      const ruleClass = 'value' in rule ? (VALUE_SAMPLE[rule.name] ?? `${rule.name}-2`) : rule.name
      expect(await generate(ruleClass), ruleClass).not.toBe('')
      for (const group of rule.replaces) {
        const replaced = REPLACED_SAMPLE[group]
        expect(replaced, group).toBeDefined()
        expect(cn(`${replaced}`, ruleClass), `${replaced} ${ruleClass}`).toBe(ruleClass)
      }
    }
  })
})
