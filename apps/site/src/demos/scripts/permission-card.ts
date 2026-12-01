import {playTurns} from '../play-turns'

export default playTurns({
  title: 'Your tool asks for permission',
  notes: {app: 'the page does not change', panel: 'release_ship asks first, you allow it once'},
  screen: 'panel',
  stats: ['step', 'tools', 'pageChanges', 'time'],
  services: {tools: {release_ship: {ask: 'release_ship 1.2.0', result: {shipped: '1.2.0'}}}},
  turns: [
    {
      prompt: 'Ship the release.',
      replies: [
        {kind: 'tool', name: 'release_ship', step: 'Ships the release', input: {version: '1.2.0'}, asks: true},
        {kind: 'text', text: 'Shipped **1.2.0**. The tool asked first, and ran only after you allowed it.'},
      ],
    },
  ],
})
