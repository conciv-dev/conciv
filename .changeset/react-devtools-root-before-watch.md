---
'@conciv/app': patch
---

The React tab keeps a root that rendered before the panel began watching for renders. It followed React's commits and listed only the roots that committed after it subscribed, so on a Next.js development page the dev overlay's root could be the only one it held and the page's own components were missing from the tree.
