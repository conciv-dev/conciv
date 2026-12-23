const {Slot} = require('@conciv/frontend-plugin-api')

module.exports = {
  default: {
    enforce: 'pre',
    setup(ctx) {
      ctx.add(Slot, {
        at: 'window.bottom',
        render: () => Object.assign(document.createElement('p'), {textContent: 'hook boom still set up'}),
      })
    },
  },
}
