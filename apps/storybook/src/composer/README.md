# composer

## Overview

Storybook journey for a controlled `@conciv/ui-kit-chat` draft: the draft lives in the story's own signal, passed to `ChatProvider`, and the field is the `@conciv/ui-kit-tap` `RichTextField` wired to the chat-level `useComposer()` facade.

## Invariants

- `controlled-composer.stories.tsx:ParentOwnsTheDraft.play`: an outside write ("Append from outside") keeps the editor's focus and undo history, puts the caret at the end of the outside text, and undo never removes the outside text; a `Suggestion.Trigger` outside `Composer.Root` writes into the same draft.

## Verification

- Run: `pnpm exec turbo run typecheck test --filter=conciv-storybook` and `pnpm lint` from the repo root (turbo builds the package and its dependencies first)
