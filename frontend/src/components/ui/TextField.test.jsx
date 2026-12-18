// @vitest-environment jsdom
import { afterEach, expect, it } from 'vitest'
import { cleanup, render, screen, fireEvent } from '@testing-library/react'
import TextField, { PasswordField } from './TextField'

afterEach(cleanup)

it('connects its label and error to the input', () => {
  render(<TextField id="email" label="Email" error="Required" />)
  const input = screen.getByLabelText('Email')
  expect(input.getAttribute('aria-invalid')).toBe('true')
  expect(input.getAttribute('aria-describedby')).toBe('email-error')
  expect(screen.getByRole('alert').textContent).toBe('Required')
})

it('toggles password visibility', () => {
  render(<PasswordField id="password" label="Password" />)
  const input = screen.getByLabelText('Password')
  expect(input.type).toBe('password')
  fireEvent.click(screen.getByRole('button', { name: 'แสดงรหัสผ่าน' }))
  expect(input.type).toBe('text')
  fireEvent.click(screen.getByRole('button', { name: 'ซ่อนรหัสผ่าน' }))
  expect(input.type).toBe('password')
})
