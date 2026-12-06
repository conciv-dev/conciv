import {describe, expect} from 'vitest'
import {test} from '../utils/engine-test.js'
import {TestLLM} from '../utils/engine.js'

describe('offered tools', () => {
  test.for<{effect: 'allow' | 'deny'; offered: boolean}>([
    {effect: 'allow', offered: true},
    {effect: 'deny', offered: false},
  ])(
    'a plugin tool the permission rules $effect is offered to the agent: $offered',
    async ({effect, offered}, {createEngine}) => {
      const engine = await createEngine({
        plugins: ['./test/fixtures/plugins/weather'],
        permission: {weather_alerts: effect},
      })
      await engine.reply(TestLLM.text('No alerts today'))

      await engine.session.send('Any weather alerts in Lisbon?')

      const [request] = await engine.requests()
      const names = request?.tools.map((tool) => tool.name)
      expect(names).toContain('execute_typescript')
      expect(names).toContain('discover_tools')
      expect(names?.includes('weather_alerts')).toBe(offered)
    },
  )
})
