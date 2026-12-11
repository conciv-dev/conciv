import {createGenerator} from 'unocss'
import {describe, expect, it} from 'vitest'
import {presetConciv} from '../../src/uno-preset.js'

describe('the title bar scales with the panel and folds to one line', () => {
  it('titlebar shortcuts generate the spec fluid values', async () => {
    const generator = await createGenerator({presets: [presetConciv()]})
    const cssFor = async (className: string) =>
      (await generator.generate(new Set([className]), {preflights: false})).css
    const edge = 'calc(var(--titlebar-height) - var(--fold,0) * (var(--titlebar-height) - 30px))'
    const expected: Record<string, string[]> = {
      'titlebar-frame': [
        "@property --fold {\n  syntax: '<number>';\n  inherits: true;\n  initial-value: 0;\n}",
        'container-type: inline-size;',
        'display: grid;',
        '--titlebar-height: clamp(44px, calc(10.57px + 9.29cqi), 57px);',
      ],
      'titlebar-row': [
        'grid-area:1/1',
        'z-index:1',
        'align-self:flex-start',
        'height:var(--titlebar-height)',
        '--titlebar-side:calc(14px + 8px + 14px + clamp(4px,1.6cqi,8px) + clamp(24px,6.5cqi,32px))',
        'grid-template-columns:var(--titlebar-side) minmax(0,1fr) var(--titlebar-side)',
        'align-items:center',
        'padding-inline:clamp(8px,2.6cqi,14px)',
        'column-gap:clamp(4px,1.6cqi,8px)',
        'background-color:var(--chat-surface)',
        '.titlebar-row[data-folded]{cursor:pointer;}',
      ],
      'titlebar-fold': [
        'clip-path:inset(-100vh -100vw calc(var(--fold,0) * (var(--titlebar-height) - 30px) - (1 - min(1,var(--fold,0) * 100000)) * 100vh) -100vw)',
        `var(--chat-border) ${edge},transparent ${edge}`,
        'clamp(0px,var(--fold,0) * 100000px,1px)',
      ],
      'titlebar-bar': [
        'justify-self:center',
        'width:100%',
        'max-width:680px',
        'height:clamp(30px,9cqi,40px)',
        'font-size:clamp(12px,3.6cqi,14px)',
        'translate:0 calc(var(--fold,0) * -1 * (var(--titlebar-height) - 30px) / 2)',
        'position:relative;isolation:isolate;',
        '.titlebar-bar::before{border-radius:inherit;background-color:var(--chat-fill);opacity:calc(1 - var(--fold,0));content:"";inset:calc(var(--spacing) * 0);position:absolute;z-index:-1;}',
      ],
      'titlebar-fade': ['opacity:max(0,calc(1 - 2 * var(--fold,0)))'],
      'titlebar-line': ['.titlebar-line *{pointer-events:none;}'],
      'titlebar-button': [
        'width:clamp(24px,6.5cqi,32px)',
        'height:clamp(24px,6.5cqi,32px)',
        'line-height:clamp(16px,4.4cqi,20px)',
      ],
      'titlebar-bar-icon': ['line-height:clamp(14px,4cqi,16px)'],
      'titlebar-status-slot': [
        'width:clamp(0px,calc((100cqi - 400px) * 1.15),46px)',
        'clip-path:inset(-100vh min(0px,calc((46px - 100%) * 100000 - 100vw)) -100vh -100vw)',
        'line-height:clamp(14px,4cqi,16px)',
      ],
      'titlebar-dot': [
        'width:clamp(22px,7cqi,28px)',
        'height:clamp(22px,7cqi,28px)',
        '.titlebar-dot>span{width:0.5lh;height:0.5lh;}',
      ],
      'titlebar-content': [
        '.titlebar-content{padding-top:var(--titlebar-height);',
        'grid-area:1/1',
        `.titlebar-content[data-overlay]{padding-top:calc(var(--spacing) * 0);mask-image:linear-gradient(to bottom,transparent ${edge},#000 calc(${edge} + 20px));}`,
        '.titlebar-content[data-overlay] [data-thread-viewport]{padding-top:calc(var(--titlebar-height) + 12px);}',
      ],
      'titlebar-fold-motion': [
        '.titlebar-fold-motion{transition:--fold var(--chat-duration-slow) var(--chat-ease-expo);}',
        '@media (prefers-reduced-motion: reduce){\n.titlebar-fold-motion{transition:none;}',
      ],
    }

    for (const [className, declarations] of Object.entries(expected)) {
      const css = await cssFor(className)
      for (const declaration of declarations) {
        expect(css, className).toContain(declaration)
      }
    }
    expect(await cssFor('titlebar-content')).not.toMatch(/\.titlebar-content\{[^}]*mask/)
  })
})
