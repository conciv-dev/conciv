# Three reviews of the design branch, 2026-12-25

`feat/design-experimental-skeleton` at `c0af13f086`, against `main`. 458 files, +115,701 / −10, of which
roughly 43,000 lines are hand-written code: 29,560 in the plugin's `src/`, 13,757 in its tests. The rest is
drizzle migration snapshots, fixtures, two new example apps, docs and the lockfile.

**Not yet filed as issues**, so they are recorded here.

## What was reviewed and how

| review               | scope                                                                    | depth                                                                   |
| -------------------- | ------------------------------------------------------------------------ | ----------------------------------------------------------------------- |
| **A — `codexrev`**   | the whole diff                                                           | 458 files in about ten minutes; a skim, but every finding verified real |
| **B — `codexpair`**  | `pairing/`, `check/`, `identity/`, `resolve/`, `model/`                  | **71 files, 11,899 lines, all opened in full**                          |
| **C — `codextools`** | `tools/`, `store/`, `page/`, `hints/`, `figma/`, `shots/`, `vocabulary/` | **88 files, all opened in full**                                        |

B and C were given the file counts to report precisely because A's speed made its coverage unverifiable.
Both report their own counts in their first paragraph.

## The pattern, which is the point

Nearly every finding is one disease: **the tool gives a confident wrong answer.** Not a crash — an answer a
user acts on that the code cannot support.

- a value that means two things, read as one (`null` for "unread" and for "stationary"; `nothing` for
  "agreed" and for "never weighed")
- a verdict that falls through to success because every failure branch happened not to fire
- an absence reported as an agreement
- a comparison against the wrong one of two available values

Three findings are **second sites of defects already fixed on this branch**. Two reviewers independently
reached the same verdict chain in `check/check-scorer.ts:11-18`.

The gravest, from C: a check with no page readings still scores the mapping, writes zero violations, **and
deletes the prior findings rows for that revision**. A failed measurement does not merely report clean — it
destroys the record of what was wrong.

All of A's findings were verified against the code before this document was written. B's colour finding was
spot-checked and confirmed verbatim: `resolve/ladder-resolver.ts:196-204` reports a departure between
`#123456` and `rgb(18, 52, 86)` — the same colour — without comparing them, because neither names a token.

B's and C's remaining findings are reproduced as written and **have not been individually verified.**

---

# Review A — the whole diff, 13 findings

## 1. A check that measured nothing reports `done`

With a fully matched stored pairing, a measurement timeout returning zero readings skips DOM validation but keeps the mapping. There are then no deltas, `unrendered` is empty, `settled` is true, and the verdict chain falls all the way through:

```ts
if (input.coverage.paired.length === NOTHING) return 'not-yet' // edges exist → no
if (input.deltas.some((d) => d.honoured === 'violated')) return 'broken' // zero deltas → no
if (input.unrendered.length > NOTHING) return 'unsettled' // complete ⟹ [] → no
return input.settled ? 'done' : 'unsettled' // all matched ⟹ done
```

`src/check/check-scorer.ts:13-18`. `unrendered` is emptied by `unrendered: input.complete ? [] : unpaired` (`src/tools/standings.ts:21-27`).

Nothing in that path asks whether a single pixel was measured, and the empty score is written to the revision (`src/tools/design-check.ts:222-235`).

**A failed recheck reports the same verdict as a genuine pass, and the stored history records the success.**

## 2. Repeat checks can measure an obsolete page

```ts
const kept = current !== null && current.route === route && current.frame.isConnected ? current : null
```

`src/page/mirror.ts:275-284` — the mirror survives across calls, is reused on route match alone, and is only **resized**, never re-read.

Change the theme or open a dialog after `design_get`, and `design_check` combines a current live reading with the old DOM and styles. **A regression can disappear, a fixed fault can persist, and nothing says the page was stale.**

## 3. An unmeasured node gets a clean pixel result

```ts
if (pair === undefined || excluded === null || excluded === NOTHING || pair.pixels > NOTHING)
  return {saw: 'nothing', pictures}
```

`src/tools/departures.ts:133-141`. **`pair === undefined` returns `nothing`** — a missing DOM node or a frame owning zero pixels has no pair reading at all, yet once any comparison ran in the region it reports the word the tool documents as "compared here and agreed".

`test/unit/departures.unit.test.ts:203-213` expects that answer for a different pair, so no test catches it. **Second site of the `excluded` defect fixed earlier on this branch.**

## 4. A violation at one width hides a visual defect at another

The pictured region is classified against hints and deltas **pooled across every interval**. `src/tools/design-check.ts:282-293,456`, `src/check/unexplained.ts:43-48`.

