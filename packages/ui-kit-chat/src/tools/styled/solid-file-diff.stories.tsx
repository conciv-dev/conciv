import type {Meta, StoryObj} from 'storybook-solidjs-vite'
import {expect, userEvent, waitFor} from 'storybook/test'
import {SolidFileDiff, type FileDiffOptions} from '@conciv/solid-diffs'
import {codeTheme} from '../../theme/code-theme.js'
import {SUNKEN_SURFACE} from './code-block.js'

const SHIPPED_THEME: FileDiffOptions<undefined, undefined> = {theme: codeTheme(), themeType: 'system'}

const meta: Meta<typeof SolidFileDiff> = {
  title: 'solid-diffs/FileDiff',
  component: SolidFileDiff,
  args: {options: SHIPPED_THEME},
  render: (args) => (
    <div class={SUNKEN_SURFACE}>
      <SolidFileDiff {...args} class="shiki-paintless font-chat-mono" />
    </div>
  ),
}
export default meta
type Story = StoryObj<typeof SolidFileDiff>

async function shadowText(canvasElement: HTMLElement): Promise<string> {
  const host = canvasElement.querySelector('diffs-container')
  return host?.shadowRoot?.textContent ?? ''
}

function readDiffShadowRoot(canvasElement: HTMLElement): ShadowRoot | null | undefined {
  return canvasElement.querySelector('diffs-container')?.shadowRoot
}

export const TypeScript: Story = {
  args: {
    oldFile: {name: 'sum.ts', contents: 'export function sum(a: number, b: number) {\n  return a - b\n}\n'},
    newFile: {name: 'sum.ts', contents: 'export function sum(a: number, b: number) {\n  return a + b\n}\n'},
  },
  play: async ({canvasElement}) => {
    await waitFor(async () => {
      const text = await shadowText(canvasElement)
      expect(text).toContain('return a + b')
      expect(text).toContain('return a - b')
    })
    await waitFor(async () => {
      const root = readDiffShadowRoot(canvasElement)
      const removedLines = root?.querySelector('code[data-deletions]')
      if (root?.activeElement !== removedLines) await userEvent.tab()
      expect(root?.activeElement).toBe(removedLines)
      expect(root?.activeElement).toHaveAccessibleName('Removed lines')
    })
  },
}

export const CssEdit: Story = {
  args: {
    oldFile: {name: 'styles.css', contents: '.a {\n  color: red;\n}\n'},
    newFile: {name: 'styles.css', contents: '.a {\n  color: blue;\n}\n'},
  },
  play: async ({canvasElement}) => {
    await waitFor(async () => {
      const text = await shadowText(canvasElement)
      expect(text).toContain('color: blue;')
    })
  },
}
