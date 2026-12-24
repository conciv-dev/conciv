# A write API can accept a batch and create nothing

Found twice in one evening, independently, by two different callers.

## What happens

GitHub's secondary limit on content creation does not always announce itself. A batched GraphQL mutation
can answer **200 OK with no `errors` array** while creating none of what it was given.

Measured during a bulk issue import:

- The first full run reported `create batch N: 20 of 20 accepted` for all 14 batches, then
  `Created 200 of 275`. **The last 75 creations never happened.** No error, no 403, no `RATE_LIMITED`, so
  the caller's own retry never fired and nothing was logged.
- A second run repeated it exactly: 75 more "accepted", 0 created, repository total unchanged.
- A third run with a smaller batch and a longer interval created all 75. Later batches then failed
  _loudly_ with `was submitted too quickly` — the same limit, with its name attached.

The same thing hit a hand-run `gh issue create` the same evening: exit code 0, no output, no issue. Only
calling the REST endpoint directly surfaced the real answer:

```
403 You have exceeded a secondary rate limit and have been temporarily blocked from content creation.
```

So the failure is invisible from the tool's exit code, invisible from the response body, and invisible
from the logs. **A caller is told it succeeded.**

## Why it is worth writing down

It is the same shape as the defects this branch spent a day fixing: _an absence that reads as a success_.
A batch that reports acceptance and records nothing is a write API doing what our checker was doing when
it answered `done` for a measurement that never ran.

## The guard

Compare the number of recorded creations against the batch size, and stop or back off when a batch reports
acceptance but records nothing. Acceptance is not evidence; **the created records are.**

Any bulk writer against this API wants that check before it is trusted again — and the same question
should be asked of any other batched write we do.
