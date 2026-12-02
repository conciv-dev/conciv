import {isIdentifier, isNode} from './ast-walk.js'

const SOLID_MODULE = 'solid-js'
const LAZY = 'lazy'

function reportImport(node, context) {
  if (node.source.value !== SOLID_MODULE) return
  node.specifiers
    .filter((specifier) => specifier.type === 'ImportSpecifier' && specifier.imported.name === LAZY)
    .forEach((specifier) => context.report({node: specifier, messageId: 'lazy'}))
}

function isNamespaceLazy(node, namespaces) {
  return (
    node.computed !== true &&
    isIdentifier(node.property) &&
    node.property.name === LAZY &&
    isNode(node.object) &&
    isIdentifier(node.object) &&
    namespaces.includes(node.object.name)
  )
}

export default {
  meta: {
    type: 'problem',
    messages: {
      lazy: "A plugin never uses Solid's `lazy`: it shares one load across every instance, and an instance disposed while it loads leaves the others empty. Give the contribution a `loader` (`loader: () => import('./view.js').then((view) => view.View)`); the host loads it once, shows the pending and error components, and renders every instance.",
    },
    schema: [],
  },
  createOnce(context) {
    const namespaces = []
    return {
      Program() {
        namespaces.length = 0
      },
      ImportDeclaration(node) {
        reportImport(node, context)
        if (node.source.value !== SOLID_MODULE) return
        node.specifiers
          .filter((specifier) => specifier.type === 'ImportNamespaceSpecifier')
          .forEach((specifier) => namespaces.push(specifier.local.name))
      },
      MemberExpression(node) {
        if (isNamespaceLazy(node, namespaces)) context.report({node, messageId: 'lazy'})
      },
    }
  },
}
