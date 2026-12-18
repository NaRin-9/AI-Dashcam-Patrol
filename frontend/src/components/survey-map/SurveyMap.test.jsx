// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest'
import { cleanup, render } from '@testing-library/react'
import L from 'leaflet'
import SurveyMap from './SurveyMap'

const remove = vi.fn()
const disconnect = vi.fn()
vi.mock('leaflet', () => ({ default: {
  map: vi.fn(() => ({ setView: vi.fn().mockReturnThis(), fitBounds: vi.fn(), invalidateSize: vi.fn(), remove })),
  tileLayer: vi.fn(() => ({ on: vi.fn().mockReturnThis(), addTo: vi.fn() })),
  featureGroup: vi.fn(() => ({ addTo: vi.fn().mockReturnThis(), getBounds: () => ({ isValid: () => false }), remove: vi.fn() })),
  marker: vi.fn(() => ({ on: vi.fn().mockReturnThis(), addTo: vi.fn(), getLatLng: () => [13.7, 100.5] })),
  divIcon: vi.fn(), polyline: vi.fn(() => ({ addTo: vi.fn() })),
} }))
vi.mock('@/components/risk-cases/RiskDetails', () => ({ default: () => null }))
afterEach(() => { cleanup(); vi.clearAllMocks(); vi.unstubAllGlobals() })

it('converts coordinates for markers and cleans up the map', () => {
  vi.stubGlobal('ResizeObserver', class { observe() {} disconnect() { disconnect() } })
  const view = render(<SurveyMap data={{ cases: [{ id: 'C1', riskLevel: 'near', confirmedLocation: [100.5, 13.7] }] }} />)
  expect(L.marker).toHaveBeenCalledWith([13.7, 100.5], expect.any(Object))
  view.unmount()
  expect(remove).toHaveBeenCalledOnce()
  expect(disconnect).toHaveBeenCalledOnce()
})
