import type {Meta, StoryObj} from 'storybook-solidjs-vite'
import {expect, waitFor} from 'storybook/test'
import {SolidFileDiff, type FileDiffOptions} from '@conciv/solid-diffs'
import {codeTheme} from '../../theme/code-theme.js'
import {PAINTLESS_HIGHLIGHT, SUNKEN_SURFACE} from './code-block.js'

const SHIPPED_THEME: FileDiffOptions<undefined, undefined> = {theme: codeTheme(), themeType: 'system'}

const meta: Meta<typeof SolidFileDiff> = {
  title: 'solid-diffs/FileDiff',
  component: SolidFileDiff,
  args: {options: SHIPPED_THEME},
  render: (args) => (
    <div class={SUNKEN_SURFACE}>
      <SolidFileDiff {...args} class={`${PAINTLESS_HIGHLIGHT} font-mono`} />
    </div>
  ),
}
export default meta
type Story = StoryObj<typeof SolidFileDiff>

function readDiffShadowRoot(canvasElement: HTMLElement): ShadowRoot | null | undefined {
  return canvasElement.querySelector('diffs-container')?.shadowRoot
}

function shadowText(canvasElement: HTMLElement): string {
  return readDiffShadowRoot(canvasElement)?.textContent ?? ''
}

export const TypeScript: Story = {
  args: {
    oldFile: {name: 'sum.ts', contents: 'export function sum(a: number, b: number) {\n  return a - b\n}\n'},
    newFile: {name: 'sum.ts', contents: 'export function sum(a: number, b: number) {\n  return a + b\n}\n'},
  },
  play: async ({canvasElement}) => {
    await waitFor(() => {
      const text = shadowText(canvasElement)
      expect(text).toContain('return a + b')
      expect(text).toContain('return a - b')
    })
    await waitFor(() => {
      const removedLines = readDiffShadowRoot(canvasElement)?.querySelector('code[data-deletions]')
      expect(removedLines).toHaveAttribute('tabindex', '0')
      expect(removedLines).toHaveAccessibleName('Removed lines')
    })
  },
}

export const CssEdit: Story = {
  args: {
    oldFile: {name: 'styles.css', contents: '.a {\n  color: red;\n}\n'},
    newFile: {name: 'styles.css', contents: '.a {\n  color: blue;\n}\n'},
  },
  play: async ({canvasElement}) => {
    await waitFor(() => {
      const text = shadowText(canvasElement)
      expect(text).toContain('color: blue;')
    })
  },
}
