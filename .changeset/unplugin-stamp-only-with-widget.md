---
'@conciv/unplugin': patch
'@conciv/it': patch
---

The Vite plugin no longer stamps JSX source locations when `widget: false`, and a hook filter keeps the stamp to `.jsx` and `.tsx` sources outside `node_modules`, `dist` and `build`. A docs site with many MDX pages spent about 20 s of its first dev request parsing every module for nothing. The Vite peer range now starts at 6.3, the first version with hook filters.
