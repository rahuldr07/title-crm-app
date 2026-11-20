import { useEffect, useRef, useState } from 'react'

const SEARCH_MS = 250

export function useUrlQuery(url: string, push: (q: string) => void): { query: string; setQuery: (q: string) => void; clear: () => void } {
  const [query, setQuery] = useState(url)
  const [seen, setSeen] = useState(url)
  const [pushed, setPushed] = useState(url)
  if (seen !== url) {
    setSeen(url)
    if (url !== pushed) {
      setPushed(url)
      setQuery(url)
    }
  }
  const latest = useRef(push)
  useEffect(() => {
    latest.current = push
  })
  useEffect(() => {
    if (query === pushed) return
    const wait = setTimeout(() => {
      setPushed(query)
      latest.current(query)
    }, SEARCH_MS)
    return () => clearTimeout(wait)
  }, [query, pushed])
  return {
    query,
    setQuery,
    clear: () => {
      setQuery('')
      setPushed('')
    },
  }
}
