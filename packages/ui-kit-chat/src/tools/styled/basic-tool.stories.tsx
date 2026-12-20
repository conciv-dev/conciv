import {type JSX} from 'solid-js'
import type {Meta, StoryObj} from 'storybook-solidjs-vite'
import {expect, userEvent, waitFor, within} from 'storybook/test'
import {BasicTool} from './basic-tool.js'

const meta: Meta = {title: 'ui-kit-chat/tools/styled/BasicTool'}
export default meta
type Story = StoryObj

const TITLE = 'Called edit_file'
const LONG_PATH = 'src/components/dashboard/widgets/ActivityFeed.tsx'
const SHORT_PATH = 'src/ui/ActivityFeed.tsx'
const ARGS = ['from: ActivityFeed renders every event it is given', 'to: ActivityFeed renders the newest events only']

function rows(): JSX.Element {
  return (
    <>
      <BasicTool trigger={{title: TITLE, subtitle: LONG_PATH, args: ARGS}} />
      <BasicTool trigger={{title: TITLE, subtitle: SHORT_PATH, args: ARGS}} />
    </>
  )
}

export const NarrowRow: Story = {
  render: () => <div class="font-sans w-[420px]">{rows()}</div>,
  play: async ({canvasElement}) => {
    const canvas = within(canvasElement)
    const surface = within(document.body)

    await userEvent.hover(canvas.getByText(LONG_PATH))
    await waitFor(() => expect(surface.getByRole('tooltip')).toHaveTextContent(LONG_PATH))

    await userEvent.unhover(canvas.getByText(LONG_PATH))
    await waitFor(() => expect(surface.queryByRole('tooltip')).toBeNull())

    await userEvent.hover(canvas.getByText(SHORT_PATH))
    expect(surface.queryByRole('tooltip')).toBeNull()
  },
}

export const WideRow: Story = {
  parameters: {layout: 'fullscreen'},
  render: () => <div class="font-sans p-6 w-[1280px]">{rows()}</div>,
}
