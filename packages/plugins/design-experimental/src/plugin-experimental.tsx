import {figmaLogo} from './figma-logo.js'
import pluginCss from './.generated/css.js'
import {measurePage, stampedPage} from './page/runtime.js'
import {createMirrorSlot, releaseMirror} from './page/mirror.js'
import {STAMPS_OPERATION, StampsInputSchema} from './page/stamps.js'
import {installDesignBoxes} from './overlay/browser/overlay-boxes.js'
import {SHOT_OPERATION, ShotInputSchema, shotPage} from './page/shot.js'
import {MEASURE_OPERATION, MeasureInputSchema} from './page/measurement.js'
import {Plugin, SettingsPage, Style, ToolRegistry} from '@conciv/frontend-plugin-api'
import {Page, type PageCapture, PageOperation} from '@conciv/frontend-plugin-api/page'
import {DESIGN_KEY_SETTINGS, DesignGetFailed, DesignKeySettings} from './identity/key-settings.js'

const NO_CAPTURE: PageCapture = {exclude: '', plugins: []}

const designExperimental: Plugin.Definition = Plugin.define({
  icons: {figma: figmaLogo},
  setup(ctx) {
    const page = ctx.use(Page)
    const mirror = createMirrorSlot()
    const capture = (): PageCapture => {
      const live = page()
      return live.status === 'active' ? live.value.capture : NO_CAPTURE
    }
    ctx.add(Style, pluginCss)
    installDesignBoxes(ctx, ctx.icons.figma)
    ctx.add(SettingsPage, {
      id: DESIGN_KEY_SETTINGS,
      title: 'Design',
      icon: 'lock',
      entries: [{id: 'figma-api-key', title: 'Figma API key', keywords: 'figma key token design'}],
      render: () => <DesignKeySettings />,
    })
    ctx.add(ToolRegistry, {name: 'design_get', errorComponent: DesignGetFailed})
    ctx.add(PageOperation, {
      name: MEASURE_OPERATION,
      run: async (input, signal) => measurePage(MeasureInputSchema.parse(input), {mirror, signal}),
    })
    ctx.add(PageOperation, {
      name: SHOT_OPERATION,
      run: async (input) => shotPage(ShotInputSchema.parse(input), {capture: capture()}),
    })
    ctx.add(PageOperation, {
      name: STAMPS_OPERATION,
      run: async (input) => stampedPage(StampsInputSchema.parse(input)),
    })
    return () => {
      releaseMirror(mirror)
    }
  },
})

export default designExperimental
