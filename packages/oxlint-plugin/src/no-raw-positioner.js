const POSITIONER_PART = 'Positioner'
const ARK_SOURCE = /^@ark-ui\/solid(\/|$)/

function readProgram(node) {
  if (node.type === 'Program') return node
  return node.parent ? readProgram(node.parent) : undefined
}

function isArkImport(statement) {
  if (statement.type !== 'ImportDeclaration') return false
  if (statement.importKind === 'type') return false
  return ARK_SOURCE.test(statement.source.value)
}

function arkLocalNames(program) {
  return program.body
    .filter(isArkImport)
    .flatMap((statement) => statement.specifiers)
    .filter((specifier) => specifier.importKind !== 'type')
    .map((specifier) => specifier.local.name)
}

function isArkPositioner(name, node) {
  if (name.type !== 'JSXMemberExpression') return false
  if (name.property.name !== POSITIONER_PART) return false
  if (name.object.type !== 'JSXIdentifier') return false
  const program = readProgram(node)
  return program !== undefined && arkLocalNames(program).includes(name.object.name)
}

export default {
  meta: {
    type: 'problem',
    messages: {
      rawPositioner:
        "Rendering <{{name}}> opens the surface beside its trigger, where a transformed, filtered or contained ancestor becomes the containing block and clips or offsets it. Wrap Ark's positioner once instead: `const Positioner = layeredPositioner({{name}})` from './layered-positioner.js', and export that part from the namespace, so every consumer of the namespace opens in the layer. A surface that portals its own layer around the positioner — a dialog, a drawer, the tooltip provider — takes `placedPositioner` from the same file, which merges the class and leaves the surface to place itself.",
    },
    schema: [],
  },
  createOnce(context) {
    return {
      JSXOpeningElement(node) {
        if (!isArkPositioner(node.name, node)) return
        context.report({
          node,
          messageId: 'rawPositioner',
          data: {name: `${node.name.object.name}.${POSITIONER_PART}`},
        })
      },
    }
  },
}
