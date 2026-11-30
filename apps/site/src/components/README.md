# components

## Overview

Shared React components for the site: MDX component map, client-only Mermaid, the live widget mount, the 404 page, the click spark and the pointer-proximity text.

## Subdirectories & Boundaries

- [brand](./brand/README.md), [landing](./landing/README.md), [ui](./ui/README.md)

## Invariants

- `live-widget-mount.tsx:LiveWidgetMount`: renders nothing on mobile (`useIsMobile`), and nothing on docs pages below `md` so the launcher never covers docs content
- `click-spark.tsx:ClickSpark`: draws no sparks under reduced motion

## Side Effects

- `live-widget-mount.tsx:LiveWidgetMount`: loads and mounts the conciv widget in the browser
- `VariableProximity.tsx`: `pointermove` listener

## Verification

- Run: `pnpm exec turbo run typecheck test --filter=site` and `pnpm lint` from the repo root (turbo builds the package and its dependencies first)
