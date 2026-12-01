# Corpus file formats

All files live in `apps/spike-rig/spikes/S-01/protocol/corpus/`. None exists yet: the prompts are authored under
`prompt-sourcing.md`, and the lock is a human act.

| file               | holds                                                      |
| ------------------ | ---------------------------------------------------------- |
| `prompts-v1.jsonl` | the 60 scored prompts, one JSON object per line            |
| `smoke-v1.jsonl`   | the 6 smoke prompts, same record format, never scored      |
| `LOCK.json`        | the lock                                                   |
| `voided.json`      | prompts voided after the lock (`exclusions.md`, section 2) |

## Prompt record

One line per prompt. Unknown fields are rejected.

| field             | type    | rule                                                                                                                                                                      |
| ----------------- | ------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `v`               | `1`     | literal                                                                                                                                                                   |
| `promptId`        | string  | `<variantId>-t<nn>`, for example `v1-t01`. `nn` is the turn index with two digits                                                                                         |
| `variantId`       | string  | one of the Variants in `variants-v1.json`                                                                                                                                 |
| `turnIndex`       | integer | 1 to 10. Turns 1 to 5 are on the Variant's first Site, turns 6 to 10 on its second                                                                                        |
| `siteKey`         | string  | the roster `siteKey` of the Site the prompt is about                                                                                                                      |
| `text`            | string  | what the person types: 5 to 60 words, unique, no code, no URL, no sensitive term                                                                                          |
| `kind`            | enum    | `restyle`, `declutter`, `rearrange`, `retext`, `insert` or `revise`                                                                                                       |
| `revises`         | string  | `promptId`. Required for `revise`, forbidden otherwise. An earlier, non-revise prompt of the same 5-turn block                                                            |
| `extends`         | string  | `promptId`. Required for the non-revise prompt at block position 4 or 5, forbidden elsewhere. An earlier, non-revise prompt of the same block                             |
| `pick`            | object  | optional. At least one of `css`, `role`, `text`. Two or three prompts per block carry one                                                                                 |
| `expressibleWith` | array   | one or more of `hide`, `setText`, `setAttr`, `addClass`, `removeClass`, `setStyle`, `insert`, `move`, `css`. The author's statement of which ops could satisfy the prompt |
| `source`          | enum    | `x02-catalogue`, `product-lead` or `agent-drafted-human-edited`                                                                                                           |
| `approvedBy`      | string  | initials of the person who signed the prompt                                                                                                                              |

The turn log's `promptSha256` is the SHA-256 of the UTF-8 bytes of `text`, with no normalisation and no trailing newline.
The turn log's `promptId` is this file's `promptId`.

How consumers find the page for a turn: the capture for a prompt with a `pick` is
`captures/<siteKey>/prompts/<promptId>.json`; for a prompt without one it is `captures/<siteKey>/capture.json`
(`capture.md`).

## `LOCK.json`

```json
{
  "v": 1,
  "protocolVersion": 1,
  "lockedAt": "2026-12-05T10:00:00Z",
  "lockedBy": "initials or name of the product lead",
  "corpusSha256": "<sha256 of prompts-v1.jsonl bytes, 64 lowercase hex>",
  "captureSha256": {"bbc.com": "<sha256 of that Site's capture.json>"},
  "snapshotSha256": {"bbc.com": "<sha256 of that Site's snapshot.mhtml>"},
  "promptCaptureSha256": {"v1-t01": "<sha256 of captures/<siteKey>/prompts/v1-t01.json>"}
}
```

`captureSha256` and `snapshotSha256` have exactly one entry for each of the 12 S-01 Sites. `promptCaptureSha256` has one
entry for each prompt in the corpus that carries a `pick`, and none for any other. Make the hashes with `sha256sum` over
the file bytes. The lock is valid only while `corpusSha256` matches the corpus file as it stands, and while every stored
file matches its hash (predicate C8, with `--captures`).

## `voided.json`

```json
{
  "v": 1,
  "voided": [
    {
      "promptId": "v3-t07",
      "reason": "pick no longer resolves",
      "rule": "G6",
      "decidedBy": "initials",
      "decidedAt": "2026-12-09T08:00:00Z"
    }
  ]
}
```

## What `scripts/corpus-check.ts` decides

`node apps/spike-rig/scripts/corpus-check.ts [--json] [--lock <path>] [--captures <dir>] [--variants <path>] [<corpus path> | -]`

`--captures` is the `captures/` directory of `capture.md`, holding `<siteKey>/capture.json`, `<siteKey>/snapshot.mhtml`
and `<siteKey>/prompts/<promptId>.json`.

| id  | predicate                                                                                                                                                                                                                                                                                                                                                                    |
| --- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| C0  | every line parses and matches the prompt record                                                                                                                                                                                                                                                                                                                              |
| C1  | 60 prompts, ids match their turn, 10 turns in each of 6 Variants                                                                                                                                                                                                                                                                                                             |
| C2  | the pairing file lists each of the 12 S-01 roster Sites once, pairs only Sites of one category, and has 2 Variants per category                                                                                                                                                                                                                                              |
| C3  | turns 1 to 5 sit on a Variant's first Site and turns 6 to 10 on its second                                                                                                                                                                                                                                                                                                   |
| C4  | every block has one revise at position 4 or 5, one extending prompt, valid links, and the kind quota                                                                                                                                                                                                                                                                         |
| C5  | text length, uniqueness, no code characters, no sensitive terms                                                                                                                                                                                                                                                                                                              |
| C6  | two or three picks in every block                                                                                                                                                                                                                                                                                                                                            |
| C7  | the mix of `source` values, recorded only                                                                                                                                                                                                                                                                                                                                    |
| C8  | the lock matches its format, the corpus hash, and the key sets of its three hash maps. No lock file reads `UNDECIDED: H-04`. With `--captures <dir>` every `capture.json`, `snapshot.mhtml` and per-prompt file must also hash to the lock's value, and a missing file fails. Without `--captures` the hashes are not checked and C8 reads `UNDECIDED: captures`, never PASS |

Exit status: 0 all PASS, 1 any FAIL, 2 no FAIL but something UNDECIDED. With no corpus file the answer is
`UNDECIDED: H-04` and exit 2.

It checks form only. It cannot judge whether a prompt is expressible, realistic or well written, and it cannot see
whether a pick resolves on the stored page. Those are the human review and gate G6. `scripts/rebase-check.ts` is the separate reference for reading exit
item d from the Rebase ratios (`variants.md`).
