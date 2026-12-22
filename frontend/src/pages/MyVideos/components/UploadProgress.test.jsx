// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest'
import { cleanup, render, screen } from '@testing-library/react'
import UploadProgress from './UploadProgress'

afterEach(() => { cleanup() })

describe('UploadProgress', () => {
  it('clamps out-of-range and NaN percentages between 0 and 100 and sets aria-label', () => {
    const { rerender } = render(<UploadProgress percent={-25} label="อัปโหลด clip.mp4" />)
    const bar = screen.getByLabelText('อัปโหลด clip.mp4')
    expect(bar.getAttribute('aria-valuenow')).toBe('0')

    rerender(<UploadProgress percent={145} label="อัปโหลด clip.mp4" />)
    expect(screen.getByLabelText('อัปโหลด clip.mp4').getAttribute('aria-valuenow')).toBe('100')

    rerender(<UploadProgress percent={Number.NaN} status="exception" label="อัปโหลด clip.mp4" />)
    expect(screen.getByLabelText('อัปโหลด clip.mp4').getAttribute('aria-valuenow')).toBe('0')
  })
})
