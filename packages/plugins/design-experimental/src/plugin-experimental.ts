import {Plugin} from '@conciv/frontend-plugin-api'
import {PageOperation} from '@conciv/frontend-plugin-api/page'
import {MEASURE_OPERATION, MeasureInputSchema} from './page/measurement.js'
import {measurePage} from './page/runtime.js'

const designExperimental: Plugin.Definition = Plugin.define({
  setup(ctx) {
    ctx.add(PageOperation, {
      name: MEASURE_OPERATION,
      run: async (input) => measurePage(MeasureInputSchema.parse(input)),
    })
  },
})

export default designExperimental
