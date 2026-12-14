import {createStore} from 'solid-js/store'
import type {Meta, StoryObj} from 'storybook-solidjs-vite'
import {expect, within, userEvent, waitFor} from 'storybook/test'
import {HoverCard} from './hover-card.js'

const meta: Meta<typeof HoverCard.Root> = {title: 'ui-kit-system/HoverCard', component: HoverCard.Root}
export default meta
type Story = StoryObj<typeof HoverCard.Root>

export const Default: Story = {
  render: () => (
    <HoverCard.Root>
      <HoverCard.Trigger aria-label="Context usage" class="color-primary underline cursor-pointer">
        Hover me
      </HoverCard.Trigger>
      <HoverCard.Content aria-label="Context usage" role="group">
        <div class="p-3">
          <div class="color-base font-medium">Context usage</div>
          <div class="mt-1 color-muted">42% of the window used this turn.</div>
        </div>
      </HoverCard.Content>
    </HoverCard.Root>
  ),
  play: async ({canvasElement}) => {
    const c = within(canvasElement)
    const trigger = c.getByText('Hover me')
    await expect(trigger).toBeVisible()
    await userEvent.hover(trigger)
    await waitFor(() => expect(c.getByText(/42% of the window/)).toBeVisible())
  },
}

const CARDS: Record<string, string> = {
  tests: 'Tests pass',
  record: 'Recording the page. Stop it from the toolbar when you are done.',
  inspect: 'The agent can inspect conciv',
}

const TRIGGER = 'px-2 py-1 rounded-sm hover:bg-active'

export const Triggers: Story = {
  render: () => (
    <HoverCard.Root positioning={{placement: 'bottom'}}>
      <div class="flex gap-2">
        <HoverCard.Trigger value="tests" class={TRIGGER}>
          Tests
        </HoverCard.Trigger>
        <HoverCard.Trigger value="record" class={TRIGGER}>
          Recording
        </HoverCard.Trigger>
        <HoverCard.Trigger value="inspect" class={TRIGGER}>
          Inspect
        </HoverCard.Trigger>
      </div>
      <HoverCard.Content aria-label="Status" role="group">
        <HoverCard.Context>
          {(card) => <p class="p-3 max-w-64">{CARDS[card().triggerValue ?? '']}</p>}
        </HoverCard.Context>
      </HoverCard.Content>
    </HoverCard.Root>
  ),
}

function centreX(element: Element): number {
  const box = element.getBoundingClientRect()
  return box.left + box.width / 2
}

export const ControlledTrigger: Story = {
  render: () => {
    const [card, setCard] = createStore<{value: string | null}>({value: null})
    return (
      <div class="flex flex-col gap-4">
        <div class="flex gap-2">
          <button type="button" class={TRIGGER} onClick={() => setCard('value', 'tests')}>
            Show Tests
          </button>
          <button type="button" class={TRIGGER} onClick={() => setCard('value', 'record')}>
            Show Recording
          </button>
          <button type="button" class={TRIGGER} onClick={() => setCard('value', 'inspect')}>
            Show Inspect
          </button>
        </div>
        <HoverCard.Root open triggerValue={card.value} positioning={{placement: 'bottom'}}>
          <div class="ps-4 flex gap-2">
            <HoverCard.Trigger value="tests" class={TRIGGER}>
              Tests
            </HoverCard.Trigger>
            <HoverCard.Trigger value="record" class={TRIGGER}>
              Recording
            </HoverCard.Trigger>
            <HoverCard.Trigger value="inspect" class={TRIGGER}>
              Inspect
            </HoverCard.Trigger>
          </div>
          <HoverCard.Content aria-label="Status" role="group">
            <HoverCard.Context>
              {(api) => <p class="p-3 max-w-64">{CARDS[api().triggerValue ?? '']}</p>}
            </HoverCard.Context>
          </HoverCard.Content>
        </HoverCard.Root>
      </div>
    )
  },
  play: async ({canvasElement}) => {
    const c = within(canvasElement)
    const card = c.getByRole('group', {name: 'Status'})
    await userEvent.click(c.getByRole('button', {name: 'Show Tests'}))
    await waitFor(() => {
      expect(card).toHaveTextContent('Tests pass')
      expect(Math.abs(centreX(card) - centreX(c.getByRole('button', {name: 'Tests'})))).toBeLessThanOrEqual(2)
    })
    await userEvent.click(c.getByRole('button', {name: 'Show Inspect'}))
    await waitFor(() => {
      expect(card).toHaveTextContent('The agent can inspect conciv')
      expect(Math.abs(centreX(card) - centreX(c.getByRole('button', {name: 'Inspect'})))).toBeLessThanOrEqual(2)
    })
  },
}
