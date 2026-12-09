import {type JSX} from 'solid-js'
import type {Meta, StoryObj} from 'storybook-solidjs-vite'
import {GenericTool} from './basic-tool.js'
import {ToolPartProvider} from './card-chrome.js'

const meta: Meta = {title: 'ui-kit-chat/tools/styled/BasicTool'}
export default meta
type Story = StoryObj

const EDIT_INPUT = {path: 'src/App.tsx', find: 'useState(5)', replace: 'useState(0)'}
const RESOLVE_INPUT = {spec: './assets/hero.webp'}
const READ_INPUT = {path: 'src/main.tsx', offset: 120, limit: 400}

function rows(width: string): JSX.Element {
  return (
    <div class={`flex flex-col ${width} [background:var(--chat-bg)] [font-family:var(--chat-font)]`}>
      <ToolPartProvider duration={() => 1200}>
        <GenericTool tool="edit_file" input={EDIT_INPUT} />
      </ToolPartProvider>
      <GenericTool tool="server_resolve" input={RESOLVE_INPUT} />
      <GenericTool tool="read_file" status="running" input={READ_INPUT} />
    </div>
  )
}

export const NarrowPanel: Story = {
  render: () => rows('w-105'),
}

export const WidePanel: Story = {
  render: () => rows('w-200'),
}
