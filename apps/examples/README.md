# examples

## Overview

Example host apps that wire conciv into a framework through `@conciv/it` plugins: Next.js and TanStack Start. The iOS overlay example host lives in [native/swift](../../native/swift/README.md).

## Subdirectories & Boundaries

- design-playground: [design-playground/README.md](./design-playground/README.md) - TanStack Start host app whose every page implements a frame of the Shadcn Space Figma UI Kit, so each page and width can be checked against the node that governs it.
- nextjs-app: [nextjs-app/README.md](./nextjs-app/README.md) - Next.js example host app wired to conciv through `@conciv/it/plugin/nextjs`.
- shadcn-start: [shadcn-start/README.md](./shadcn-start/README.md) - TanStack Start host app built with Tailwind and shadcn/ui, which implements a Figma frame so the design plugin can be paired against a real page.
- tanstack-start: [tanstack-start/README.md](./tanstack-start/README.md) - TanStack Start (React) example host app wired to conciv through `@conciv/it/plugin/vite`.
