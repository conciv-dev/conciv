import {isNode, readCalleeName} from './ast-walk.js'

const SHELL_SOURCE = /(^|[\\/])packages[\\/]frontend-defaults[\\/]src[\\/]/
const PANEL_FILE = /(^|[\\/])packages[\\/]frontend-defaults[\\/]src[\\/]lib[\\/]panel\.ts$/
const COMMAND_NAMES = ['openPanel', 'closePanel']

function isCommandCall(node) {
  return isNode(node) && node.type === 'CallExpression' && COMMAND_NAMES.includes(readCalleeName(node.callee))
}

function readCommandCall(node) {
  const argument = node.type === 'UnaryExpression' ? node.argument : node.expression
  return isCommandCall(argument) ? argument : undefined
}

function isOutsideThePanel(filename) {
  return SHELL_SOURCE.test(filename) && !PANEL_FILE.test(filename)
}

export default {
  meta: {
    type: 'problem',
    messages: {
      looseCommand:
        "The panel's commands run one at a time through its queue, so they are never fired and forgotten: `{{name}}` is the unqueued command and `void {{name}}()` or a bare `{{name}}()` statement starts it without waiting for the one before it. Call the panel's verbs (`usePanel().verbs.open`, `close`, `toggle`), which chain onto that queue, and leave `{{name}}` to `lib/panel.ts`.",
    },
    schema: [],
  },
  createOnce(context) {
    const report = (node) => {
      if (!isOutsideThePanel(context.filename)) return
      const call = readCommandCall(node)
      if (call) context.report({node, messageId: 'looseCommand', data: {name: readCalleeName(call.callee)}})
    }
    return {
      UnaryExpression(node) {
        if (node.operator === 'void') report(node)
      },
      ExpressionStatement(node) {
        report(node)
      },
    }
  },
}
