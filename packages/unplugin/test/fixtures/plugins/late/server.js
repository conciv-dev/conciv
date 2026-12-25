export default {
  id: 'late',
  enforce: 'post',
  prelude: () => "(window.__concivPreludeOrder ??= []).push('late')\n",
}
