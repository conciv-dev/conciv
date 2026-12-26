---
'@conciv/app': patch
'@conciv/types': patch
'@conciv/ui-kit-chat': patch
---

The `^C` beside the Stop button used to be a hardcoded string that no key answered: pressing Ctrl+C did nothing, and Escape was the only key that stopped a run. Stopping the run is now a real shortcut, `Stop the run`, bound to `Control+C` by default and rebindable in Settings › Shortcuts like every other one. It fires while focus is in the composer, only while a run is in flight, and goes through the same cancel path as the Stop button and Escape. With text selected it copies and does not stop. The key beside Stop is now rendered from the current binding, so it can never name a key that does not work, and shows nothing once the binding is cleared; the kit's own styled composer, which has no preferences to read, shows no hint instead of a key it cannot know. The composer context now publishes the `form` element `Composer.Root` renders (`useComposerContext().element()`), so anything inside a composer can scope a key to that one composer rather than to the whole document.
