import type {Meta, StoryObj} from 'storybook-solidjs-vite'
import {linkOptions} from '@tanstack/solid-router'
import type {SessionStatus} from '@conciv/ui-kit-chat'
import {StatusBar, type StatusBarView} from './status-bar.js'

const meta: Meta<typeof StatusBar> = {title: 'conciv/pane/StatusBar', component: StatusBar}
export default meta
type Story = StoryObj<typeof StatusBar>

const views: StatusBarView[] = [
  {id: 'chat', label: 'Chat', link: linkOptions({to: '/panel/$sessionId', params: {sessionId: 'story'}})},
  {
    id: 'activity',
    label: 'Activity',
    icon: 'message-square',
    link: linkOptions({to: '/panel/$sessionId/$view', params: {sessionId: 'story', view: 'activity'}}),
  },
]

function statusStory(status: SessionStatus, diff = {files: 3, adds: 42, dels: 11}, elapsedLabel = '02:14'): Story {
  return {
    render: () => (
      <StatusBar
        status={status}
        elapsedLabel={elapsedLabel}
        diff={diff}
        views={views}
        activeView="chat"
        onSelectView={() => {}}
      />
    ),
  }
}

export const Unstarted: Story = statusStory({kind: 'unstarted', label: ''}, {files: 0, adds: 0, dels: 0}, '--')
export const Running: Story = statusStory({kind: 'running', label: 'RUNNING'})
export const RunningQueued: Story = statusStory({kind: 'running', label: 'RUNNING 1/3'})
export const Waiting: Story = statusStory({kind: 'waiting', label: 'WAITING'})
export const Failed: Story = statusStory({kind: 'failed', label: 'FAILED'})
export const Done: Story = statusStory({kind: 'done', label: 'DONE'}, {files: 0, adds: 0, dels: 0}, '05:41')
