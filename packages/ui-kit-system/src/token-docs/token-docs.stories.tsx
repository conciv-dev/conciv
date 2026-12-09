import type {Meta, StoryObj} from 'storybook-solidjs-vite'
import type {JSX} from 'solid-js'
import {Colors, Durations, Easing, Fonts, FontSizes, Radius, Shadows, TokenTheme} from './token-blocks.js'

const meta: Meta = {title: 'Foundations/Tokens', parameters: {layout: 'fullscreen'}}
export default meta
type Story = StoryObj

function Section(props: {title: string; children: JSX.Element}) {
  return (
    <section class="flex flex-col gap-2">
      <h2 class="text-chat-lg color-base font-medium">{props.title}</h2>
      {props.children}
    </section>
  )
}

function Code(props: {children: string}) {
  return <code class="color-base font-chat-mono">{props.children}</code>
}

const SENTENCE = 'text-chat-body color-muted'

export const Page: Story = {
  decorators: [
    (Story) => (
      <TokenTheme>
        <Story />
      </TokenTheme>
    ),
  ],
  render: () => (
    <div class="flex flex-col gap-10">
      <header class="flex flex-col gap-2">
        <h1 class="text-chat-xl color-base font-medium">Tokens</h1>
        <p class={SENTENCE}>
          Every value below is read from the uno preset and shown in the theme picked in the toolbar. Write the class in
          the Class column; click the copy button to copy it.
        </p>
      </header>
      <Section title="Colors">
        <p class={SENTENCE}>
          Colors come from the skin, so a class keeps its meaning in every theme: <Code>bg-</Code> classes fill a box,{' '}
          <Code>color-</Code> classes color text, <Code>border-</Code> classes color an edge, and the status names also
          work after <Code>border-</Code> and <Code>ring-</Code>.
        </p>
        <Colors />
      </Section>
      <Section title="Radius">
        <p class={SENTENCE}>
          Radius rounds the corners of a box: inline controls take the small steps, floating surfaces the{' '}
          <Code>surface</Code> steps.
        </p>
        <Radius />
      </Section>
      <Section title="Shadows">
        <p class={SENTENCE}>Shadows lift a box off the surface below it.</p>
        <Shadows />
      </Section>
      <Section title="Fonts">
        <p class={SENTENCE}>Fonts set the typeface of a block of text.</p>
        <Fonts />
      </Section>
      <Section title="Font sizes">
        <p class={SENTENCE}>Font sizes set the size and line height of text.</p>
        <FontSizes />
      </Section>
      <Section title="Easing">
        <p class={SENTENCE}>Easing sets the curve of a transition; hover a row to see it move.</p>
        <Easing />
      </Section>
      <Section title="Durations">
        <p class={SENTENCE}>Durations set how long a transition takes.</p>
        <Durations />
      </Section>
    </div>
  ),
}
