import {For} from 'solid-js'
import type {Meta, StoryObj} from 'storybook-solidjs-vite'
import {Loader, type LoaderSize} from './loader.js'

const meta: Meta = {title: 'ui-kit-system/Loader'}
export default meta
type Story = StoryObj

const SIZES: LoaderSize[] = ['sm', 'md', 'lg']

export const Default: Story = {
  render: () => (
    <Loader.Root translations={{value: () => 'Loading conciv'}}>
      <Loader.Indicator />
      <Loader.Text>
        <Loader.Label>Loading conciv…</Loader.Label>
        <Loader.Description>Restoring your session and its transcript.</Loader.Description>
      </Loader.Text>
    </Loader.Root>
  ),
}

export const Sizes: Story = {
  render: () => (
    <div class="flex flex-wrap gap-4 items-start">
      <For each={SIZES}>
        {(size) => (
          <Loader.Root size={size} translations={{value: () => `Loading ${size}`}}>
            <Loader.Indicator />
            <Loader.Text>
              <Loader.Label>Loading conciv…</Loader.Label>
              <Loader.Description>Size {size}</Loader.Description>
            </Loader.Text>
          </Loader.Root>
        )}
      </For>
    </div>
  ),
}

export const TitleOnly: Story = {
  render: () => (
    <Loader.Root size="sm" translations={{value: () => 'Loading conciv'}}>
      <Loader.Indicator />
      <Loader.Text>
        <Loader.Label>Loading conciv…</Loader.Label>
      </Loader.Text>
    </Loader.Root>
  ),
}

export const OnAccent: Story = {
  render: () => (
    <div class="color-inverted rounded-xl bg-primary">
      <Loader.Root translations={{value: () => 'Loading conciv'}}>
        <Loader.Indicator />
        <Loader.Text>
          <Loader.Label>Loading conciv…</Loader.Label>
          <Loader.Description>The orb is drawn in currentColor, so it inherits any surface.</Loader.Description>
        </Loader.Text>
      </Loader.Root>
    </div>
  ),
}

export const SwappedIndicator: Story = {
  render: () => (
    <Loader.Root translations={{value: () => 'Loading conciv'}}>
      <Loader.Indicator class="grid place-items-center">
        <span class="border-2 border-base border-t-primary rounded-pill size-6 animate-spin animate-duration-850 motion-reduce:animate-none" />
      </Loader.Indicator>
      <Loader.Text>
        <Loader.Label>Loading conciv…</Loader.Label>
        <Loader.Description>Any children replace the default orb.</Loader.Description>
      </Loader.Text>
    </Loader.Root>
  ),
}

export const Bare: Story = {
  render: () => (
    <div class="color-muted px-2.5 py-2 border border-base rounded-lg inline-flex gap-2 items-center">
      <Loader.Root size="sm" bare translations={{value: () => 'Installing the plugin'}}>
        <Loader.Indicator class="size-3.5" />
      </Loader.Root>
      <span class="text-xs">Installing the plugin</span>
    </div>
  ),
}
