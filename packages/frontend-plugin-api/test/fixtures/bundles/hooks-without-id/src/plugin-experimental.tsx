import {Plugin} from '@conciv/frontend-plugin-api'

export default Plugin.define({
  enforce: 'pre',
  beforeRegister: () => void window.dispatchEvent(new Event('conciv-fixture')),
  setup() {},
})
