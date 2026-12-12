import type {Meta, StoryObj} from 'storybook-solidjs-vite'
import {createSignal, For, Show, type JSX} from 'solid-js'
import {Dynamic} from 'solid-js/web'
import {createStore} from 'solid-js/store'
import {expect, within, userEvent, waitFor} from 'storybook/test'
import Strikethrough from 'lucide-solid/icons/strikethrough'
import Italic from 'lucide-solid/icons/italic'
import Underline from 'lucide-solid/icons/underline'
import Link from 'lucide-solid/icons/link'
import Code from 'lucide-solid/icons/code'
import {Button, buttonClass} from './button.js'
import {EnvironmentProvider} from './environment.js'
import {Kbd} from './kbd.js'
import {Tooltip} from './tooltip.js'

type ToolbarArgs = {openDelay: number; warmWindow: number}

const meta: Meta = {title: 'ui-kit-system/Tooltip'}
export default meta
type Story = StoryObj
type ToolbarStory = StoryObj<ToolbarArgs>

export const Default: Story = {
  render: () => {
    const [content, setContent] = createSignal<HTMLElement>()
    return (
      <>
        <Tooltip.Root openDelay={0} closeDelay={0}>
          <Tooltip.Trigger class="color-primary underline cursor-pointer">Reload</Tooltip.Trigger>
          <Tooltip.Content ref={setContent}>Regenerate this response</Tooltip.Content>
        </Tooltip.Root>
        <p>{content() ? 'Content ref attached' : 'Content ref missing'}</p>
      </>
    )
  },
  play: async ({canvasElement}) => {
    const c = within(canvasElement)
    const page = within(canvasElement.ownerDocument.body)
    await userEvent.hover(c.getByText('Reload'))
    await waitFor(() => expect(page.getByText('Regenerate this response')).toBeVisible())
    await expect(c.getByText('Content ref attached')).toBeVisible()
  },
}

const FORMATTING = [
  {label: 'Strikethrough', shortcut: '⌘⇧X', Icon: Strikethrough},
  {label: 'Italic', shortcut: '⌘I', Icon: Italic},
  {label: 'Underline', shortcut: '⌘U', Icon: Underline},
  {label: 'Insert link to another page', shortcut: '⌘K', Icon: Link},
  {label: 'Code', shortcut: undefined, Icon: Code},
]

export const Toolbar: ToolbarStory = {
  args: {openDelay: 1200, warmWindow: 600},
  argTypes: {
    openDelay: {control: {type: 'range', min: 0, max: 2000, step: 50}},
    warmWindow: {control: {type: 'range', min: 0, max: 2000, step: 50}},
  },
  render: (args) => (
    <div role="toolbar" aria-label="Formatting" class="pt-12 flex gap-1">
      <Tooltip.Provider openDelay={args.openDelay} warmWindow={args.warmWindow}>
        <For each={FORMATTING}>
          {(item) => (
            <Tooltip.Root>
              <Tooltip.Trigger
                asChild={(triggerProps) => (
                  <Button {...triggerProps()} variant="ghost" size="icon" aria-label={item.label}>
                    <Dynamic component={item.Icon} aria-hidden="true" />
                  </Button>
                )}
              />
              <Tooltip.Content>
                {item.label}
                <Show when={item.shortcut}>{(shortcut) => <Kbd>{shortcut()}</Kbd>}</Show>
              </Tooltip.Content>
            </Tooltip.Root>
          )}
        </For>
      </Tooltip.Provider>
    </div>
  ),
  play: async ({canvasElement}) => {
    const c = within(canvasElement)
    const page = within(canvasElement.ownerDocument.body)
    const strikethrough = c.getByRole('button', {name: 'Strikethrough'})
    const italic = c.getByRole('button', {name: 'Italic'})
    const underline = c.getByRole('button', {name: 'Underline'})
    await expect(page.queryAllByRole('tooltip', {hidden: true})).toHaveLength(0)

    await userEvent.tab()
    await expect(strikethrough).toHaveFocus()
    const label = await page.findByRole('tooltip')
    await expect(label).toHaveTextContent('Strikethrough')
    await expect(page.getAllByRole('tooltip', {hidden: true})).toHaveLength(1)

    await userEvent.hover(italic)
    await waitFor(() => expect(page.getByRole('tooltip')).toHaveTextContent('Italic'))
    await expect(page.getByRole('tooltip')).toBe(label)
    await expect(page.getAllByRole('tooltip', {hidden: true})).toHaveLength(1)
    await expect(italic).toHaveAttribute('aria-describedby', label.id)
    await expect(italic).toHaveAccessibleDescription('Italic ⌘I')

    await userEvent.unhover(italic)
    await waitFor(() => expect(page.queryByRole('tooltip')).toBeNull())

    await userEvent.hover(underline)
    const reopened = await page.findByRole('tooltip')
    await expect(reopened).toHaveTextContent('Underline')
    await expect(underline).toHaveAttribute('aria-describedby', reopened.id)
    await expect(reopened).toBeVisible()

    await userEvent.hover(italic)
    await userEvent.hover(c.getByRole('button', {name: 'Insert link to another page'}))
    await userEvent.hover(c.getByRole('button', {name: 'Code'}))
    await waitFor(() => expect(page.getByRole('tooltip').textContent).toBe('Code'))
    await expect(page.getAllByRole('tooltip', {hidden: true})).toHaveLength(1)
  },
}

