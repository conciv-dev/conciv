# Site roster

`sites-v1.json` lists the third-party Sites that the S-01, S-02 and S-03 spikes use. Check it with:

```
node apps/spike-rig/spikes/_roster/check.ts [--json] [<roster path> | -]
node --test apps/spike-rig/spikes/_roster/check.test.ts
```

The check exits 0 when every predicate passes, 1 when any fails, and 2 when nothing fails but something cannot be
decided yet.

## Status of this roster

- It is a candidate list written from general knowledge. **No page was loaded.** Reachability, robots rules, whether a
  page needs a login, and the `static` or `spa` label are all unverified.
- `robotsCheckedAt` and `robotsAllowsPath` are `null` on every entry. They are filled in by the step that is allowed to
  fetch `robots.txt`, which needs the product lead's approval to load third-party pages (H-19). Until then predicate Q4
  reads `UNDECIDED: H-19`, and so does the roll-up Q7. The `null` value is an addition to the frozen roster form, which
  has booleans only; the check treats a `null` pair as "not checked" and a half-filled pair as an error.
- The check tests the form of the roster and its mixes. It cannot tell whether the Sites are good choices.

## What the roster holds

| use           | Sites                                          | mix                        |
| ------------- | ---------------------------------------------- | -------------------------- |
| S-01          | 12, all different from the S-02 and S-03 Sites | 4 news, 4 saas, 4 commerce |
| S-02 and S-03 | the same 20 for both                           | 10 static, 10 spa          |

32 Sites in all. Every Site has its own `siteKey` (registrable domain), so no two entries share one.

Spread of the 20 S-02 and S-03 Sites: 7 reference, 7 other, 4 commerce, 2 news. The two scraping-practice shops show
prices, the shop demos add an order form and a login form, and a status page supplies an alert region. S-03 needs such
regions for the requests that must touch sensitive areas.

## Predicates

| id  | predicate                                                                                     |
| --- | --------------------------------------------------------------------------------------------- |
| Q1  | exactly 12 S-01 Sites: 4 news, 4 saas, 4 commerce                                             |
| Q2  | exactly 20 S-02 Sites: 10 static, 10 spa                                                      |
| Q3  | exactly 20 S-03 Sites                                                                         |
| Q4  | every Site allows automation on its path (`robotsAllowsPath` true)                            |
| Q5  | no denylisted Site: a bank, a health service, a government or ID host, or a payment processor |
| Q6  | a `needsLogin` Site is used only by S-01, and the list of them is handed to a human           |
| Q7  | everything above passes                                                                       |
| X1  | the file matches its schema                                                                   |
| X2  | no `siteKey` repeats                                                                          |
| X3  | every url is https and under its `siteKey`                                                    |
| X4  | `robotsCheckedAt` and `robotsAllowsPath` are both set or both `null`                          |

The denylist is in `check.ts`: a list of domains, the host labels `gov`, `gouv`, `gob`, `mil` and `bank`, and name
fragments such as `bank`, `health`, `clinic`, `paypal` and `stripe`. A hit is a failure, never a warning.

## Human asks

Two S-01 Sites need a logged-in test account, and agents never create third-party accounts:

| Site        | what is needed                                                           |
| ----------- | ------------------------------------------------------------------------ |
| trello.com  | a free account with one board that holds invented cards and no real data |
| todoist.com | a free account with a few invented tasks and no real data                |

Both sit in S-01 Variant v4. If no accounts are given, that Variant is held and the rest run. As an alternative to
accounts, the product lead may approve public substitutes and the roster is regenerated: `demo.matomo.cloud` (matomo.cloud) and
`github.com/facebook/react/actions` (github.com) are candidates for a saas dashboard that needs no login.

## Reserve candidates

Used when a Site fails capture before the lock (`spikes/S-01/protocol/capture.md`). Same category as the Site replaced.
They are as unchecked as the rest, and loading them needs the same approval.

| category | reserve                                                              |
| -------- | -------------------------------------------------------------------- |
| news     | `https://www.reuters.com/`, `https://www.aljazeera.com/`             |
| saas     | `https://demo.matomo.cloud/`, `https://app.diagrams.net/`            |
| commerce | `https://www.automationexercise.com/`, `https://www.ikea.com/us/en/` |
