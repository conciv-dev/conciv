import {FakeLLM} from '@internal/test-utils'
import type {SimulatedScript} from '../start-simulated-playground'

export default {
  prompt: 'What does the button on this page do?',
  steps: [
    {label: 'Reads the button', holdMs: 1800, reply: FakeLLM.execute('read_button', 'page_text', {selector: 'button'})},
    {label: 'Clicks it', holdMs: 2400, reply: FakeLLM.execute('click_button', 'page_click', {selector: 'button'})},
    {label: 'Reads it again', holdMs: 2400, reply: FakeLLM.execute('read_again', 'page_text', {selector: 'button'})},
    {
      label: 'Replies',
      holdMs: 2400,
      reply: FakeLLM.text(
        'It counts clicks. The button read **Count is 0**. I clicked it once, and now it reads **Count is 1**.',
      ),
    },
  ],
} satisfies SimulatedScript
