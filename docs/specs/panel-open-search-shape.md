# The `open` search param takes the shape TanStack Router asks for

Status: to build. Owner: the panel. Branch: on top of `fix/panel-open-gaps` (PR #1637).

## What is wrong today

`packages/frontend-defaults/src/lib/session-search-schemas.ts:5` declares the panel's open state as

```ts
open: z.literal(true).optional().catch(undefined),
```

A literal-and-absent pair, where the router's own guidance is a value with a default that the
middleware strips when it equals that default
(<https://tanstack.com/router/latest/docs/framework/react/guide/search-params>: "Another common use case
is to strip out search params from links if their default value is set. TanStack Router provides a
generic implementation for this use case via `stripSearchParams`"):

```tsx
const searchSchema = z.object({showAdvanced: z.boolean().default(false)})

export const Route = createFileRoute('/products')({
  validateSearch: zodValidator(searchSchema),
  search: {middlewares: [stripSearchParams({showAdvanced: false})]},
})
```

Everything awkward about the panel's address follows from the shape, not from the router:

- The type of "true" has to be hand-held at every writer, because `true` widens to `boolean` and the
  schema will not take a `boolean`. That is `const open: true = true` in `lib/panel.ts`, a second copy of
  it added in `runtime/plugin/host-apis.tsx`, and now a `Required<Pick<z.infer<...>, 'open'>>` helper
  invented to launder the same literal.
- "Closed" is spelled `open: undefined` in six places, which reads as "no opinion" and is really "shut".
- Every reader has to restate the comparison: `search.open === true` in `lib/panel.ts`, `routes/quick.tsx`
  and `routes/login.tsx`, `search.open ?? false` in `routes/panel.tsx`.

## The shape to build

```ts
open: z.boolean().default(false).catch(false),
```

and on the root route (`routes/__root.tsx`), add it to the strip that is already there:

```ts
stripSearchParams({open: false, sessionSearch: '', allProjects: false}),
```

`stripSearchParams` deletes a param whose value is deep-equal to the default, so a closed panel keeps the
address clean exactly as the absent param does today, and `?open=true` is still the only thing that
appears in a URL.

### What follows

- **Reading.** `usePanelOpen()` is `state.location.search.open` — no `=== true`. `routes/panel.tsx:69`
  is `search.open` — no `?? false`. The guards in `routes/quick.tsx` and `routes/login.tsx` are
  `if (search.open)`.
- **Showing.** `{...prev, open: true}` plainly, everywhere. The `const open: true`, the `SHOWING`
  constant and the `showingPanel` helper all go; `runtime/plugin/host-apis.tsx` loses its copy. The bare
  `search: {open: true}` navigations to a named route stay as they are.
- **Closing.** `{...prev, open: false}`, not `open: undefined`. Same for the `beforeLoad` redirects in
  `routes/quick.tsx` and `routes/login.tsx`, and for `lib/quick-search.ts`'s `linkOptions`.
- **The route guards do not change.** `/quick`, `/login` and `/pip/$sessionId` keep
  `stripSearchParams(['open'])`: the array form deletes the param whatever its value, which is what
  "this screen is not the panel" means, and it still runs only when a location is built — the `beforeLoad`
  redirects still carry history traversal.
- **`retainSearchParams(['open', ...])` on the root stays.** With a default it matters less, but a link
  that means to carry the open panel along still says so.

## Out of scope

The schema change does not close the open-state lie on an address no route matches (PR #1637 states that
limitation); nothing here makes an unmatched address validate.

## Proof

- The existing journeys pass unchanged: the panel's open, close, minimize, the dock, the quick terminal's
  toggle, the pop-out, and the three open-on-load rules. A changed assertion is a behaviour change and
  wants saying out loud in the report.
- One journey must show the address itself: opening the panel puts `?open=true` in the address, closing it
  leaves the address with no `open` at all (not `open=false`). That is the whole point of the default plus
  the strip, and nothing today asserts it.
- `grep -rn "open: undefined\|open === true\|open: true = true\|SHOWING" packages/frontend-defaults/src`
  comes back empty.
