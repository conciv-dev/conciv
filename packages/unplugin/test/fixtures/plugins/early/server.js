export default {
  id: 'early',
  enforce: 'pre',
  prelude: () => "window.__concivPreludeOrder = ['early']\n",
}
