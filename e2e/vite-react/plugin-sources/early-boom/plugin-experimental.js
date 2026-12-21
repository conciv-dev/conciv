const {Slot} = require('@conciv/frontend-plugin-api')

module.exports = {
  default: {
    enforce: 'pre',
    beforeRegister: () => {
      if (new URLSearchParams(window.location.search).has('early'))
        throw new Error('early-boom: the early half exploded')
    },
    setup(ctx) {
      ctx.add(Slot, {
        at: 'window.bottom',
        render: () => Object.assign(document.createElement('p'), {textContent: 'early boom still set up'}),
      })
    },
  },
}