const TRIGGER = buttonClass({variant: 'outline', size: 'sm'})

const EDIT = [
  {name: 'Copy', tip: 'Copy the selection'},
  {name: 'Paste', tip: 'Paste the clipboard'},
  {name: 'Cut', tip: 'Cut the selection'},
]

const FORMAT = [
  {name: 'Bold', tip: 'Bold text'},
  {name: 'Italic', tip: 'Italic text'},
]

type OneTooltipDemo = {log: string[]; pinned: boolean; dismissable: boolean; copied: boolean}

function OneTooltipDemo(): JSX.Element {
  const [demo, setDemo] = createStore<OneTooltipDemo>({log: [], pinned: false, dismissable: true, copied: false})
  const record = (name: string) => (details: {open: boolean}) =>
    setDemo('log', (log) => [...log, `${name} ${details.open ? 'opened' : 'closed'}`])
  return (
    <EnvironmentProvider>
      <div class="pt-12 flex flex-col gap-4 items-start">
        <div role="toolbar" aria-label="Edit" class="flex gap-2">
          <For each={EDIT}>
            {(item) => (
              <Tooltip.Root onOpenChange={record(item.name)}>
                <Tooltip.Trigger class={TRIGGER}>{item.name}</Tooltip.Trigger>
                <Tooltip.Content>{item.tip}</Tooltip.Content>
              </Tooltip.Root>
            )}
          </For>
          <Tooltip.Root disabled onOpenChange={record('Locked')}>
            <Tooltip.Trigger class={TRIGGER}>Locked</Tooltip.Trigger>
            <Tooltip.Content>Locked for editing</Tooltip.Content>
          </Tooltip.Root>
          <Tooltip.Root
            open={demo.pinned}
            onOpenChange={(details) => {
              record('Pinned')(details)
              setDemo('pinned', details.open)
            }}
          >
            <Tooltip.Trigger class={TRIGGER}>Pinned</Tooltip.Trigger>
            <Tooltip.Content>Pinned by its owner</Tooltip.Content>
          </Tooltip.Root>
          <Show when={demo.dismissable}>
            <Tooltip.Root closeOnClick={false} onOpenChange={record('Dismiss')}>
              <Tooltip.Trigger class={TRIGGER} onClick={() => setDemo('dismissable', false)}>
                Dismiss
              </Tooltip.Trigger>
              <Tooltip.Content>Removes this button</Tooltip.Content>
            </Tooltip.Root>
          </Show>
          <Tooltip.Root closeOnClick={false}>
            <Tooltip.Trigger class={TRIGGER} onClick={() => setDemo('copied', true)}>
              Link
            </Tooltip.Trigger>
            <Tooltip.Content>{demo.copied ? 'Copied' : 'Copy link'}</Tooltip.Content>
          </Tooltip.Root>
        </div>
        <Tooltip.Provider warmWindow={0}>
          <div role="toolbar" aria-label="Format" class="flex gap-2">
            <For each={FORMAT}>
              {(item) => (
                <Tooltip.Root>
                  <Tooltip.Trigger class={TRIGGER}>{item.name}</Tooltip.Trigger>
                  <Tooltip.Content>{item.tip}</Tooltip.Content>
                </Tooltip.Root>
              )}
            </For>
          </div>
        </Tooltip.Provider>
        <div role="region" aria-label="Rows" class="pt-10 h-16 overflow-y-auto">
          <div class="h-48">
            <Tooltip.Root>
              <Tooltip.Trigger class={TRIGGER}>Row</Tooltip.Trigger>
              <Tooltip.Content>Follows its row</Tooltip.Content>
            </Tooltip.Root>
          </div>
        </div>
        <output aria-label="Open changes">{demo.log.join(', ')}</output>
      </div>
    </EnvironmentProvider>
  )
}

