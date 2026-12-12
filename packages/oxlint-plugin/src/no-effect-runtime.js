const SCHEMA_NAME = /^Schema/
const RUNTIME_PACKAGES = ['@orpc/effect', '@internal/log']

function isRuntimeSource(source) {
  if (source?.type !== 'Literal' || typeof source.value !== 'string') return false
  const name = source.value
  return name.startsWith('effect/') || name.startsWith('@effect/') || RUNTIME_PACKAGES.includes(name)
}

function readSourceName(specifier) {
  if (specifier.type === 'ImportSpecifier') return specifier.imported
  if (specifier.type === 'ExportSpecifier') return specifier.local
  return undefined
}

function isSchemaSpecifier(specifier) {
  if (specifier.importKind === 'type' || specifier.exportKind === 'type') return true
  const name = readSourceName(specifier)
  return name?.type === 'Identifier' && SCHEMA_NAME.test(name.name)
}

function readEffectRuntime(node) {
  if (node.source?.type !== 'Literal' || node.source.value !== 'effect') return false
  if (node.type === 'ExportAllDeclaration' || node.type === 'ImportExpression') return true
  return node.specifiers.length === 0 || node.specifiers.some((specifier) => !isSchemaSpecifier(specifier))
}

function check(node, context) {
  if (node.importKind === 'type' || node.exportKind === 'type') return
  if (!isRuntimeSource(node.source) && !readEffectRuntime(node)) return
  context.report({node, messageId: 'effectRuntime', data: {specifier: node.source.value}})
}

export default {
  meta: {
    type: 'problem',
    messages: {
      effectRuntime:
        '`{{specifier}}` brings the Effect runtime into browser code, which runs without one. Import only `Schema` (and its `Schema*` helpers) and types from `effect`; use plain promises, timers, listeners and `ctx.log`.',
    },
    schema: [],
  },
  createOnce(context) {
    return {
      ImportDeclaration: (node) => check(node, context),
      ExportNamedDeclaration: (node) => node.source && check(node, context),
      ExportAllDeclaration: (node) => check(node, context),
      ImportExpression: (node) => check(node, context),
    }
  },
}
