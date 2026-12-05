import type {Meta, StoryObj} from 'storybook-solidjs-vite'
import {expect, within} from 'storybook/test'
import {Stat} from './stat.js'

const meta: Meta = {title: 'ui-kit-system/Stat'}
export default meta
type Story = StoryObj

export const GroupOfFour: Story = {
  render: () => (
    <div class="w-120">
      <Stat.Group>
        <Stat.Root>
          <Stat.Label>Cost</Stat.Label>
          <Stat.ValueText>
            4.82
            <Stat.ValueUnit>USD</Stat.ValueUnit>
          </Stat.ValueText>
        </Stat.Root>
        <Stat.Root>
          <Stat.Label>Runs</Stat.Label>
          <Stat.ValueText>128</Stat.ValueText>
          <Stat.HelpText>
            <Stat.UpIndicator />
            12% from yesterday
          </Stat.HelpText>
        </Stat.Root>
        <Stat.Root>
          <Stat.Label>Failed runs</Stat.Label>
          <Stat.ValueText>3</Stat.ValueText>
        </Stat.Root>
        <Stat.Root>
          <Stat.Label>Errors</Stat.Label>
          <Stat.ValueText>0</Stat.ValueText>
        </Stat.Root>
      </Stat.Group>
    </div>
  ),
  play: async ({canvasElement}) => {
    const canvas = within(canvasElement)
    await expect(canvas.getAllByRole('term').map((term) => term.textContent)).toEqual([
      'Cost',
      'Runs',
      'Failed runs',
      'Errors',
    ])
    await expect(canvas.getByText('USD')).toBeVisible()
    await expect(canvas.getByText('128')).toBeVisible()
    await expect(canvas.getByText('Up')).toBeInTheDocument()
    await expect(canvas.getByText('12% from yesterday', {exact: false})).toBeVisible()
  },
}
