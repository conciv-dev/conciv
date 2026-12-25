export default {
  id: 'early',
  enforce: 'pre',
  prelude: () => "(window.__concivPreludeOrder ??= []).push('early')\n",
}
