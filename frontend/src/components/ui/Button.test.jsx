// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import Button from './Button'

afterEach(cleanup)

it('calls click when enabled and disables while loading', () => {
  const click = vi.fn()
  const view = render(<Button onClick={click}>Save</Button>)
  fireEvent.click(screen.getByRole('button', { name: 'Save' }))
  expect(click).toHaveBeenCalledOnce()
  view.rerender(<Button loading onClick={click}>Save</Button>)
  const button = screen.getByRole('button', { name: 'Save' })
  expect(button.disabled).toBe(true)
  expect(button.getAttribute('aria-busy')).toBe('true')
})