A desktop violation on a design node suppresses a mobile pixel difference on the same node even when every mobile check passed. **The user loses the independent finding.**

## 5. An inconclusive reading becomes an agreement

```ts
return violated ? null : 'honoured'
```

`src/check/unexplained.ts:19-20,43-48`. Any hint plus zero violations earns `honoured` — including when every delta was advisory or none answered the hint.

`honoured`'s own text claims _"every statement the vocabulary makes about it was honoured"_. **A user investigating a pixel difference is told to rule out properties that were never established.**

## 6. Print rules change the mobile screen result

The mirror concatenates readable rules and drops their owners, losing **sheet-level media conditions and disabled state**. `src/page/mirror.ts:130-135,146-151,160-164,189`.

A `<style media="print">` hiding navigation hides it on the mirrored screen too, with no unread stylesheet reported. **The user chases a defect absent from the live page.**

## 7. The checker contradicts its own successful font probe

```ts
return namesTheSameTypeface(states, asks.family) ? null : read
```

`src/hints/hint-reader.ts:739-745` compares against `asks.family`, the **first declared name**, after `draws` has already established which face drew.

For design `Inter` and CSS `MissingFace, Inter, sans-serif` with Inter actually drawing, the probe identifies Inter as drawn — and the scorer reports `MissingFace` as the violation. **A working fallback is flagged for repair.** `src/page/faces.ts:42-49`, `src/check/delta-machine.ts:494-505`.

## 8. An unread parent is blamed for moving a child

```ts
if (pair === undefined || pair.registered.put !== 'measured') return null
```

`src/check/displaced.ts:25-28` — an **unread** registration and a genuinely stationary crop both return `null`, and `heldAbove` accepts either as proof the parent stayed put (`:65-67`).

**The user is directed to change a parent whose movement was never measured.** Same file as the 1px floor fixed on this branch.

## 9. Fresh asset queries can include an old difference image

One check writes three crop roles; a later check at the same pairing revision with incomparable scales writes only the two sides. Upserts replace each role separately, leaving the earlier difference under the same node and region. `src/check/pixels.ts:315-327,594-605`, `src/store/images.ts:81-83,108-112`.

**A query labelled fresh shows a past defect beside current screenshots.**

## 10. Adjacent inline text acquires spaces

```ts
if (own === NO_TEXT) return kids.join(' ')
```

`src/check/text-scorer.ts:39-45` — joins children with a space although `dom.rendered` holds the real text on the next line.

`<span>Con</span><span>civ</span>` reads as `"Con civ"`. **Correct copy fails and a genuinely missing space passes.** `test/unit/text-hints.unit.test.ts:144,423-426` always supplies the space, so the test cannot see it.

## 11. The case test asserts a transform it never measures

`src/check/text-scorer.ts:79-81,97-102` folds both strings whenever the design requests uppercase, regardless of the page's `text-transform`. `test/unit/text-hints.unit.test.ts:396-401` accepts lowercase text and credits a transform without establishing one.

**A missing uppercase style passes the words check.**

## 12. Pixel-only findings lose their source location

Only violated hints supply lookup targets, so on an otherwise matching page even a stamped node with an unexplained difference gets `unsought`. `src/tools/departures.ts:82-84`, `src/tools/design-check.ts:433-440`.

**The source location the tool promises is unavailable precisely when the pixel pass alone caught the fault.**

## 13. `Data.Class` subclass against the functions-only rule

`src/figma/figma-api.ts:182` declares `Picture` as a `Data.Class` subclass. A standards exception with no demonstrated user-facing failure — listed for completeness, not impact.

---

---

# Review B — pairing, check, identity, resolve, model

I opened and read all 71 files (11,899 lines) under packages/plugins/design-experimental/src in /Users/omri/.herdr/worktrees/aidx/chore-codex-reads-the-pairing. Coverage was 26 pairing, 14 check, 6 identity, 2 resolve and 23 model. The checkout at /Users/omri/Public/web/aidx lacked the package. I did not use Git to establish branch equivalence. These are static findings in descending order of user impact. Examples illustrate the code paths and were not run.

## 1. A cover member can decide the anchor’s verdict — high confidence

check/stated-tree.ts:531–595, check/delta-machine.ts:648–655 and 797–821, pairing/stabiliser.ts:47–56. A design parent and child can both pair to one page node. The stated tree accepts tentative and matched edges and writes the last comparison for each page key and property. The delta locates the correct edge but reads that shared comparison. With a 200px fixed parent, a 100px fixed child sorted last and a 200px page box, the confident parent can fail on the child’s width. The user shrinks a correct parent. Downgrading the child’s own verdict cannot protect the parent.

