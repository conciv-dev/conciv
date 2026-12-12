import type {Meta, StoryObj} from 'storybook-solidjs-vite'
import {expect, userEvent, waitFor, within} from 'storybook/test'
import {EnvironmentProvider} from './environment.js'
import {Tooltip} from './tooltip.js'
import {TruncatedText} from './truncated-text.js'

const meta: Meta = {title: 'ui-kit-system/TruncatedText'}
export default meta
type Story = StoryObj

const ROW = 'flex items-center gap-2.5 min-w-0 w-72 px-2.5 py-1.5 rounded-chat-surface-sm bg-sunken'
const LABEL = 'flex-none color-faint text-[length:var(--chat-text-micro)] uppercase tracking-[0.13em]'
const TARGET = 'flex-1 min-w-0 text-[length:var(--chat-text-sm)] color-base'

const CLIPPED = 'I accept the terms and conditions. Required. Validation runs on submit and again on blur.'
const FITTING = 'Sign in'

export const Rows: Story = {
  render: () => (
    <EnvironmentProvider>
      <div class="flex flex-col gap-2">
        <div class={ROW}>
          <Tooltip.Root>
            <Tooltip.Trigger class={LABEL}>check</Tooltip.Trigger>
            <Tooltip.Content>Check the terms</Tooltip.Content>
          </Tooltip.Root>
          <TruncatedText class={TARGET} text={CLIPPED} />
        </div>
        <div class={ROW}>
          <span class={LABEL}>click</span>
          <TruncatedText class={TARGET} text={FITTING} />
        </div>
      </div>
    </EnvironmentProvider>
  ),
  play: async ({canvasElement}) => {
    const c = within(canvasElement)
    const page = within(canvasElement.ownerDocument.body)
    const clipped = c.getByText(CLIPPED)
    const fitting = c.getByText(FITTING)
    const shows = (text: string) => waitFor(() => expect(page.getByRole('tooltip')).toHaveTextContent(text))
    const hidden = () => waitFor(() => expect(page.queryByRole('tooltip')).toBeNull())

    await userEvent.hover(clipped)
    await shows(CLIPPED)
    await expect(clipped).toHaveAccessibleDescription(CLIPPED)
    await userEvent.unhover(clipped)
    await hidden()

    await userEvent.hover(fitting)
    await expect(page.queryByRole('tooltip')).toBeNull()
    await expect(fitting).not.toHaveAccessibleDescription()
    await userEvent.unhover(fitting)

    await userEvent.hover(c.getByRole('button', {name: 'check'}))
    await shows('Check the terms')
    await userEvent.hover(clipped)
    await expect(page.getByRole('tooltip')).toHaveTextContent(CLIPPED)
    await expect(page.getAllByRole('tooltip')).toHaveLength(1)
    await expect(clipped).toHaveAccessibleDescription(CLIPPED)
  },
}
