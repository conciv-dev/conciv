# Plan — the design plugin keeps the tree it reasons about

Spec: `docs/specs/design-plugin-interfaces.md`, sections "The page has no identity of its own", "The
answer ends at a file position", "The store holds the tree it reasons about", "The correspondence is a
model that is kept and repaired", "What the review changed".

Branch: `feat/design-experimental-skeleton`. Lanes commit locally, never push, never open a PR. The
orchestrator runs every test; a lane may run `tsc --noEmit`, `oxlint`, `oxfmt` only.

Every lane reports by writing one markdown file into `~/.claude/inbox/design-store-tree/`, named for the
lane, as its last act after committing. The orchestrator watches that directory and is woken by the file,
so a lane never has to be scraped out of its pane.

**There is no public-API snapshot on this package any more.** It was a private, unpublished package whose
API this work changes on every task, so the snapshot caught nothing and cost a round trip per lane: the
runner refuses to auto-update across a breaking change, tsnapi's CLI needs a built `dist` that a lane may
not build, and three lanes hand-wrote it before the orchestrator corrected it by hand. The test, its 236K
of snapshots and the generating script are deleted, and they come back when the package is published and
its API is worth defending.

The migration is still generated, never written, and a lane may generate it because generating is not
verifying: `pnpm exec drizzle-kit generate`, then `pnpm gen-migrations`.

House rules every brief repeats: functions not classes, no IIFEs, no code comments at all, no
module-level state, the word "judge" appears nowhere, never raise `testBudget`, state is created by its
owner and passed in, no test-only exports or branches, migrations are generated
(`src/store/store-schema.ts` → `pnpm exec drizzle-kit generate` → `pnpm gen-migrations`), never
hand-edit `migrations.gen.ts`.

## Task 1 — the page key is the stamp, not the walk

**Why:** `nodeKey = (index) => String(index)` is a positional key, so a stored edge names its neighbour
after any insertion. `design_check` reads stored keys back against a freshly measured page, and
`settleTarget` serves the stored mapping without re-pairing when every paired fingerprint still occurs,
so `design_get` answers from stale keys too.

**Change:**

- The three page walks (`src/page/dom-reader.ts`, `cssom-reader.ts`, `stamp-reader.ts`) take a node's key
  from `data-conciv-key`; delete `src/page/node-key.ts` and its last caller in `src/corpus/corpus.ts`.
- An element with no stamp takes a path under its nearest stamped ancestor, which `readStamps` already
  tracks as `parent`.
- A repeated opening is told from its repeats by the list key: the transform emits the runtime value of
  a `key` prop as an attribute beside the stamp, and `placeInstances` uses it instead of counting
  document order. Order-counting stays only where no list key exists, and a remint is reported as today.
- `contentMoved` / `settleTarget` must not return a stored mapping whose keys predate this change: the
  stored revision is invalid, and the guard reads the new identity.

**Acceptance:** a test that renders the fixture page, records the mapping, inserts an element above a
stamped node, measures again, and asserts every stored edge still names the same element. One `describe`
per user flow, consecutive steps in one test, real implementations, no sleeps.

## Task 2 — a delta says where to make the change

**Why:** `data-conciv-site` already carries `file:line:column` and the measurement reads it, but
`GetOutput` and `CheckOutput` are hints plus `{model, key}` refs, so the caller is handed what to write
and not where.

**Change:** a `where` on the reported delta — file, line, column, the component, and the props it takes —
read from the stamp at measure time. Regenerate the tsnapi snapshot. Depends on Task 1 for the key only,
not for the position.

## Task 3 — nodes and runs are rows

**Why:** the store records conclusions about nodes it never stored; `left_key` and `right_key` are
foreign keys to nothing.

**Change:**

- An `objects` table keyed `(target_id, model, key)` holding the conciv object id — derived from the
  model and the natural key, never minted — with the natural key kept as a column beside it, and when the
  object was first and last seen.
- An `observations` table keyed `(object_id, revision, observation)`: parent, tag or name, box, text,
  fingerprint, canonical-unit key as columns; the model-specific remainder as json. One table for all
  five models, with the model on the object, not five tables.
- A `runs` table on `(target_id, revision, observation)` with its own id: the strategy in each slot by name, each
  tolerance by value, the design ref and content hash, the page route and observation, the per-stage
  timings, and the trace id. No ATTACH, no join into the engine's database.
- `edges.left_key` / `right_key` become real foreign keys onto `objects`, not onto a sighting, so a
  pairing is not rewritten every revision and its standing ages across runs.
- A standing moves from the node to the edge: `StoredMapping.standings` keys on the edge triple
  (`kind|left|right`), `at()` takes an edge, and `rowsOfMapping`'s `MISPLACED_STANDING` / `UNSTANDING`
  checks are replaced by per-edge equivalents rather than deleted.
- `cardinality` is replaced by one relation enum; the count is a `group by`.
- `dom-dom` joins `fom-fom` as a same-model kind, for canonical units.
- `delta-machine.ts` must stop keying its pair index by `edge.right.key`, which drops all but the last
  pair when several design nodes name one element.

**Not in this task:** a fractional mass, belief-propagation messages, dual potentials, a hash ladder, a
conformal prediction set, a second-best solution rank. Each is additive once the algorithm that writes it
exists.

## Task 4 — a `src` node says where its component comes from

**Why:** a `SrcNode` carries the component's name and props and not its import specifier, so the answer
can say _use a card_ and not `from '@/components/ui/card'`. The plugin this one replaced kept the
specifier, the package and the version in its `components` table.

**Change:** the specifier, package and version on the `src` node and in the keyed openings.

## Task 5 — the colour tolerance stops citing a paper it is not from

**Why:** `spatialFilter: 's-cielab'` is declared and read by nothing, and cannot be honoured — S-CIELAB
filters an image, and this plugin compares declared colour values. The raised text-and-edge threshold
stands in for that missing filter and its figure predates CIEDE2000.

**Change:** remove `spatialFilter` from `ColorToleranceSchema` and `MEASURED_TOLERANCES`; keep both
thresholds, with the text-and-edge one labelled provisional until the bench sets it; add the fill channel
to the bench. Independent of every other task.

**Known blocker, stated not hidden:** the example page is entirely `oklch()`, which the colour reader
returns as unstated, so fill scoring is blind on the page the thesis measures. Reading `oklch()` is its
own task and is not folded in here.

## Order

1 and 5 run in parallel; 2 follows 1; 3 follows 1; 4 follows 3. Each lands green on its own before the
next starts on the files it touches.