## 2. Stored pairings can survive a design swap — high confidence

model/mapping.ts:163–196 and pairing/settle.ts:406–439. The key check and per-key fingerprint check inspect only right endpoints. The remaining check counts fingerprints across both trees. Swap the fingerprints of two design leaves while keeping their keys, the page and the other fingerprints unchanged. The counts still pass and reuse skips the solve. A user can edit the page item that belonged to the previous design arrangement.

## 3. An incomplete solve can become complete on the next read — high confidence

pairing/settle.ts:430–439, 479–483 and 532–574, model/mapping.ts:141–171. The run stores the mapping even when secondary pairing times out. The fingerprint census does not record pending work. On reuse the frame takes completeness and pending nodes from measurement alone and clears unreached reasons. A successful page measurement can therefore erase a source pairing timeout without retrying it. A user stops investigating missing source links because the retry appears complete.

## 4. A settled check can finish without a successful comparison — high confidence in the scorer

check/check-scorer.ts:11–18 and model/check.ts:25–46. With compilation successful, one pair, no unrendered nodes, no prior counts and settled true, empty or entirely advisory deltas produce done. Missing and extra coverage do not affect this decision. A user can sign off on a partially paired screen without a single confirmed agreement. The scorer itself provides no evidence that an upstream caller ruled this out.

## 5. Identical unlisted colors are reported as a departure — high confidence

resolve/ladder-resolver.ts:154–204. With no color tokens, design #123456 and page rgb(18, 52, 86), both name lookups fail. The last branch explicitly says the two depart without comparing them. A user changes a matching fill or adds a theme token to fix a nonexistent visual discrepancy.

## 6. A color resemblance is presented as proof of token use — high confidence

resolve/ladder-resolver.ts:65–79, 178–195 and 331–346. When an unbound design color lacks a token and the rendered color matches one, the resolver records the page as authored with that token and blames the design. It receives no element or declaration in this path. Hardcoded CSS matching a theme value gets the same answer as a variable reference. The user asks the designer to change the source while overlooking a hardcoded implementation.

## 7. Partial transparency disappears from scoring and token selection — high confidence

check/color-scorer.ts:264–277, 547–548 and 585–596, resolve/ladder-resolver.ts:65–79. Nonzero alpha is discarded before Lab comparison and omitted from the written hex. Opaque black and 10% black score as identical and can resolve to the same token. A user accepts a nearly invisible foreground or replaces an overlay with opaque black.

## 8. The stamper evaluates a JSX key expression twice — high confidence

identity/stamp-machine.ts:110–115 and 183–188, identity/stamper.ts:163–169. The original key remains and the list attribute repeats its expression. With key={nextId()}, the stamped list ID differs from the framework key and the counter advances twice. The user investigates the wrong list instance, and instrumentation changes the page being measured.

## 9. Copied explicit keys point to the first opening’s metadata — high confidence

identity/key-machine.ts:104–113, identity/stamper.ts:166 and 203–215, identity/trees.ts:71–90. For two openings declaring the same key, the store gives the second a fresh key. The transform preserves both original literals. Looking up the second stamp by its emitted key retrieves the first opening’s tag, props and source. The user follows the wrong component attribution even though the sites differ.

## 10. An unread ancestor is identified as the cause of movement — high confidence

check/displaced.ts:23–37 and 63–68, check/image-levels.ts:240–244. A flat parent crop has unread registration. Its shift is null, which qualifies it as stationary when a child shifts. The explanation names the parent as the fault. A user changes container spacing without evidence that the parent stayed put.

## 11. A better offset is treated as proof the drawing is intact — high confidence

check/image-levels.ts:215–257, check/displaced.ts:23–37 and check/unexplained.ts:70–75. Any improvement beyond the displacement tolerance qualifies. A replacement graphic can share one vertical edge shifted by 5px while the rest of its shape differs. Independent row and column overlap has no minimum final agreement or check of the remaining image difference. The user moves the graphic and leaves the wrong artwork in place.

## 12. Unscored statements become honoured — high confidence

check/unexplained.ts:39–48. One hint and no violated delta suffice, even if every delta is advisory or absent. The explanation asserts every statement was honoured. A user rules out a property the tool could not score and looks elsewhere for the pixel difference.

## 13. A new residue pair bypasses the ancestry check — high confidence

pairing/measured.ts:194–212 and pairing/cover.ts:171–199, 235–255. The ancestry filter captures only the grounded edges. Mutual leftovers then become anchors inside coverResidue. A remaining sibling can join one of those new anchors because the filter has no record of its partner. The user sees an independent missing sibling classified as part of an existing element and skips building it.

