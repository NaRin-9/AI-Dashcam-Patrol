// @vitest-environment jsdom
import { describe, expect, it } from 'vitest'
import ProtectedRoute from '@/components/auth/ProtectedRoute'
import { homePathForRole, routes } from './index'

const routeAt = (path) => routes.find((route) => route.path === path)

describe('route configuration', () => {
  it.each([
    ['superadmin', '/superadmin'],
    ['admin', '/dashboard'],
    ['user', '/dashboard'],
    [undefined, '/dashboard'],
  ])('sends %s to %s after login', (role, path) => {
    expect(homePathForRole(role)).toBe(path)
  })

  it('has unique paths and the expected main routes', () => {
    const paths = routes.map(({ path }) => path)
    expect(new Set(paths).size).toBe(paths.length)
    expect(paths).toEqual(expect.arrayContaining([
      '/', '/dashboard', '/risk-cases', '/case-reviews', '/my-videos',
      '/notifications', '/settings', '/superadmin/users', '/login',
    ]))
  })

  it('does not expose a registration route', () => {
    expect(routeAt('/register')).toBeUndefined()
  })

  it.each([
    ['/risk-cases', ['user', 'superadmin']],
    ['/case-reviews', ['admin']],
    ['/notifications', ['user', 'admin']],
    ['/settings/notifications', ['user', 'admin']],
    ['/superadmin/users', ['superadmin']],
    ['/superadmin/departments', ['superadmin']],
  ])('protects %s for the specified roles', (path, roles) => {
    expect(routeAt(path).element.type).toBe(ProtectedRoute)
    expect(routeAt(path).element.props.roles).toEqual(roles)
  })

  it.each(['/dashboard', '/live-map', '/my-videos', '/profile', '/settings'])('requires login for %s', (path) => {
    expect(routeAt(path).element.type).toBe(ProtectedRoute)
    expect(routeAt(path).element.props.roles).toBeUndefined()
  })

  it.each([
    ['/settings', 'home'],
    ['/settings/appearance', 'appearance'],
    ['/settings/security', 'security'],
    ['/settings/notifications', 'notifications'],
    ['/settings/security/password', 'password'],
  ])('passes section %s to its settings page', (path, section) => {
    expect(routeAt(path).element.props.children.props.section).toBe(section)
  })
})
