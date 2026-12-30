import {expect, waitFor} from 'storybook/test'
import {SUNKEN_SURFACE} from './code-block.js'
import {codeTheme} from '../../theme/code-theme.js'
import type {Meta, StoryObj} from 'storybook-solidjs-vite'
import {type FileOptions, SolidCodeBlock} from '@conciv/solid-diffs'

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
      <SolidCodeBlock class="font-mono [--shiki-background:transparent]" file={GREET} options={SHIPPED_THEME} />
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
