// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { apiGet, apiPost } from '@/services/api'
import ReviewsPage from './ReviewsPage'

vi.mock('@/components/layout/app-shell/AppShell', () => ({ default: ({ children }) => children }))
vi.mock('@/services/api', () => ({ apiGet: vi.fn(), apiPost: vi.fn() }))
const first = { id: 1, side: 'left', videoName: 'a.mp4', frameOffsetMs: 9000, riskLevel: 'pending',
  evidence: [{ id: 11, tag: 'wire', offsetMs: 12300 }, { id: 12, tag: 'pole', offsetMs: 15600 }] }
const second = { ...first, id: 2, videoName: 'b.mp4', evidence: [] }

beforeEach(async () => {
  vi.stubGlobal('ResizeObserver', class { observe() {} unobserve() {} disconnect() {} })
  vi.stubGlobal('matchMedia', () => ({ matches: false }))
  apiGet.mockResolvedValue({ items: [first, second] })
  render(<ReviewsPage />)
  fireEvent.click(await screen.findByText(/เฟรม #1 /))
})
afterEach(() => { cleanup(); vi.unstubAllGlobals(); vi.resetAllMocks() })

it('uses the selected evidence time and falls back to the event time', () => {
  expect(screen.getByText(/เวลา 12.3 วินาที/)).toBeTruthy()
  fireEvent.click(screen.getByText(/ภาพเสาไฟฟ้า/))
  expect(screen.getByText(/เวลา 15.6 วินาที/)).toBeTruthy()
  fireEvent.click(screen.getByText(/เฟรม #2 /))
  expect(screen.getByText(/เวลา 9.0 วินาที/)).toBeTruthy()
})

it.each(['video:abc:deleted', null])('closes deleted evidence on event or resync %s', async detail => {
  apiGet.mockResolvedValueOnce({ items: [second] })
  await act(async () => { window.dispatchEvent(new CustomEvent('notification-updated', { detail })) })
  expect(screen.queryByText(/เฟรม #1/)).toBeNull()
  expect(screen.getByText('1 รายการ')).toBeTruthy()
})

it.each([true, false])('locks the selection while saving and recovers, success=%s', async success => {
  const save = Promise.withResolvers()
  apiPost.mockReturnValueOnce(save.promise)
  if (success) apiGet.mockResolvedValue({ items: [second] })
  fireEvent.click(screen.getByText('ไม่ใช่จุดเสี่ยง'))
  fireEvent.click(screen.getByText('ยืนยันว่าไม่ใช่จุดเสี่ยง'))
  fireEvent.click(screen.getByText(/เฟรม #2 /))
  fireEvent.click(screen.getByLabelText('ปิดรายละเอียดเฟรม'))
  fireEvent.click(screen.getByText(/ภาพเสาไฟฟ้า/))
  expect(screen.getByText('ตรวจสอบเฟรม #1')).toBeTruthy()
  expect(screen.getByText(/เวลา 12.3 วินาที/)).toBeTruthy()
  await act(async () => { if (success) save.resolve({}); else save.reject(new Error('save failed')) })
  if (success) expect(screen.queryByText(/เฟรม #1/)).toBeNull()
  else expect(screen.getByRole('alert').textContent).toBe('save failed')
  fireEvent.click(screen.getByText(/เฟรม #2 /))
  expect(screen.getByText('ตรวจสอบเฟรม #2')).toBeTruthy()
})

it('does not restore a reviewed frame when an older list response arrives late', async () => {
  const pending = Promise.withResolvers()
  apiGet.mockReturnValueOnce(pending.promise).mockResolvedValue({ items: [second] })
  window.dispatchEvent(new CustomEvent('notification-updated', { detail: 'video:b:processed' }))
  apiPost.mockResolvedValueOnce({})
  fireEvent.click(screen.getByText('ไม่ใช่จุดเสี่ยง'))
  fireEvent.click(screen.getByText('ยืนยันว่าไม่ใช่จุดเสี่ยง'))
  await screen.findByText('1 รายการ')
  await act(async () => { pending.resolve({ items: [first, second] }) })
  expect(screen.queryByText(/เฟรม #1/)).toBeNull()
})

it('disables confirmation when coordinates are whitespace or out of range', async () => {
  const confirmButton = () => screen.getByRole('button', { name: 'ยืนยันจุดเสี่ยง' })
  const latInput = screen.getByLabelText(/ละติจูดของจุดบนแผนที่/)
  const lngInput = screen.getByLabelText(/ลองจิจูดของจุดบนแผนที่/)

  fireEvent.mouseDown(screen.getByRole('combobox'))
  fireEvent.click(await screen.findByText('ใกล้แนวสายไฟ'))

  fireEvent.change(latInput, { target: { value: '   ' } })
  fireEvent.change(lngInput, { target: { value: '100.5' } })
  expect(confirmButton().disabled).toBe(true)

  fireEvent.change(latInput, { target: { value: '95' } })
  expect(confirmButton().disabled).toBe(true)
  expect(screen.getByText(/พิกัดไม่ถูกต้อง/)).toBeTruthy()

  fireEvent.change(latInput, { target: { value: '13.75' } })
  expect(confirmButton().disabled).toBe(false)
  expect(screen.getByRole('link', { name: /ดูตำแหน่งบนแผนที่/ })).toBeTruthy()
})

it('requires confirming rejection before sending the rejected decision', async () => {
  apiGet.mockResolvedValue({ items: [second] })
  apiPost.mockResolvedValue({})
  fireEvent.click(screen.getByText('ไม่ใช่จุดเสี่ยง'))
  expect(apiPost).not.toHaveBeenCalled()
  fireEvent.click(screen.getByText('ยกเลิก'))
  expect(screen.getByText('ไม่ใช่จุดเสี่ยง')).toBeTruthy()

  fireEvent.click(screen.getByText('ไม่ใช่จุดเสี่ยง'))
  fireEvent.click(screen.getByText('ยืนยันว่าไม่ใช่จุดเสี่ยง'))
  await screen.findByText('1 รายการ')
  expect(apiPost).toHaveBeenCalledWith('/reviews/1/decision', { decision: 'rejected', note: '' })
})
