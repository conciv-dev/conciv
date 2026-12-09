# ui-kit-chat/src/primitives/suggestion

## Overview

Headless suggestion item: title, description and a trigger that sends the suggestion prompt.

## Interface

- `suggestion.tsx`: the `Suggestion` parts and their provider.

## Invariants

- `suggestion.tsx:useSuggestion` throws `Suggestion.* must be used within a Thread.Suggestions item` without a provider.

## Side Effects

- `suggestion.tsx:Trigger` calls the user `onClick`, then `chat.sendMessage(suggestion().prompt)`; a refused send goes to `onSendError` of the `ComposerHandlersProvider`; the kit logs nothing, so with no handler set the failure is rethrown (an unhandled rejection) instead of being dropped. `../thread/thread.tsx:Suggestion` does the same.

## Verification

- Run: `pnpm exec turbo run build typecheck --filter=@conciv/ui-kit-chat` from the repo root
