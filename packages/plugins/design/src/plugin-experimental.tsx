import {Plugin, SettingsPage, Style, ToolRegistry} from '@conciv/frontend-plugin-api'
import {Page, PageOperation, type PageCapture} from '@conciv/frontend-plugin-api/page'
import pluginCss from './.generated/css.js'
import {FIGMA_KEY_SETTINGS} from './key/figma-key-model.js'
import {DesignGetFailed, FigmaKeySettings} from './key/figma-key-views.js'
import {MEASURE_OPERATION, PICTURES_OPERATION, ROUTE_OPERATION, SHOTS_OPERATION} from './model/live.js'
import {createPageOperations} from './page/operations.js'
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
    const operations = createPageOperations({rules: tolerances, capture, lifetime: ctx.signal})
    ctx.add(PageOperation, {name: MEASURE_OPERATION, run: operations.measure})
    ctx.add(PageOperation, {name: SHOTS_OPERATION, run: operations.shots})
    ctx.add(PageOperation, {name: PICTURES_OPERATION, run: operations.pictures})
    ctx.add(PageOperation, {name: ROUTE_OPERATION, run: operations.route})
  },
})

export default design
