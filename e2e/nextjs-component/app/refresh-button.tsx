'use client'

import {useState, useTransition} from 'react'
import {useRouter} from 'next/navigation'

export function RefreshButton() {
  const router = useRouter()
  const [refreshing, startRefresh] = useTransition()
  const [refreshes, setRefreshes] = useState(0)
  const refresh = () =>
    startRefresh(() => {
      router.refresh()
      setRefreshes((count) => count + 1)
    })
  return (
    <div>
      <button type="button" onClick={refresh} disabled={refreshing}>
        Refresh
      </button>
      <p>{`Server refreshes: ${refreshes}`}</p>
    </div>
  )
}
