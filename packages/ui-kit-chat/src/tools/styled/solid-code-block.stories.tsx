import type {Meta, StoryObj} from 'storybook-solidjs-vite'
import {expect, waitFor} from 'storybook/test'
import {SolidCodeBlock, type FileOptions} from '@conciv/solid-diffs'
import {codeTheme} from '../../theme/code-theme.js'
import {PAINTLESS_HIGHLIGHT, SUNKEN_SURFACE} from './code-block.js'

const meta: Meta<typeof SolidCodeBlock> = {title: 'solid-diffs/CodeBlock', component: SolidCodeBlock}
export default meta
type Story = StoryObj<typeof SolidCodeBlock>

const SHIPPED_THEME: FileOptions<undefined, undefined> = {theme: codeTheme(), themeType: 'system'}

async function shadowText(canvasElement: HTMLElement): Promise<string> {
  const host = canvasElement.querySelector('diffs-container')
  return host?.shadowRoot?.textContent ?? ''
}

const GREET = {name: 'greet.ts', contents: 'export function greet(name: string) {\n  return `hello ${name}`\n}\n'}

export const TypeScript: Story = {
  render: () => (
    <div class={SUNKEN_SURFACE}>
      <SolidCodeBlock class={`${PAINTLESS_HIGHLIGHT} font-mono`} file={GREET} options={SHIPPED_THEME} />
    </div>
  ),
  play: async ({canvasElement}) => {
    await waitFor(async () => {
      const text = await shadowText(canvasElement)
      expect(text).toContain('export function greet')
      expect(text).toContain('hello ${name}')
    })
  },
}