## 14. Repeated identical children disappear from tree matching — high confidence

pairing/tree-match.ts:99–110 and 129–146. In two identical parents each containing two same-shaped leaves, both left leaves select the first right leaf. The taken check discards the second match. Leaves have no descendants to recover a bottom-up score. A user recreates a supposedly missing repeated icon even though both copies exist. This applies to the GumTree strategy.

## 15. Reflow uses an average in place of the smallest child — high confidence

check/stated-tree.ts:257–272 and 630–638, check/delta-machine.ts:243–251. A 400px row with 100px and 300px children is recorded as 200px per child. For a 150px minimum this suppresses a conflicting arrangement as advisory. The user leaves the narrow child squeezed. Padding and gaps can cause the same error with equal children.

## 16. A padding failure can quote a correct side — high confidence

check/delta-machine.ts:388, 399–401 and 665–684. Each side is scored separately but all use the same ordered list for the observed value. With only longhands, top 8px and left 24px against 8px all around, the left violation quotes 8px from the top. The user sees the requested value already applied and dismisses the real left inset error.

## 17. Adjacent inline runs gain invented spaces — high confidence

check/text-scorer.ts:36–47. A parent with no direct text joins children with spaces before consulting rendered text. Adjacent spans rendering “PayPal” become “Pay Pal” even when the parent reports “PayPal”. The user rewrites correct copy or removes intentional inline styling.

## 18. Unattributed differences report zero differing pixels — high confidence

check/image-levels.ts:360–395 and 548–575, check/unexplained.ts:68–70. The blob has a real differing count, but the projected difference drops it. An unnamed blob cannot match a pair, so both counts default to zero. A user sorting by differing pixels overlooks a potentially large missing region.

I found no additional actionable defect in resolve/unit-fit.ts, check/outside.ts, pairing/retention.ts or the model schemas themselves. I omitted style-only violations and did not run tests or builds.

---

# Review C — tools, store, page, hints, figma, shots, vocabulary

I opened and read all 88 files in full under packages/plugins/design-experimental/src in /Users/omri/.herdr/worktrees/aidx/chore-codex-reads-the-tools. The brief's /Users/omri/Public/web/aidx lacked this package. I could not verify equivalence to feat/design-experimental-skeleton without Git. Coverage was tools 15, store 17 including migrations, page 14, hints 18, figma 15, shots 4 and vocabulary 5. Static review only. Paths below are relative to src.

## Findings ranked by user impact

1. **A check with no page readings can erase the last real findings. High confidence.** `tools/design-check.ts:74–77,358–369,441–465`, `store/mapping-store.ts:1145–1171`. With a stored pairing and a readable design, a null DOM skips key validation and leaves the mapping intact. The check has no readings but still scores that mapping. For a full frame the pair count passes, so the transaction writes zero violations and deletes the prior findings and unexplained rows for that revision and region. A user reviewing history sees a clean tally after a failed measurement and closes outstanding work. The immediate reply's finished flag does not survive in the tally.

2. **A partial desktop read can replace current design text with stale copy. High confidence.** `figma/mcp-fom.ts:151–166`, `store/design-cache.ts:225–253`, `figma/fom-reader.ts:384–405`. If only B lacks text, the cache flattens the missing facts to “text” and replaces text on every matching node, including A whose new wording was read successfully. It also clears the missing-fact notices even for nodes absent from the cache and for sizing, which the merge always takes from live data. A user can revert A to yesterday's wording or trust a sizing check that had no sizing data.

3. **A missing frame can silently select a different design. High confidence.** `figma/fom-reader.ts:364–367`, `figma/design-source.ts:36–46,114–125`, `figma/mcp-fom.ts:182–183`. A named node missing or null in a multi-frame disk document falls back to the first non-null entry. Desktop metadata likewise falls back to the first shape when the requested ID is absent. A user asking for mobile can implement desktop spacing under the mobile reference. The unnamed pasted-document case does need a default, but the fallback also applies to explicit IDs.

4. **A tablet-only layout can disappear from the measured range. High confidence.** `vocabulary/css-harvest.ts:174–184,211–227`, `vocabulary/declared-breakpoints.ts:87–93`, `page/intervals.ts:76–81,201–219`. A media rule between 700 and 900 px that sets both display and gap on .cards contributes neither a root token nor a single-declaration utility. Its boundaries disappear. With identical structure at 360 and 1920 the search stops, and requests for 390 and 768 in that order produce just the 390 reading. A user accepts the reported range and ships a broken tablet layout.

