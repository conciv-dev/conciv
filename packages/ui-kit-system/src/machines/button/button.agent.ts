import {defineAgent} from '../../agent/define-agent.js'
import {connect} from './button.connect.js'
import {machine} from './button.machine.js'
import {props} from './button.props.js'

const buttonAgent = defineAgent({name: 'button', machine, connect, actions: ['press'], props})

export {buttonAgent}
