import { BrowserRouter, Routes, Route, Navigate, Outlet, useLocation } from 'react-router-dom'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { ReactQueryDevtools } from '@tanstack/react-query-devtools'
import { useQuery } from '@tanstack/react-query'
import { authApi } from './api/auth'
import { useAuthStore } from './stores/authStore'
import { queryKeys } from './config/queryKeys'
import AppLayout from './components/layout/AppLayout'
import { BASE_PATH } from './config/env'

// Lazy imports for pages
import { lazy, Suspense } from 'react'
const LoginPage = lazy(() => import('./pages/LoginPage'))
const DashboardPage = lazy(() => import('./pages/DashboardPage'))
const GalleryPage = lazy(() => import('./pages/GalleryPage'))
const Map2DPage = lazy(() => import('./pages/Map2DPage'))
const Map3DPage = lazy(() => import('./pages/Map3DPage'))
const TravelDetailPage = lazy(() => import('./pages/TravelDetailPage'))
const AccommodationsPage = lazy(() => import('./pages/AccommodationsPage'))
const AttractionsPage = lazy(() => import('./pages/AttractionsPage'))
const SouvenirsPage = lazy(() => import('./pages/SouvenirsPage'))
const TransportPage = lazy(() => import('./pages/TransportPage'))
const ExpensesPage = lazy(() => import('./pages/ExpensesPage'))
const StatisticsPage = lazy(() => import('./pages/StatisticsPage'))
const AirportStatisticsPage = lazy(() => import('./pages/AirportStatisticsPage'))
const CountriesPage = lazy(() => import('./pages/CountriesPage'))

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 5 * 60 * 1000,
      retry: 1,
    },
  },
})

function LoadingSpinner() {
  return (
    <div className="min-h-screen flex items-center justify-center bg-gray-50 dark:bg-gray-950">
      <div className="w-10 h-10 border-4 border-primary-500 border-t-transparent rounded-full animate-spin" />
    </div>
  )
}

function AuthGate({ children }: { children: React.ReactNode }) {
  const { data: authStatus, isLoading } = useQuery({
    queryKey: queryKeys.auth.status(),
    queryFn: authApi.status,
    staleTime: Infinity,
  })

  if (isLoading) return <LoadingSpinner />

  if (authStatus?.setup_required) {
    return <Navigate to="/login?setup=1" replace />
  }

  return <>{children}</>
}

function PrivateRoute() {
  const token = useAuthStore((s) => s.token)
  const location = useLocation()

  if (!token) {
    return <Navigate to="/login" state={{ from: location }} replace />
  }

  return (
    <AuthGate>
      <AppLayout>
        <Outlet />
      </AppLayout>
    </AuthGate>
  )
}

export default function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <BrowserRouter basename={BASE_PATH === '/' ? undefined : BASE_PATH.replace(/\/$/, '')}>
        <Suspense fallback={<LoadingSpinner />}>
          <Routes>
            <Route path="/login" element={<LoginPage />} />
            <Route element={<PrivateRoute />}>
              <Route index element={<DashboardPage />} />
              <Route path="gallery" element={<GalleryPage />} />
              <Route path="map" element={<Map2DPage />} />
              <Route path="map3d" element={<Map3DPage />} />
              <Route path="travel/:travelId" element={<TravelDetailPage />} />
              <Route path="transport" element={<TransportPage />} />
              <Route path="expenses" element={<ExpensesPage />} />
              <Route path="souvenirs" element={<SouvenirsPage />} />
              <Route path="accommodations" element={<AccommodationsPage />} />
              <Route path="attractions" element={<AttractionsPage />} />
              <Route path="statistics" element={<StatisticsPage />} />
              <Route path="statistics/airports" element={<AirportStatisticsPage />} />
              <Route path="countries" element={<CountriesPage />} />
            </Route>
          </Routes>
        </Suspense>
      </BrowserRouter>
      <ReactQueryDevtools initialIsOpen={false} />
    </QueryClientProvider>
  )
}
