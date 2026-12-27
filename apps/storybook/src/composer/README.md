# composer

## Overview

Storybook journey for a controlled `@conciv/ui-kit-chat` draft: the draft lives in the story's own signal, passed to `ChatProvider`, and the field is the `@conciv/ui-kit-tap` `RichTextField` wired to the chat-level `useComposer()` facade.

## Invariants

- `controlled-composer.stories.tsx:ParentOwnsTheDraft.play`: an outside write ("Append from outside") keeps the editor's focus and the user's caret, and resets undo, so undo after typing removes only the later typing and never the outside text; a quote set through the composer context ("Quote line 3", then `Composer.QuoteDismiss`) reaches the parent's draft next to the unchanged text; a `Suggestion.Trigger` outside `Composer.Root` writes into the same draft.

## Verification

- Run: `pnpm exec turbo run typecheck test --filter=conciv-storybook` and `pnpm lint` from the repo root (turbo builds the package and its dependencies first)
