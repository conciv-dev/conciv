import {repoPath} from './file-place.js'

const PLAYWRIGHT_TEST = '@playwright/test'
const E2E_FOLDER = 'e2e'

function isUnderE2e(context) {
  return repoPath(context).split('/')[0] === E2E_FOLDER
}

function importsPlaywrightTest(node) {
  const source = node.source?.value
  if (typeof source !== 'string') return false
  return source === PLAYWRIGHT_TEST || source.startsWith(`${PLAYWRIGHT_TEST}/`)
}

function reportOutsideE2e(node, context) {
  if (importsPlaywrightTest(node) && !isUnderE2e(context)) context.report({node, messageId: 'outsideE2e'})
}

export default {
  meta: {
    type: 'problem',
    messages: {
      outsideE2e:
        "Import @playwright/test only under the repo-root e2e/ apps, never in a package's test/e2e. Everything else tests with vitest: test/unit, test/it, or test/e2e in vitest browser mode through @internal/frontend-test-utils.",
    },
    schema: [],
  },
  createOnce(context) {
    return {
      ImportDeclaration(node) {
        reportOutsideE2e(node, context)
      },
      ExportNamedDeclaration(node) {
        reportOutsideE2e(node, context)
      },
      ExportAllDeclaration(node) {
        reportOutsideE2e(node, context)
      },
      ImportExpression(node) {
        reportOutsideE2e(node, context)
      },
    }
  },
}
