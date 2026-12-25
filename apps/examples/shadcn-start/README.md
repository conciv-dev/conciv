# shadcn-start-example

## Overview

A TanStack Start host app built with Tailwind and shadcn/ui, wired to conciv through `@conciv/it/plugin/vite`. It
exists to pair a real Figma frame against a real page: the design plugin reads the frame, measures this app, and
answers with hints, so the pairing can be checked end to end against components a design file actually describes.

## Subdirectories & Boundaries

- src/components/ui: the shadcn components this app renders.
- src/routes: the app's routes; `index.tsx` implements the paired Figma frame.
