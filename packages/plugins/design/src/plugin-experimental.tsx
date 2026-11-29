import {onCleanup} from 'solid-js'
import {ManagedRuntime} from 'effect'
import {Plugin, SettingsPage, Style, ToolRegistry} from '@conciv/frontend-plugin-api'
import {Page, PageOperation, type PageCapture} from '@conciv/frontend-plugin-api/page'
import pluginCss from './.generated/css.js'
import {FIGMA_KEY_SETTINGS} from './key/figma-key-model.js'
import {DesignGetFailed, FigmaKeySettings} from './key/figma-key-views.js'
import {MEASURE_OPERATION, PICTURES_OPERATION, ROUTE_OPERATION, SHOTS_OPERATION} from './model/live.js'
import {
  measureOperation,
  pageOperationsLayer,
  picturesOperation,
  routeOperation,
  shotsOperation,
} from './page/operations.js'
import {tolerances} from './tolerances.js'

const NO_CAPTURE: PageCapture = {exclude: '', plugins: []}

const design: Plugin.Definition = Plugin.define({
  setup(ctx) {
    ctx.add(Style, pluginCss)
    ctx.add(SettingsPage, {
      id: FIGMA_KEY_SETTINGS,
      title: 'Figma',
      icon: 'lock',
      entries: [{id: 'figma-api-key', title: 'Figma API key', keywords: 'figma key token design'}],
      render: () => <FigmaKeySettings />,
    })
    ctx.add(ToolRegistry, {name: 'design_get', errorComponent: DesignGetFailed})

    const page = ctx.use(Page)
    const capture = (): PageCapture => {
      const live = page()
      return live.status === 'active' ? live.value.capture : NO_CAPTURE
    }
    const runtime = ManagedRuntime.make(pageOperationsLayer({rules: tolerances, capture}))
    runtime.runSync(runtime.contextEffect)
    onCleanup(() => void runtime.dispose())
    const measure = measureOperation({rules: tolerances, capture})
    ctx.add(PageOperation, {
      name: MEASURE_OPERATION,
      run: (input, signal) => runtime.runPromise(measure(input), {signal}),
    })
    ctx.add(PageOperation, {
      name: SHOTS_OPERATION,
      run: (input, signal) => runtime.runPromise(shotsOperation(input), {signal}),
    })
    ctx.add(PageOperation, {
      name: PICTURES_OPERATION,
      run: (input, signal) => runtime.runPromise(picturesOperation(input), {signal}),
    })
    ctx.add(PageOperation, {
      name: ROUTE_OPERATION,
      run: (_input, signal) =>
        runtime.runPromise(
          routeOperation(() => location.pathname),
          {signal},
        ),
    })
  },
})

export default design
