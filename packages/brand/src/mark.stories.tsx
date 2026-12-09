import type {Meta, StoryObj} from 'storybook-solidjs-vite'
import {ConcivMark} from './solid/conciv-lockup.js'
import markWhite from '../assets/marks/mark-white.svg'
import markCharcoal from '../assets/marks/mark-charcoal.svg'
import markCream from '../assets/marks/mark-cream.svg'
import mark16 from '../assets/marks/mark-16.svg'

const meta: Meta<typeof ConcivMark> = {title: 'brand/Mark', component: ConcivMark}
export default meta
type Story = StoryObj<typeof ConcivMark>

const CAPTION = 'text-xs text-chat-text-muted'

export const Tones: Story = {
  render: () => (
    <div class="flex gap-6 items-center">
      <figure class="flex flex-col gap-2 items-center">
        <ConcivMark class="h-16 w-16" />
        <figcaption class={CAPTION}>crimson</figcaption>
      </figure>
      <figure class="flex flex-col gap-2 items-center">
        <div class="p-2 rounded" style={{background: '#15161A'}}>
          <img src={markWhite} alt="conciv mark, mono, white ink" class="h-16 w-16 block" />
        </div>
        <figcaption class={CAPTION}>mono</figcaption>
      </figure>
      <figure class="flex flex-col gap-2 items-center">
        <div class="p-2 rounded" style={{background: '#F3EEE4'}}>
          <img src={markCharcoal} alt="conciv mark, charcoal" class="h-16 w-16 block" />
        </div>
        <figcaption class={CAPTION}>charcoal</figcaption>
      </figure>
      <figure class="flex flex-col gap-2 items-center">
        <div class="p-2 rounded" style={{background: '#15161A'}}>
          <img src={markCream} alt="conciv mark, cream" class="h-16 w-16 block" />
        </div>
        <figcaption class={CAPTION}>cream</figcaption>
      </figure>
    </div>
  ),
}

export const Sizes: Story = {
  render: () => (
    <div class="flex gap-6 items-end">
      <figure class="flex flex-col gap-2 items-center">
        <ConcivMark class="h-32 w-32" />
        <figcaption class={CAPTION}>128px</figcaption>
      </figure>
      <figure class="flex flex-col gap-2 items-center">
        <ConcivMark class="h-16 w-16" />
        <figcaption class={CAPTION}>64px</figcaption>
      </figure>
      <figure class="flex flex-col gap-2 items-center">
        <ConcivMark class="h-8 w-8" />
        <figcaption class={CAPTION}>32px</figcaption>
      </figure>
      <figure class="flex flex-col gap-2 items-center">
        <img src={mark16} alt="conciv mark, 16px cut" class="h-4 w-4" />
        <figcaption class={CAPTION}>16px (favicon cut, fused ears)</figcaption>
      </figure>
    </div>
  ),
}
