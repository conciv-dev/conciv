import {Plugin} from '@conciv/backend-plugin-api'

export default Plugin.define({
  id: 'request-shaper',
  async setup(ctx) {
    await ctx.session.hook('prompt', (event) => {
      event.prompt.text = `${event.prompt.text}, from the prompt hook`
    })
    await ctx.session.hook('context', (event) => {
      event.system.push({type: 'text', text: 'Answer in one short sentence.'})
      event.messages.push({role: 'user', content: 'Reminder from the context hook.'})
      event.options.temperature = 0.2
    })
  },
})
