import { useEffect, useState } from 'react'

export type Route = 'listings' | 'requirements'

function parse(hash: string): Route {
  return hash.replace(/^#\/?/, '') === 'requirements' ? 'requirements' : 'listings'
}

export function useRoute(): [Route, (route: Route) => void] {
  const [route, setRoute] = useState<Route>(() => parse(window.location.hash))

  useEffect(() => {
    const onChange = () => setRoute(parse(window.location.hash))
    window.addEventListener('hashchange', onChange)
    return () => window.removeEventListener('hashchange', onChange)
  }, [])

  const navigate = (next: Route) => {
    window.location.hash = `#/${next}`
  }

  return [route, navigate]
}
