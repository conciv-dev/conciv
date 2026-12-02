import type {Meta, StoryObj} from 'storybook-solidjs-vite'
import {expect, within, userEvent, waitFor} from 'storybook/test'
import {Tabs} from './tabs.js'

const meta: Meta = {title: 'ui-kit-system/Tabs'}
export default meta
type Story = StoryObj

export const Default: Story = {
  render: () => (
    <Tabs.Root defaultValue="chat">
      <Tabs.List>
        <Tabs.Trigger value="chat">Chat</Tabs.Trigger>
        <Tabs.Trigger value="canvas">Canvas</Tabs.Trigger>
        <Tabs.Indicator />
      </Tabs.List>
      <Tabs.Content value="chat">The conversation thread.</Tabs.Content>
      <Tabs.Content value="canvas">The canvas surface.</Tabs.Content>
    </Tabs.Root>
  ),
  play: async ({canvasElement}) => {
    const c = within(canvasElement)
    await expect(c.getByText('The conversation thread.')).toBeVisible()
    await userEvent.click(c.getByRole('tab', {name: 'Canvas'}))
    await waitFor(() => expect(c.getByText('The canvas surface.')).toBeVisible())
  },
}

export const Responsive: Story = {
  render: () => (
    <div class="flex flex-col gap-4">
      <div class="w-80">
        <Tabs.Root defaultValue="general" orientation="responsive">
          <Tabs.List aria-label="Narrow sections">
            <Tabs.Indicator />
            <Tabs.Trigger value="general">General</Tabs.Trigger>
            <Tabs.Trigger value="advanced">Advanced</Tabs.Trigger>
          </Tabs.List>
          <Tabs.Content value="general">Narrow general.</Tabs.Content>
          <Tabs.Content value="advanced">Narrow advanced.</Tabs.Content>
        </Tabs.Root>
      </div>
      <div class="w-150">
        <Tabs.Root defaultValue="general" orientation="responsive" class="flex">
          <Tabs.List aria-label="Wide sections">
            <Tabs.Indicator />
            <Tabs.Trigger value="general">General</Tabs.Trigger>
            <Tabs.Trigger value="advanced">Advanced</Tabs.Trigger>
          </Tabs.List>
          <Tabs.Content value="general">Wide general.</Tabs.Content>
          <Tabs.Content value="advanced">Wide advanced.</Tabs.Content>
        </Tabs.Root>
      </div>
    </div>
  ),
  play: async ({canvasElement}) => {
    const c = within(canvasElement)
    await waitFor(() =>
      expect(c.getByRole('tablist', {name: 'Narrow sections'})).toHaveAttribute('aria-orientation', 'horizontal'),
    )
    await waitFor(() =>
      expect(c.getByRole('tablist', {name: 'Wide sections'})).toHaveAttribute('aria-orientation', 'vertical'),
    )
    const wide = within(c.getByRole('tablist', {name: 'Wide sections'}))
    await userEvent.click(wide.getByRole('tab', {name: 'General'}))
    await userEvent.keyboard('{ArrowDown}')
    await waitFor(() => expect(c.getByText('Wide advanced.')).toBeVisible())
  },
}
