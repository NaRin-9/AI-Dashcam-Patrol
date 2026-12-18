// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest'
import { act, cleanup, renderHook } from '@testing-library/react'
import useMediaQuery from './useMediaQuery'

const queries = new Map()
function mediaQuery(query, matches = false) {
  const listeners = new Set()
  const mql = { matches, addEventListener: vi.fn((_, listener) => listeners.add(listener)), removeEventListener: vi.fn((_, listener) => listeners.delete(listener)) }
  queries.set(query, { mql, listeners })
  return mql
}

afterEach(() => { cleanup(); vi.unstubAllGlobals(); queries.clear() })

it('reads the initial match and updates when it changes', () => {
  const mql = mediaQuery('(max-width: 760px)', false)
  vi.stubGlobal('matchMedia', vi.fn(() => mql))
  const { result } = renderHook(() => useMediaQuery('(max-width: 760px)'))
  expect(result.current).toBe(false)
  mql.matches = true
  act(() => { for (const listener of queries.get('(max-width: 760px)').listeners) listener() })
  expect(result.current).toBe(true)
})

it('replaces the listener when the query changes and removes it on unmount', () => {
  const first = mediaQuery('first', false)
  const second = mediaQuery('second', true)
  vi.stubGlobal('matchMedia', vi.fn((query) => queries.get(query).mql))
  const { result, rerender, unmount } = renderHook(({ query }) => useMediaQuery(query), { initialProps: { query: 'first' } })
  expect(result.current).toBe(false)
  rerender({ query: 'second' })
  expect(result.current).toBe(true)
  expect(first.removeEventListener).toHaveBeenCalledWith('change', expect.any(Function))
  unmount()
  expect(second.removeEventListener).toHaveBeenCalledWith('change', expect.any(Function))
})
