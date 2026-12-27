# Which verdicts are stale — a decision digest, 2026-12-24

The `predictions` line reads **2 named of 6**. Four predictions carry a `verdict` a person wrote when the
tool could not find the departure. The tool now finds three of them at every node their own evidence names.
`grade.ts:509` returns that `verdict` field verbatim once the evidence is present, so the line cannot move
until a person looks and writes it. This document is so that looking takes minutes.

Nothing here changes a verdict. Every number was measured by `pnpm run grade` at this commit.

## 1. typeface: the kit sets Google Sans, the app renders the font-sans stack

- judged **missed** by a person; the run reports at **6 of 6** nodes its evidence names

| design node  | route@width        | kind   | placed                         | page picture        | design picture      |
| ------------ | ------------------ | ------ | ------------------------------ | ------------------- | ------------------- |
| `2364:352`   | `/pricing-02@375`  | escape | `src/routes/pricing-02.tsx:72` | `a28e6e3b5598….png` | `7c426dc4ca0c….png` |
| `2364:381`   | `/pricing-02@375`  | escape | `src/routes/pricing-02.tsx:65` | `3d3b66c49287….png` | `dbf08da19e99….png` |
| `2364:413`   | `/pricing-02@375`  | escape | `src/routes/pricing-02.tsx:72` | `9b7acbaeefa5….png` | `5669870c9683….png` |
| `2287:4612`  | `/pricing-02@1440` | escape | `src/routes/pricing-02.tsx:72` | `6111e1524234….png` | `e7b5bbe34810….png` |
| `2259:14405` | `/pricing-02@1440` | escape | `src/routes/pricing-02.tsx:65` | `156d8d975b11….png` | `323a1f35f0b6….png` |
| `2287:4614`  | `/pricing-02@1440` | escape | `src/routes/pricing-02.tsx:72` | `9de60ac4f410….png` | `1a54247f33ec….png` |

## 2. colour: shadcn neutrals against the kit’s gray ramp — **named already**

## 3. radius: the kit states 12px, rounded-xl resolves to 14px

- judged **missed** by a person; the run reports at **10 of 10** nodes its evidence names

| design node  | route@width        | kind   | placed                         | page picture        | design picture      |
| ------------ | ------------------ | ------ | ------------------------------ | ------------------- | ------------------- |
| `2359:92`    | `/pricing-01@375`  | escape | `src/routes/pricing-01.tsx:42` | `3899b8515563….png` | `0814f210ed7a….png` |
| `2359:138`   | `/pricing-01@375`  | escape | `src/routes/pricing-01.tsx:42` | `69cfe0b25b3b….png` | `df6276c6b365….png` |
| `2277:14561` | `/pricing-01@1440` | escape | `src/routes/pricing-01.tsx:42` | `d8ed4604604e….png` | `fdcd7ceeaf27….png` |
| `2287:90`    | `/pricing-01@1440` | escape | `src/routes/pricing-01.tsx:42` | `07c22c9891d2….png` | `70544821f9b7….png` |
| `2364:349`   | `/pricing-02@375`  | escape | `src/components/ui/card.tsx:6` | `8732ec0793a3….png` | `529b6dccddb4….png` |
| `2364:377`   | `/pricing-02@375`  | escape | `src/components/ui/card.tsx:6` | `d267249f5cc3….png` | `476c8f17bc85….png` |
| …and 4 more  |                    |        |                                |                     |                     |

## 4. casing drift in four Pricing 01 feature strings — **named already**

## 5. fixed columns on mobile: 240px features, 248px copy

- judged **missed** by a person; the run reports at **0 of 0** nodes its evidence names

- **no evidence list exists**, so nothing can confirm placement. This one needs its nodes derived from
  the design first, the way predictions 1 and 3 were.

## 6. badge and card geometry

- judged **wrong-node** by a person; the run reports at **1 of 1** nodes its evidence names

| design node | route@width       | kind | placed                         | page picture        | design picture      |
| ----------- | ----------------- | ---- | ------------------------------ | ------------------- | ------------------- |
| `2364:378`  | `/pricing-02@375` | gap  | `src/routes/pricing-02.tsx:61` | `9ce5fd6a5c62….png` | `a8c1857f0f2b….png` |

## What a verdict change would mean

Setting a `verdict` to `named` asserts that a person read those findings and agrees the tool names the
departure at the right place. It is the one field in this file that records a human having looked, which is
why no lane and no orchestrator wrote it. `real` and `false` do not move either way.

The digests above are the picture filenames. Do NOT look for them under a grade run's own store: that is a
temp directory per run and is gone as soon as it finishes. A finding carries its pictures in `assets`, so
`design_query --from assets` with the route, revision and node opens the same bytes from the plugin's own
storage, and each row says in `opens` where its bytes are.
