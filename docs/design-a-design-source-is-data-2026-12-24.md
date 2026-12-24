# A design source is data, not a module the engine imports

## Context

The design plugin could only ever read a design from Figma — the REST API, the desktop dev-mode server, or
the Figma editor in a browser. Giving it a design from anywhere else was the gap, and the journeys needed
it closed because they must not reach api.figma.com.

I closed it the wrong way. `designSource` takes a **module specifier** and the engine `import()`s it at
runtime. That one decision then needed three more pieces to stand up:

| piece                                                             | why it exists                                                                                               |
| ----------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------- |
| `import(moduleUrl(...))` in `src/figma/design-source.ts:192`      | the option names code, so the engine has to load code                                                       |
| a `registerHooks` resolve fallback, `.js` → `.ts`                 | the module was TypeScript importing TypeScript, which Node cannot resolve                                   |
| `"./test/figma-fixture-source"` in `exports`, plus a tsdown entry | the test body runs in a browser and cannot name a filesystem path, so the module had to be a package export |

The result: an engine that dynamically loads modules, test code and a 172 KB fixture emitted into `dist/`,
a test-only export subpath against the repo's own rule, and [CONCIV-279](https://linear.app/conciv/issue/CONCIV-279) filed as a product bug that only exists
because of the shape I chose.

A Figma nodes document is already JSON. None of this was needed.

## What it should be

**The option names a file of data. The engine reads it and parses it. Nothing is imported.**

- `readFile` the path, parse with the schema that already exists (`FigmaNodesDocumentSchema`), and grow the
  tree with the readers that already exist (`readNodesDocument` → `pickFrame` → `readFomTree`).
- The file is the Figma REST nodes document **as Figma emits it**, which is the one thing held fixed:
  `{nodes: {"<id>": {document: {…}}}}`. No wrapper format of our own, nothing to keep in step with Figma.
- A path that cannot be read, or content that does not parse, is a typed failure naming the path and the
  reason — the existing `DESIGN_SOURCE_REFUSED` already says this well, and it keeps its shape.

What this deletes outright:

- the dynamic `import()` in the engine
- the `registerHooks` TypeScript resolve fallback, and the reservation recorded against it
- the `./test/figma-fixture-source` export subpath
- the tsdown entry that emits `dist/test/utils/figma-fixture-source.js` and copies `pricing.json` beside it
- [CONCIV-279](https://linear.app/conciv/issue/CONCIV-279), which stops being a bug because nothing loads a module

## The one part that is genuinely code

`DesignSource` has two methods and only `read` is pure data. `shoot` has to return a PNG of one node at one
asked scale.

**That painter belongs in the product.** `test/utils/figma-fixture-source.ts` already proves it works: it
walks the document, paints each node's box, fill and stroke at the asked scale with the `pngjs` and
`@silvia-odwyer/photon-node` already in this package, and answers **any** scale. Verified by running it:

| scale | 0.25   | 0.5     | 0.711    | 1        | 2        | 3         |
| ----- | ------ | ------- | -------- | -------- | -------- | --------- |
| shot  | 98×477 | 195×954 | 277×1356 | 390×1907 | 780×3814 | 1170×5721 |

PNG headers matched the reported size at every one. Answering any scale is not a nicety: the stub this
replaced refused every scale but 1, and that refusal is why a 1024-pixel export clamp and an export-scale
bug stayed invisible for a day.

Moved into `src/`, that painter means **any** Figma document can be pictured without the image API — a
document read from disk, a document pasted into `design_get`, a document from a Figma export anyone has
sitting in a repo. It stops being a test fixture and becomes the thing that makes a data-only design source
complete.

Its known ceiling, stated: a painter that reads the same JSON our reader reads cannot catch a fill we
misread — it would paint the same mistake on both sides. It does catch scale, registration, clamping and
geometry, which is the class that actually shipped. If that ceiling bites, the upgrade is to render the
document through the Playwright already in `dependencies`.

## What the journeys then do

`['@conciv/plugin-design-experimental', {<the data option>: 'test/fixtures/figma/pricing.json'}]` —
a path, relative to the project, read by the engine as data. No bare specifier, no package export, no
module. The fixture stays exactly where it is, under `test/fixtures/`, and nothing of it reaches `dist`.

## Sequencing, and why this is not being done right now

`dxfaithful` is using `designSource` as its live feedback loop against the real tools while it makes
`pricing-complete` faithful. Replacing the option under it would strand that lane. So this lands the moment
it does, and the export subpath does not reach a pushed branch before then.

## Order

1. Move the painter from `test/utils/figma-fixture-source.ts` into `src/`, as the way a document with no
   image service is pictured. Keep it answering any scale, and keep the scale table above as the bar.
2. Replace the module specifier with a data path: `readFile`, zod, the existing readers. Delete the
   `import()`, `registerHooks`, `typescriptSiblings`, `importProjectSource` and `moduleUrl`.
3. Delete the `./test/figma-fixture-source` export and the tsdown entry, and point the journeys at the
   fixture path.
4. Close [CONCIV-279](https://linear.app/conciv/issue/CONCIV-279) as obsoleted by the shape, not as fixed, and say why.
5. Run the five journeys. `pricing-radius` passes today and must still pass; nothing here should move the
   other four, which fail on [CONCIV-281](https://linear.app/conciv/issue/CONCIV-281) and [CONCIV-282](https://linear.app/conciv/issue/CONCIV-282).