5. **One screenshot supplies evidence for every width. High confidence.** `tools/design-check.ts:422–456`, `tools/departures.ts:265–285,308–316`. The check takes one regional comparison, then passes it and the first DOM to every interval. A mobile-only departure can carry desktop crops and desktop displacement evidence. A user dismisses the mobile issue after opening two identical desktop crops or edits the ancestor that moved only on desktop.

6. **A child region can reuse an obsolete Figma image. High confidence.** `store/shot-cache.ts:36–46`, `figma/figma-api.ts:233–248`. After a direct read and export of child C, a newer parent read can contain a changed C. The lookup prefers any direct C row over the newer containing document, so it retrieves the old render key and cached PNG. A user changes a correct implementation to match a superseded image.

7. **Subregion checks silently lose their history. High confidence.** `tools/design-check.ts:60–77,225–231`, `store/mapping-store.ts:1121–1144`. The caller counts only standings inside the region. The store compares that count with every solved edge in the revision. Checking a five-node subtree of a fifty-node pairing skips the entire write with only a log warning. A user querying findings later sees no record of the departures and leaves the subtree unfixed.

8. **The query supplied with a secondary frame can return zero rows. High confidence.** `tools/design-check.ts:249–264`, `tools/design-query.ts:205–212`, `store/mapping-store.ts:121–139,1001–1016,1057–1068`. Check can select frame B from [A, B]. Query always selects A, even with B's revision, and the store requires both target and revision to match. A user following B's ballot or asset query concludes the supporting evidence was never collected and discards a valid finding.

9. **An unexamined pair gets a clean pixel reading. High confidence.** `tools/departures.ts:130–146`. A successful regional comparison with no matching pair and no attributed difference returns saw “nothing”. The same branch accepts zero weighed and zero excluded pixels. A user filtering by saw treats an unexamined node like a visually verified one and deprioritizes its departure.

10. **The disk renderer turns circles into squares. High confidence.** `figma/design-source.ts:114–125`, `shots/painted-shots.ts:50–60,107–118,309–321,434–451`. ELLIPSE takes the solid rectangular fill path. Corner radii are also ignored. The result is returned as a successful design image with no shape warning. A user inspecting the difference at all four corners can remove the correct rounding from an avatar.

11. **A losing CSS rule can become the reported sizing instruction. High confidence.** `hints/growth.ts:81–92`, `hints/hint-reader.ts:1040–1068`. Growth discards unrecognized values before choosing the winning declaration. With .card setting width to 200px and a more specific rule setting it to var(--full) resolving to 100%, the reader reports fixed width from .card against a fill design. A user removes or rewrites a shared class that did not determine this element's width.

12. **Percentage typography produces incorrect pixel targets. High confidence.** `figma/window-document.ts:91–109`, `figma/fom-reader.ts:239–247`, `hints/hint-reader.ts:761–779`. For 20px text with 150% leading and 5% tracking, the browser reader drops the spacing unit and the converter substitutes font size for non-pixel leading. The targets become 20px and 5px. A user changes correct 30px leading and 1px tracking, crowding lines and spreading letters.

13. **One unresolved padding side hides another actionable correction. High confidence.** `hints/hint-reader.ts:630–645`. If top padding needs removal and left padding produces an escape, the early return emits only the left escape. A user fixes the left side and leaves the known extra top padding in place.

14. **Inset and outer shadows compare as equal. High confidence.** `hints/hint-reader.ts:1355–1363,1376–1383,1440–1450`. Parsing retains only lengths and color from the first painted layer. A design inner shadow and an outer CSS shadow with identical numbers and color produce no effect hint. A user keeps a raised appearance where the control should look recessed.

15. **Historical width queries exclude the requested revision. High confidence.** `store/mapping-store.ts:1032–1050`. If revisions 7 and 8 both cover 768px, asking for 7 at 768 selects 8 as newest and also requires revision 7. A user sees no observations and incorrectly rules out the older measurement as a regression baseline.

16. **Changing the page changes the identity of an unchanged design statement. High confidence.** `tools/departures.ts:319–327`, `hints/text.ts:4–11`, `store/findings.ts:57–61,84–90`. Statement hashing includes renders and difference from a text hint. With design “Save”, changing the page from “Submit” to “Send” creates a new statement key. A user tracking the original key concludes the original issue stopped appearing even though the same label is still wrong.

## No additional findings

I found no separate actionable wrong answer in the generated migrations, object identity helper, reply reconstruction, stamp collection, or PNG transport. I excluded style-only violations and did not review the sibling directories. No tests, builds, memo, Git or PR operations were run.
