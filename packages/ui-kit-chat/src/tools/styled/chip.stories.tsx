import {For, type JSX} from 'solid-js'
import type {Meta, StoryObj} from 'storybook-solidjs-vite'
import {expect, within, userEvent, waitFor} from 'storybook/test'
import {STORY_CARD_FRAME} from '../../story-classes.fixtures.js'
import {Chip, ChipGroup, ChipRow} from './chip.js'

const meta: Meta = {title: 'ui-kit-chat/styled/Chip'}
export default meta
type Story = StoryObj

const TONES = ['neutral', 'accent', 'success', 'danger'] as const

function frame(child: JSX.Element): JSX.Element {
  return <div class={`${STORY_CARD_FRAME} w-136`}>{child}</div>
}

export const FieldKind: Story = {
  render: () =>
    frame(
      <ChipRow>
        <For each={TONES}>{(tone) => <Chip kind="field" tone={tone} name={tone} value={`${tone} value`} />}</For>
      </ChipRow>,
    ),
  play: async ({canvasElement}) => {
    const canvas = within(canvasElement)
    for (const tone of TONES) {
      await expect(canvas.getByText(tone)).toBeVisible()
      await expect(canvas.getByText(`${tone} value`)).toBeVisible()
    }
  },
}

export const PillKind: Story = {
  render: () =>
    frame(
      <ChipGroup>
        <For each={TONES}>{(tone) => <Chip kind="pill" tone={tone} value={`pill-${tone}`} />}</For>
      </ChipGroup>,
    ),
  play: async ({canvasElement}) => {
    const canvas = within(canvasElement)
    for (const tone of TONES) {
      await expect(canvas.getByText(`pill-${tone}`)).toBeVisible()
    }
  },
}

export const PillWithTooltip: Story = {
  render: () => frame(<Chip kind="pill" tone="accent" value="npm run build" tooltip="Runs the project build script" />),
  play: async ({canvasElement}) => {
    const canvas = within(canvasElement)
    const page = within(canvasElement.ownerDocument.body)
    await userEvent.hover(canvas.getByRole('button', {name: 'npm run build'}))
    await waitFor(() => expect(page.getByText('Runs the project build script')).toBeVisible())
  },
}

export const FieldWithTooltip: Story = {
  render: () =>
    frame(<Chip kind="field" name="selector" value="#submit" tooltip="The CSS selector that was matched" />),
  play: async ({canvasElement}) => {
    const canvas = within(canvasElement)
    const page = within(canvasElement.ownerDocument.body)
    await userEvent.hover(canvas.getByRole('button', {name: 'selector #submit'}))
    await waitFor(() => expect(page.getByText('The CSS selector that was matched')).toBeVisible())
  },
}

const LONG_PILL = 'http://localhost:3000/settings/billing/invoices/2026/november?tab=details&sort=desc'

export const PillLongValue: Story = {
  render: () =>
    frame(
      <div class="w-48">
        <Chip kind="pill" value={LONG_PILL} />
      </div>,
    ),
  play: async ({canvasElement}) => {
    const canvas = within(canvasElement)
    const page = within(canvasElement.ownerDocument.body)
    await userEvent.hover(canvas.getByText(LONG_PILL))
    await waitFor(() => expect(page.getByRole('tooltip')).toHaveTextContent(LONG_PILL), {timeout: 2000})
  },
}

export const FieldLongValue: Story = {
  render: () =>
    frame(
      <div class="w-48">
        <ChipRow>
          <Chip kind="field" name="url" value={LONG_PILL} />
        </ChipRow>
      </div>,
    ),
  play: async ({canvasElement}) => {
    const canvas = within(canvasElement)
    const page = within(canvasElement.ownerDocument.body)
    await userEvent.hover(canvas.getByText(LONG_PILL))
    await waitFor(() => expect(page.getByRole('tooltip')).toHaveTextContent(LONG_PILL), {timeout: 2000})
  },
}