export const OneTooltip: Story = {
  render: () => <OneTooltipDemo />,
  play: async ({canvasElement}) => {
    const c = within(canvasElement)
    const page = within(canvasElement.ownerDocument.body)
    const button = (name: string) => c.getByRole('button', {name})
    const log = c.getByRole('status', {name: 'Open changes'})
    const top = (element: Element) => element.getBoundingClientRect().top
    const gap = () => top(button('Row')) - page.getByRole('tooltip').getBoundingClientRect().bottom
    const shows = async (text: string) => {
      await waitFor(() => expect(page.getByRole('tooltip')).toHaveTextContent(text))
      await expect(page.getAllByRole('tooltip')).toHaveLength(1)
    }
    const hidden = () => waitFor(() => expect(page.queryByRole('tooltip')).toBeNull())

    await userEvent.hover(button('Copy'))
    await shows('Copy the selection')

    await userEvent.unhover(button('Copy'))
    await hidden()
    await userEvent.hover(button('Paste'))
    await shows('Paste the clipboard')
    await userEvent.unhover(button('Paste'))
    await hidden()

    await userEvent.hover(button('Bold'))
    await shows('Bold text')
    await userEvent.unhover(button('Bold'))
    await hidden()
    await userEvent.hover(button('Italic'))
    await shows('Italic text')
    await userEvent.unhover(button('Italic'))
    await hidden()

    await userEvent.tab()
    await expect(button('Copy')).toHaveFocus()
    await shows('Copy the selection')
    await userEvent.keyboard('{Escape}')
    await hidden()

    await userEvent.hover(button('Paste'))
    await shows('Paste the clipboard')
    await userEvent.pointer({keys: '[MouseLeft>]', target: button('Paste')})
    await hidden()

    await userEvent.pointer([
      {keys: '[TouchA>]', target: button('Copy'), coords: {clientX: 10, clientY: 10}},
      {pointerName: 'TouchA', coords: {clientX: 21, clientY: 10}},
      {keys: '[/TouchA]'},
    ])
    await userEvent.pointer({keys: '[TouchA>]', target: button('Cut')})
    await shows('Cut the selection')
    await expect(log).toHaveTextContent(
      /^Copy opened, Copy closed, Paste opened, Paste closed, Copy opened, Copy closed, Paste opened, Paste closed, Cut opened$/,
    )
    await userEvent.pointer({keys: '[/TouchA]', target: button('Cut')})
    await userEvent.keyboard('{Escape}')
    await hidden()
    await userEvent.pointer({keys: '[/MouseLeft]', target: button('Paste')})

    await userEvent.hover(button('Locked'))
    await expect(page.queryByRole('tooltip')).toBeNull()
    await userEvent.hover(button('Pinned'))
    await shows('Pinned by its owner')
    await expect(log).toHaveTextContent(/Cut opened, Cut closed, Pinned opened$/)

    await userEvent.hover(button('Dismiss'))
    await shows('Removes this button')
    await userEvent.click(button('Dismiss'))
    await expect(c.queryByRole('button', {name: 'Dismiss'})).toBeNull()
    await hidden()

    await userEvent.hover(button('Row'))
    await shows('Follows its row')
    await waitFor(() => expect(gap()).toBeGreaterThanOrEqual(0))
    await waitFor(() => expect(gap()).toBeLessThan(16))
    const row = top(button('Row'))
    const attached = gap()
    c.getByRole('region', {name: 'Rows'}).scrollBy({top: 8})
    await waitFor(() => expect(top(button('Row'))).toBeLessThan(row))
    await waitFor(() => expect(gap()).toBeCloseTo(attached, 0))
    await shows('Follows its row')

    await userEvent.hover(button('Copy'))
    await expect(page.getByRole('tooltip')).toHaveTextContent('Copy the selection')
    await expect(page.getAllByRole('tooltip')).toHaveLength(1)
    await userEvent.hover(button('Paste'))
    await expect(page.getByRole('tooltip')).toHaveTextContent('Paste the clipboard')
    await expect(page.getAllByRole('tooltip')).toHaveLength(1)
    await waitFor(() => expect(page.getByRole('tooltip')).not.toHaveTextContent('Copy the selection'))
    await expect(button('Paste')).toHaveAccessibleDescription('Paste the clipboard')

    await userEvent.hover(button('Link'))
    await shows('Copy link')
    await userEvent.click(button('Link'))
    await shows('Copied')
    await expect(button('Link')).toHaveAccessibleDescription('Copied')
  },
}

export const LeanAndFuse: Story = {
  render: () => (
    <EnvironmentProvider>
      <Tooltip.Provider lean={6} fuse>
        <div role="toolbar" aria-label="Edit" class="pt-12 flex gap-2">
          <For each={EDIT}>
            {(item) => (
              <Tooltip.Root>
                <Tooltip.Trigger class={TRIGGER}>{item.name}</Tooltip.Trigger>
                <Tooltip.Content>{item.tip}</Tooltip.Content>
              </Tooltip.Root>
            )}
          </For>
        </div>
      </Tooltip.Provider>
    </EnvironmentProvider>
  ),
  play: async ({canvasElement}) => {
    const c = within(canvasElement)
    const page = within(canvasElement.ownerDocument.body)

    await userEvent.hover(c.getByRole('button', {name: 'Copy'}))
    await waitFor(() => expect(page.getByRole('tooltip')).toHaveTextContent('Copy the selection'))
    await userEvent.hover(c.getByRole('button', {name: 'Cut'}))
    await expect(page.getByRole('tooltip')).toHaveTextContent('Cut the selection')
    await expect(page.getAllByRole('tooltip')).toHaveLength(1)
    await waitFor(() => expect(page.getByRole('tooltip')).not.toHaveTextContent('Copy the selection'))
  },
}
