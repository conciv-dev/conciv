import {createEscapes} from '../../page/escapes.js'
import type {NodePlaces} from '../overlay-place-machine.js'
import {figmaEditorUrl, sayPlace} from '../../model/place.js'
import type {Context, IconName, UiMenuItem} from '@conciv/frontend-plugin-api'

const OPEN_IN_ACTION = 'design-open-in'

const SOURCE_ICON: IconName = 'code'

const AGENT_ICON: IconName = 'sparkles'

const FIGMA_LABEL = 'Figma'

const SOURCE_LABEL = 'Src'

const AGENT_LABEL = 'Agent'

const NO_DESIGN = 'no design paired'

const NO_SOURCE = 'no source paired'

const NO_DESKTOP = 'desktop app only'

const NO_SCREEN = 'no session open'

const sayNode = (places: NodePlaces): string =>
  places.name === null ? `the design node ${places.node}` : `the design node ${places.name} (${places.node})`

const sayBuilt = (places: NodePlaces): string =>
  places.inSource === null ? 'no source place is paired to it' : `it is built by ${sayPlace(places.inSource)}`

const sayRendered = (places: NodePlaces): string =>
  places.pageKey === null ? 'the page builds no element for it' : `the page renders it at ${places.pageKey}`

const sayForTheAgent = (input: {readonly places: NodePlaces; readonly route: string}): string =>
  `On ${input.route}, ${sayNode(input.places)}: ${sayBuilt(input.places)}, and ${sayRendered(input.places)}. `

const refused = (label: string, icon: IconName, reason: string): UiMenuItem => ({
  label: `${label} (${reason})`,
  icon,
  disabled: true,
  onSelect: () => undefined,
})

export const openInItems = (input: {
  readonly ctx: Context
  readonly figmaIcon: IconName
  readonly places: NodePlaces
  readonly route: string
}): readonly UiMenuItem[] => {
  const {ctx, figmaIcon, places} = input
  const escapes = createEscapes({log: ctx.log, action: OPEN_IN_ACTION})
  const design = places.inDesign
  const source = places.inSource
  const screen = ctx.screen.current()
  return [
    design === null
      ? refused(FIGMA_LABEL, figmaIcon, NO_DESIGN)
      : {
          label: FIGMA_LABEL,
          icon: figmaIcon,
          onSelect: () =>
            escapes.dropped(() => ctx.system.openExternal(figmaEditorUrl({file: design.fileKey, node: design.nodeId}))),
        },
    source === null
      ? refused(SOURCE_LABEL, SOURCE_ICON, NO_SOURCE)
      : ctx.desktop === undefined
        ? refused(SOURCE_LABEL, SOURCE_ICON, NO_DESKTOP)
        : {
            label: SOURCE_LABEL,
            icon: SOURCE_ICON,
            onSelect: () =>
              escapes.dropped(() =>
                ctx.desktop?.launch(source.file, {
                  position: {line: source.line, column: source.column},
                  signal: ctx.signal,
                }),
              ),
          },
    screen === undefined
      ? refused(AGENT_LABEL, AGENT_ICON, NO_SCREEN)
      : {
          label: AGENT_LABEL,
          icon: AGENT_ICON,
          onSelect: () => escapes.dropped(() => screen.composer.insert(sayForTheAgent({places, route: input.route}))),
        },
  ]
}
