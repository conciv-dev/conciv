import type {Meta, StoryObj} from 'storybook-solidjs-vite'
import {For} from 'solid-js'
import {createStore} from 'solid-js/store'
import {expect, within, userEvent, waitFor} from 'storybook/test'
import type {AnchoredListboxRect} from './anchored-listbox.js'
import {HoverCard, type HoverCardHandle} from './hover-card.js'

const meta: Meta<typeof HoverCard> = {title: 'ui-kit-system/HoverCard', component: HoverCard}
export default meta
type Story = StoryObj<typeof HoverCard>

export const Default: Story = {
  render: () => (
    <HoverCard
      label="Context usage"
      trigger={<span class="text-chat-accent-link underline cursor-pointer">Hover me</span>}
    >
      <div class="p-3">
        <div class="text-chat-text-hi font-medium">Context usage</div>
        <div class="text-chat-text-2 mt-1">42% of the window used this turn.</div>
      </div>
    </HoverCard>
  ),
  play: async ({canvasElement}) => {
    const c = within(canvasElement)
    const trigger = c.getByText('Hover me')
    await expect(trigger).toBeVisible()
    await userEvent.hover(trigger)
    await waitFor(() => expect(c.getByText(/42% of the window/)).toBeVisible())
  },
}

type Day = {name: string; requests: number}

const DAYS: Day[] = [
  {name: 'Monday', requests: 12},
  {name: 'Tuesday', requests: 42},
  {name: 'Wednesday', requests: 27},
]
const BAR_WIDTH = 48
const BAR_GAP = 24
const CHART_HEIGHT = 100

function RequestsChart() {
  const [state, setState] = createStore<{anchor: AnchoredListboxRect | undefined; day: Day | undefined}>({
    anchor: undefined,
    day: undefined,
  })
  let card: HoverCardHandle | undefined
  const show = (element: Element, day: Day): void => {
    const {x, y, width, height} = element.getBoundingClientRect()
    setState({anchor: {x, y, width, height}, day})
    card?.reposition()
  }
  const hide = (): void => setState({anchor: undefined, day: undefined})
  return (
    <div>
      <svg width={DAYS.length * (BAR_WIDTH + BAR_GAP)} height={CHART_HEIGHT} role="group" aria-label="Requests per day">
        <For each={DAYS}>
          {(day, index) => (
            <rect
              role="img"
              aria-label={`${day.name}, ${day.requests} requests`}
              tabIndex={0}
              x={index() * (BAR_WIDTH + BAR_GAP)}
              y={CHART_HEIGHT - day.requests * 2}
              width={BAR_WIDTH}
              height={day.requests * 2}
              fill="currentColor"
              class="text-chat-accent focus-ring"
              onPointerEnter={(event) => show(event.currentTarget, day)}
              onPointerLeave={hide}
              onFocus={(event) => show(event.currentTarget, day)}
              onBlur={hide}
            />
          )}
        </For>
      </svg>
      <HoverCard label="Day details" anchor={state.anchor} onClose={hide} ref={(handle) => (card = handle)}>
        <div class="text-chat-text-hi p-3">
          {state.day?.name}: {state.day?.requests} requests
        </div>
      </HoverCard>
    </div>
  )
}

export const AnchoredToMarks: Story = {
  render: () => <RequestsChart />,
  play: async ({canvasElement}) => {
    const canvas = within(canvasElement)
    const chart = canvas.getByRole('group', {name: 'Requests per day'})
    await userEvent.hover(within(chart).getByRole('img', {name: 'Tuesday, 42 requests'}))
    await waitFor(() =>
      expect(canvas.getByRole('group', {name: 'Day details'})).toHaveTextContent('Tuesday: 42 requests'),
    )

    await userEvent.unhover(within(chart).getByRole('img', {name: 'Tuesday, 42 requests'}))
    await waitFor(() => expect(canvas.queryByRole('group', {name: 'Day details'})).not.toBeInTheDocument())

    await userEvent.tab()
    await expect(within(chart).getByRole('img', {name: 'Monday, 12 requests'})).toHaveFocus()
    await waitFor(() =>
      expect(canvas.getByRole('group', {name: 'Day details'})).toHaveTextContent('Monday: 12 requests'),
    )
    await userEvent.tab()
    await waitFor(() =>
      expect(canvas.getByRole('group', {name: 'Day details'})).toHaveTextContent('Tuesday: 42 requests'),
    )

    await userEvent.keyboard('{Escape}')
    await waitFor(() => expect(canvas.queryByRole('group', {name: 'Day details'})).not.toBeInTheDocument())
    await expect(within(chart).getByRole('img', {name: 'Tuesday, 42 requests'})).toHaveFocus()
  },
}
