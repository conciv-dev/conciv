const QUERY_SUFFIXES = ['AltText', 'DisplayValue', 'LabelText', 'PlaceholderText', 'Role', 'TestId', 'Text', 'Title']
const ONE_SHOT_PREFIXES = ['getBy', 'getAllBy', 'queryBy', 'queryAllBy']
const ONE_SHOT = ONE_SHOT_PREFIXES.flatMap((prefix) => QUERY_SUFFIXES.map((suffix) => prefix + suffix))

function isStaticMember(node) {
  return node?.type === 'MemberExpression' && node.computed !== true && node.property?.type === 'Identifier'
}

function withinContainer(callee) {
  if (!isStaticMember(callee)) return undefined
  const call = callee.object
  if (call?.type !== 'CallExpression') return undefined
  if (call.callee?.type !== 'Identifier' || call.callee.name !== 'within') return undefined
  return call.arguments[0]
}

function awaitedFind(node) {
  if (node?.type !== 'AwaitExpression') return undefined
  const call = node.argument
  if (call?.type !== 'CallExpression') return undefined
  const name = call.callee?.type === 'Identifier' ? call.callee.name : call.callee?.property?.name
  return typeof name === 'string' && name.startsWith('findBy') ? name : undefined
}

function constInitializer(identifier, sourceCode) {
  const reference = sourceCode.getScope(identifier).references.find((entry) => entry.identifier === identifier)
  const definition = reference?.resolved?.defs[0]
  if (definition?.type !== 'Variable' || definition.parent?.kind !== 'const') return undefined
  return definition.node.init ?? undefined
}

function containerWaitedFor(container, sourceCode) {
  const direct = awaitedFind(container)
  if (direct !== undefined) return direct
  if (container?.type !== 'Identifier') return undefined
  return awaitedFind(constInitializer(container, sourceCode))
}

const RETRYING_CALLERS = ['waitFor', 'waitForElementToBeRemoved', 'poll']
const FUNCTIONS = ['FunctionDeclaration', 'FunctionExpression', 'ArrowFunctionExpression']

function insideARetry(node, sourceCode) {
  for (let parent = sourceCode.getAncestors(node).at(-1); parent !== undefined;) {
    const ancestors = sourceCode.getAncestors(parent)
    if (parent.type === 'CallExpression') {
      const name = parent.callee?.type === 'Identifier' ? parent.callee.name : parent.callee?.property?.name
      if (typeof name === 'string' && RETRYING_CALLERS.includes(name)) return true
    }
    parent = ancestors.at(-1)
  }
  return false
}

function retryingName(inner) {
  return inner.replace(/^(get|query)(All)?By/, (_, __, all) => (all ? 'findAllBy' : 'findBy'))
}

function insideAnAsyncFunction(node, sourceCode) {
  for (const ancestor of sourceCode.getAncestors(node).toReversed()) {
    if (FUNCTIONS.includes(ancestor.type)) return ancestor.async === true
  }
  return false
}

function awaitedInPlace(node, sourceCode) {
  const parent = sourceCode.getAncestors(node).at(-1)
  return parent?.type === 'AwaitExpression'
}

function buildFix(node, inner, sourceCode) {
  if (!insideAnAsyncFunction(node, sourceCode)) return undefined
  if (awaitedInPlace(node, sourceCode)) return undefined
  const parent = sourceCode.getAncestors(node).at(-1)
  if (parent?.type === 'MemberExpression' && parent.object === node) return undefined
  return (fixer) => [
    fixer.insertTextBefore(node, 'await '),
    fixer.replaceText(node.callee.property, retryingName(inner)),
  ]
}

export default {
  meta: {
    type: 'problem',
    fixable: 'code',
    messages: {
      oneShotInside:
        'within(...) holds the element {{outer}}() returned, and {{inner}}() then runs once inside it. The outer wait says the DOM was still moving, so that element can be the card already leaving, whose children have gone: the query throws "Unable to find" and reads as a flake. Await the inner query too ({{suggestion}}), or, in a file that drives input through vitest/browser, drop within and chain locators, which re-query both levels: page.getByRole(...).getByRole(...).',
    },
    schema: [],
  },
  createOnce(context) {
    return {
      CallExpression(node) {
        const inner = node.callee?.type === 'MemberExpression' ? node.callee.property?.name : undefined
        if (inner === undefined || !ONE_SHOT.includes(inner)) return
        const container = withinContainer(node.callee)
        if (container === undefined) return
        const outer = containerWaitedFor(container, context.sourceCode)
        if (outer === undefined) return
        if (insideARetry(node, context.sourceCode)) return
        const suggestion = `await within(...).${retryingName(inner)}(...)`
        context.report({
          node,
          messageId: 'oneShotInside',
          data: {outer, inner, suggestion},
          fix: buildFix(node, inner, context.sourceCode),
        })
      },
    }
  },
}
