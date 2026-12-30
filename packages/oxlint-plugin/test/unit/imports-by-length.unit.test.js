import {describe, it} from 'vitest'
import {RuleTester} from 'oxlint/plugins-dev'
import rule from '../../src/imports-by-length.js'

RuleTester.describe = describe
RuleTester.it = it

const tester = new RuleTester()

const wrapped = "import {\n  one,\n  two,\n} from './long.js'"
const short = "import {a} from './a.js'"

tester.run('imports-by-length', rule, {
  valid: [
    {name: 'one import alone', code: "import {alpha} from './alpha.js'"},
    {
      name: 'two imports already shortest first',
      code: "import {b} from './b.js'\nimport {alpha} from './alpha.js'",
    },
    {
      name: 'equal lengths keep the order they were written in',
      code: "import {b} from './b.js'\nimport {a} from './a.js'",
    },
    {
      name: 'a wrapped import counts every character, so it is the longest',
      code: `${short}\n${wrapped}`,
    },
    {
      name: 'a side-effect import pins the imports on either side of it',
      code: "import {alpha} from './alpha.js'\nimport './z.css'\nimport {b} from './b.js'",
    },
    {
      name: 'an empty specifier list is pinned too',
      code: "import {alpha} from './alpha.js'\nimport {} from './z.js'\nimport {b} from './b.js'",
    },
    {
      name: 'a blank line ends the block, so each group keeps its own order',
      code: "import {alpha} from './alpha.js'\n\nimport {b} from './b.js'",
    },
    {
      name: 'a statement between imports ends the block',
      code: "import {alpha} from './alpha.js'\nconst gate = 1\nimport {b} from './b.js'",
    },
    {
      name: 'a lint directive between imports ends the block',
      code: "import {alpha} from './alpha.js'\n// oxlint-disable-next-line conciv/imports-by-length\nimport {b} from './b.js'",
    },
  ],
  invalid: [
    {
      name: 'the longer import moves below the shorter one',
      code: "import {alpha} from './alpha.js'\nimport {b} from './b.js'",
      output: "import {b} from './b.js'\nimport {alpha} from './alpha.js'",
      errors: [{messageId: 'outOfOrder'}],
    },
    {
      name: 'a wrapped import is measured whole, not by its first or its longest line',
      code: `${wrapped}\n${short}`,
      output: `${short}\n${wrapped}`,
      errors: [{messageId: 'outOfOrder'}],
    },
    {
      name: 'a side-effect import stays put and each side is ordered on its own',
      code: "import {alpha} from './alpha.js'\nimport {bb} from './bb.js'\nimport './z.css'\nimport {cccc} from './cccc.js'\nimport {d} from './d.js'",
      output:
        "import {bb} from './bb.js'\nimport {alpha} from './alpha.js'\nimport './z.css'\nimport {d} from './d.js'\nimport {cccc} from './cccc.js'",
      errors: [{messageId: 'outOfOrder'}, {messageId: 'outOfOrder'}],
    },
    {
      name: 'a comment above an import travels with it',
      code: "import {alpha} from './alpha.js'\n// what b is for\nimport {b} from './b.js'",
      output: "// what b is for\nimport {b} from './b.js'\nimport {alpha} from './alpha.js'",
      errors: [{messageId: 'outOfOrder'}],
    },
    {
      name: 'a file header stays at the top while the imports below it move',
      code: "// the header\nimport {alpha} from './alpha.js'\nimport {b} from './b.js'",
      output: "// the header\nimport {b} from './b.js'\nimport {alpha} from './alpha.js'",
      errors: [{messageId: 'outOfOrder'}],
    },
    {
      name: 'three imports are ordered in one pass',
      code: "import {cc} from './cc.js'\nimport {dddd} from './dddd.js'\nimport {b} from './b.js'",
      output: "import {b} from './b.js'\nimport {cc} from './cc.js'\nimport {dddd} from './dddd.js'",
      errors: [{messageId: 'outOfOrder'}],
    },
  ],
})
