import type {PlaceProps} from './place.types.js'

const props: (keyof PlaceProps)[] = [
  'id',
  'ids',
  'getRootNode',
  'value',
  'defaultValue',
  'onValueChange',
  'onValueChangeEnd',
  'open',
  'sheet',
  'launcherShown',
  'onOpenChange',
  'seed',
  'dockAllowed',
  'magnetic',
  'viewport',
  'panelSize',
]

export {props}
