import {defineAgent} from '../../agent/define-agent.js'
import {anatomy} from './input.anatomy.js'
import {connect} from './input.connect.js'
import {machine} from './input.machine.js'
import {props} from './input.props.js'

const inputAgent = defineAgent({
  name: 'input',
  anatomy,
  machine,
  connect,
  actions: ['setValue', 'clear'],
  props,
  fieldIds: (ids) => ({root: ids.control}),
})

export {inputAgent}
