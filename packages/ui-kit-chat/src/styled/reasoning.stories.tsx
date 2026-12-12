import {type JSX} from 'solid-js'
import type {Meta, StoryObj} from 'storybook-solidjs-vite'
import {expect, within, userEvent, waitFor} from 'storybook/test'
import {STORY_CHAT_FRAME} from '../story-classes.fixtures.js'
import {Reasoning} from './reasoning.js'

const meta: Meta = {title: 'ui-kit-chat/styled/Reasoning'}
export default meta
type Story = StoryObj

const TEXT =
  'The error is a missing await on the async call; the promise resolves after the assertion runs, so the value is still pending.'

function Frame(props: {children: JSX.Element}): JSX.Element {
  return <div class={`${STORY_CHAT_FRAME} w-96`}>{props.children}</div>
}

export const Streaming: Story = {
  render: () => (
    <Frame>
      <Reasoning streaming text={TEXT} />
    </Frame>
  ),
  play: async ({canvasElement}) => {
    const c = within(canvasElement)
    const label = await waitFor(() => c.getByText('Thinking…'))
    await expect(label).toBeVisible()
    await expect(c.getByText(/missing await/)).toBeVisible()
  },
}

export const SettledCollapsedThenExpand: Story = {
  render: () => (
    <Frame>
      <Reasoning text={TEXT} />
    </Frame>
  ),
  play: async ({canvasElement}) => {
    const c = within(canvasElement)
    const trigger = await waitFor(() => c.getByText('Reasoning'))
    expect(c.queryByText(/missing await/)).toBeNull()
    await userEvent.click(trigger)
    await waitFor(() => expect(c.getByText(/missing await/)).toBeVisible())
  },
}

export const DefaultOpen: Story = {
  render: () => (
    <Frame>
      <Reasoning text={TEXT} defaultOpen />
    </Frame>
  ),
  play: async ({canvasElement}) => {
    const c = within(canvasElement)
    await waitFor(() => expect(c.getByText(/missing await/)).toBeVisible())
  },
}

const LONG_TEXT = Array.from({length: 20}, (_, index) => `Line ${index}: ${TEXT}`).join('\n')

export const CappedVsGrowSideBySide: Story = {
  render: () => (
    <div class={`${STORY_CHAT_FRAME} flex gap-4`}>
      <div class="w-96">
        <div class="text-xs color-faint pb-1.5">grow=false (default)</div>
        <Reasoning streaming text={LONG_TEXT} />
      </div>
      <div class="w-96">
        <div class="text-xs color-faint pb-1.5">grow=true</div>
        <Reasoning streaming grow text={LONG_TEXT} />
      </div>
    </div>
  ),
  play: async ({canvasElement}) => {
    const c = within(canvasElement)
    await waitFor(() => expect(c.getAllByText(/Line 19:/)).toHaveLength(2))
  },
}
