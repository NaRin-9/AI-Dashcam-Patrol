// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, useNavigate } from 'react-router-dom'
import { ScrollToTop } from './router'

function Navigation() {
  const navigate = useNavigate()
  return <>
    <button onClick={() => navigate('/next')}>Next page</button>
    <button onClick={() => navigate('/next?filter=active')}>Change query</button>
    <span data-testid="location">Navigation ready</span>
  </>
}

afterEach(() => vi.restoreAllMocks())

it('scrolls to the top on pathname changes, but not query changes', async () => {
  const scrollTo = vi.fn()
  vi.stubGlobal('scrollTo', scrollTo)
  const user = userEvent.setup()
  render(<MemoryRouter initialEntries={['/start']}><ScrollToTop /><Navigation /></MemoryRouter>)
  expect(screen.getByTestId('location')).toBeTruthy()
  expect(scrollTo).toHaveBeenCalledTimes(1)
  await user.click(screen.getByRole('button', { name: 'Next page' }))
  expect(scrollTo).toHaveBeenCalledTimes(2)
  expect(scrollTo).toHaveBeenLastCalledWith(0, 0)
  await user.click(screen.getByRole('button', { name: 'Change query' }))
  expect(scrollTo).toHaveBeenCalledTimes(2)
  vi.unstubAllGlobals()
})
