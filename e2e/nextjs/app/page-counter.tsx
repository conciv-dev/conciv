'use client'

import {useState} from 'react'

export function PageCounter() {
  const [count, setCount] = useState(0)
  return (
    <button type="button" onClick={() => setCount(count + 1)}>
      Count is {count}
    </button>
  )
}
