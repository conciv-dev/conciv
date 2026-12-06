import {isBuiltin} from 'node:module'

const NODE_ONLY_PACKAGES = ['glob']

function isNodeModule(source) {
  if (source?.type !== 'Literal' || typeof source.value !== 'string') return false
  return isBuiltin(source.value) || NODE_ONLY_PACKAGES.includes(source.value)
}

function check(node, context) {
  if (node.importKind === 'type' || node.exportKind === 'type') return
  if (!isNodeModule(node.source)) return
  context.report({node, messageId: 'nodeImport', data: {specifier: node.source.value}})
}

export default {
  meta: {
    type: 'problem',
    messages: {
      nodeImport:
        '`{{specifier}}` is a Node module, and this plugin runs in a browser too. Use an Effect service from the plugin context (`FileSystem`, `Path`, `ChildProcessSpawner`) or a web standard both sides have (`crypto.randomUUID()`, `URL`, `TextEncoder`, `fetch`).',
    },
    schema: [],
  },
  createOnce(context) {
    return {
      ImportDeclaration: (node) => check(node, context),
      ExportNamedDeclaration: (node) => check(node, context),
      ExportAllDeclaration: (node) => check(node, context),
      ImportExpression: (node) => check(node, context),
    }
  },
}
