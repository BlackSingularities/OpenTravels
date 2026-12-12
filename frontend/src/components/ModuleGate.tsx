import { lazy } from 'react'
import { Outlet } from 'react-router-dom'
import type { ModuleId } from '../api/instance'
import { useInstance } from '../hooks/useInstance'

const NotFoundPage = lazy(() => import('../pages/NotFoundPage'))

/** Route wrapper: pages of an inactive module do not exist. */
export default function ModuleGate({ module }: { module: ModuleId }) {
  const { data } = useInstance()
  if (!data?.modules) return null
  return data.modules[module] ? <Outlet /> : <NotFoundPage />
}
