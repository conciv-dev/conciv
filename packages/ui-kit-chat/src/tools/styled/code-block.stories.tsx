import {type JSX} from 'solid-js'
import type {Meta, StoryObj} from 'storybook-solidjs-vite'
import {expect, waitFor} from 'storybook/test'
import {STORY_CARD_FRAME} from '../../story-classes.fixtures.js'
import {CodeBlock, CodeBlockActions, CodeBlockContent, CodeBlockCopyButton, DiffBlock} from './code-block.js'

function plainBlock(props: {
  size: 'xs' | 'sm'
  maxHeight?: 'log'
  file: {name: string; lang: string; contents: string}
}) {
  return (
    <CodeBlock size={props.size} maxHeight={props.maxHeight} label={props.file.name} text={props.file.contents}>
      <CodeBlockActions>
        <CodeBlockCopyButton />
      </CodeBlockActions>
      <CodeBlockContent file={props.file} />
    </CodeBlock>
  )
}

const meta: Meta = {title: 'ui-kit-chat/styled/CodeBlock'}
export default meta
type Story = StoryObj

function frame(child: JSX.Element): JSX.Element {
  return <div class={`${STORY_CARD_FRAME} w-136`}>{child}</div>
}

async function diffsText(canvasElement: HTMLElement): Promise<string> {
  return Array.from(canvasElement.querySelectorAll('diffs-container'))
    .map((host) => host.shadowRoot?.textContent ?? '')
    .join('\n')
}

const LONG_CONTENTS = Array.from({length: 80}, (_, index) => `line ${index + 1}: const value = ${index}`).join('\n')

export const CodeBlockXs: Story = {
  render: () =>
    frame(plainBlock({size: 'xs', file: {name: 'script.js', lang: 'javascript', contents: 'const answer = 42'}})),
  play: async ({canvasElement}) => {
    await waitFor(async () => expect(await diffsText(canvasElement)).toContain('const answer = 42'))
  },
}

export const CodeBlockSm: Story = {
  render: () =>
    frame(plainBlock({size: 'sm', file: {name: 'notes.txt', lang: 'text', contents: 'a larger result payload'}})),
  play: async ({canvasElement}) => {
    await waitFor(async () => expect(await diffsText(canvasElement)).toContain('a larger result payload'))
  },
}

export const CodeBlockLongContentScrolls: Story = {
  render: () =>
    frame(
      plainBlock({size: 'xs', maxHeight: 'log', file: {name: 'output.log', lang: 'text', contents: LONG_CONTENTS}}),
    ),
  play: async ({canvasElement}) => {
    await waitFor(async () => expect(await diffsText(canvasElement)).toContain('line 1: const value = 0'))
    await waitFor(async () => expect(await diffsText(canvasElement)).toContain('line 80: const value = 79'))
  },
}

export const DiffBlockXs: Story = {
  render: () =>
    frame(
      <DiffBlock
        size="xs"
        file={{
          name: 'sum.ts',
          lang: 'typescript',
          before: 'export const sum = (a, b) => a + b',
          after: 'export const sum = (a: number, b: number) => a + b',
        }}
      />,
    ),
  play: async ({canvasElement}) => {
    await waitFor(async () => expect(await diffsText(canvasElement)).toContain('a: number'))
  },
}

export const DiffBlockSm: Story = {
  render: () =>
    frame(<DiffBlock size="sm" file={{name: 'README.md', before: '# Title\nOld line', after: '# Title\nNew line'}} />),
  play: async ({canvasElement}) => {
    await waitFor(async () => expect(await diffsText(canvasElement)).toContain('New line'))
  },
}
