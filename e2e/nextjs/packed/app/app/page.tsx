'use client'

if (typeof document !== 'undefined') {
  document.body.append(
    Object.assign(document.createElement('p'), {
      textContent: '__CONCIV_API_BASE__' in window ? 'conciv ran before this app' : 'this app ran before conciv',
    }),
  )
}

export default function Home() {
  return <h1>A Next app with conciv installed from its packed tarballs</h1>
}
