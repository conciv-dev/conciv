const {defineBundlerHook, Slot} = require('@conciv/frontend-plugin-api')

module.exports = {
  default: {
    enforce: 'pre',
    hooks: defineBundlerHook((ctx) =>
      ctx.inject(() => {
        if (new URLSearchParams(window.location.search).has('hook')) throw new Error('hook-boom: the hook exploded')
      }),
    ),
    setup(ctx) {
      ctx.add(Slot, {
        at: 'window.bottom',
        render: () => Object.assign(document.createElement('p'), {textContent: 'hook boom still set up'}),
      })
    },
  },
}
