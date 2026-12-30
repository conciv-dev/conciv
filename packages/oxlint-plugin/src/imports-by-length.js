const BLANK_LINE = /\n[^\S\n]*\n/
const DIRECTIVE = /^\s*(?:eslint-|oxlint-|@ts-|prettier-ignore|oxfmt-ignore)/

function isImport(statement) {
  return statement.type === 'ImportDeclaration'
}

function isPinned(declaration) {
  return declaration.specifiers.length === 0
}

function declarationLength(declaration) {
  return declaration.range[1] - declaration.range[0]
}

function isHeaderComment(comment, sourceCode) {
  return sourceCode.text.slice(0, comment.range[0]).trim() === ''
}

function travellingComment(declaration, sourceCode) {
  const comments = sourceCode.getAllComments().filter((comment) => comment.range[1] <= declaration.range[0])
  const nearest = comments.at(-1)
  if (nearest === undefined) return undefined
  if (DIRECTIVE.test(nearest.value) || isHeaderComment(nearest, sourceCode)) return undefined
  if (BLANK_LINE.test(sourceCode.text.slice(nearest.range[1], declaration.range[0]))) return undefined
  return nearest
}

function declarationStart(declaration, sourceCode) {
  return travellingComment(declaration, sourceCode)?.range[0] ?? declaration.range[0]
}

function declarationText(declaration, sourceCode) {
  return sourceCode.text.slice(declarationStart(declaration, sourceCode), declaration.range[1])
}

function joinsRun(previous, declaration, sourceCode) {
  if (isPinned(previous) || isPinned(declaration)) return false
  const gap = sourceCode.text.slice(previous.range[1], declarationStart(declaration, sourceCode))
  return gap.trim() === '' && !BLANK_LINE.test(gap)
}

function importRuns(body, sourceCode) {
  const runs = []
  for (const statement of body) {
    const open = runs.at(-1)
    if (!isImport(statement)) {
      if (open !== undefined) runs.push([])
      continue
    }
    if (open === undefined || open.length === 0 || !joinsRun(open.at(-1), statement, sourceCode)) runs.push([statement])
    else open.push(statement)
  }
  return runs.filter((run) => run.length > 1)
}

function sortedRun(run) {
  return run.toSorted((one, other) => declarationLength(one) - declarationLength(other))
}

function firstMoved(run, sorted) {
  return run.find((declaration, index) => sorted[index] !== declaration)
}

function runFix(run, sorted, sourceCode) {
  const start = declarationStart(run[0], sourceCode)
  const end = run.at(-1).range[1]
  const text = sorted.map((declaration) => declarationText(declaration, sourceCode)).join('\n')
  return (fixer) => fixer.replaceTextRange([start, end], text)
}

function reportRun(run, context) {
  const sourceCode = context.sourceCode
  const sorted = sortedRun(run)
  const moved = firstMoved(run, sorted)
  if (moved === undefined) return
  context.report({
    node: moved,
    messageId: 'outOfOrder',
    fix: runFix(run, sorted, sourceCode),
  })
}

export default {
  meta: {
    type: 'suggestion',
    fixable: 'code',
    messages: {
      outOfOrder:
        'Order the import declarations of a block by length, shortest first. A side-effect import (no specifiers) is pinned where it stands and nothing moves across it, so a stylesheet keeps its place in the cascade; a blank line ends a block, which is how a group keeps an order of its own.',
    },
    schema: [],
  },
  create(context) {
    return {
      Program(node) {
        for (const run of importRuns(node.body, context.sourceCode)) reportRun(run, context)
      },
    }
  },
}
