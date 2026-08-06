import { BrowserRouter, Routes, Route, Navigate, Outlet, useLocation } from 'react-router-dom'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { useAuthStore } from './stores/authStore'
import { authApi } from './api/auth'
import AppLayout from './components/layout/AppLayout'
import ErrorBoundary from './components/ui/ErrorBoundary'
import CookieConsent from './components/ui/CookieConsent'
import { BASE_PATH } from './config/env'
import { useEffect, lazy, Suspense } from 'react'

const LoginPage = lazy(() => import('./pages/LoginPage'))
const RegisterPage = lazy(() => import('./pages/RegisterPage'))
const ActivatePage = lazy(() => import('./pages/ActivatePage'))
const AdminPage = lazy(() => import('./pages/AdminPage'))
const DashboardPage = lazy(() => import('./pages/DashboardPage'))
const GalleryPage = lazy(() => import('./pages/GalleryPage'))
const Map2DPage = lazy(() => import('./pages/Map2DPage'))
const TravelDetailPage = lazy(() => import('./pages/TravelDetailPage'))
const AccommodationsPage = lazy(() => import('./pages/AccommodationsPage'))
const AttractionsPage = lazy(() => import('./pages/AttractionsPage'))
const TransportPage = lazy(() => import('./pages/TransportPage'))
const ExpensesPage = lazy(() => import('./pages/ExpensesPage'))
const StatisticsPage = lazy(() => import('./pages/StatisticsPage'))
const TransportStatisticsPage = lazy(() => import('./pages/TransportStatisticsPage'))
const CountriesPage = lazy(() => import('./pages/CountriesPage'))
const TravelEditorPage = lazy(() => import('./pages/TravelEditorPage'))
const EditorIndexPage = lazy(() => import('./pages/EditorIndexPage'))
const BulkEditorPage = lazy(() => import('./pages/BulkEditorPage'))
const AiEditorPage = lazy(() => import('./pages/AiEditorPage'))
const PlannerPage = lazy(() => import('./pages/PlannerPage'))
const PlanViewPage = lazy(() => import('./pages/PlanViewPage'))
const NotFoundPage = lazy(() => import('./pages/NotFoundPage'))
const PublicTravelPage = lazy(() => import('./pages/PublicTravelPage'))
const PrivacyPolicyPage = lazy(() => import('./pages/PrivacyPolicyPage'))
const LandingPage = lazy(() => import('./pages/LandingPage'))
const DevTools = lazy(() =>
  import('@tanstack/react-query-devtools').then(m => ({ default: m.ReactQueryDevtools }))
)

const queryClient = new QueryClient({
  defaultOptions: { queries: { staleTime: 5 * 60 * 1000, retry: 1 } },
})

function LoadingSpinner() {
  return (
    <div style={{ minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center', background: 'var(--bg-primary, #0f172a)' }}>
      <div style={{ width: 40, height: 40, border: '4px solid rgba(99,102,241,0.3)', borderTopColor: '#6366f1', borderRadius: '50%', animation: 'spin 0.8s linear infinite' }} />
    </div>
  )
}

function PrivateRoute() {
  const { token, initialized } = useAuthStore()
  const location = useLocation()

  if (!initialized) return <LoadingSpinner />
  if (!token) return <Navigate to="/login" state={{ from: location }} replace />

  return (
    <AppLayout>
      <Outlet />
    </AppLayout>
  )
}

function DemoInit() {
  const { token, initialized, setDemo, markInitialized } = useAuthStore()

  useEffect(() => {
    if (!token && !initialized) {
      authApi.demo()
        .then((data: any) => {
          try {
            const payload = JSON.parse(atob(data.access_token.split('.')[1]))
            setDemo(data.access_token, Number(payload.sub) || 0)
          } catch {
            setDemo(data.access_token, 0)
          }
        })
        .catch(() => markInitialized())
    }
  }, [token, initialized, setDemo, markInitialized])

  return null
}

export default function App() {
  return (
    <ErrorBoundary>
      <QueryClientProvider client={queryClient}>
        <BrowserRouter basename={BASE_PATH === '/' ? undefined : BASE_PATH.replace(/\/$/, '')}>
          <DemoInit />
          <CookieConsent />
          <Suspense fallback={<LoadingSpinner />}>
            <Routes>
              <Route index element={<LandingPage />} />
              <Route path="/login" element={<LoginPage />} />
              <Route path="/register" element={<RegisterPage />} />
              <Route path="/activate" element={<ActivatePage />} />
              <Route path="/privacy" element={<PrivacyPolicyPage />} />
              <Route path="/shared/:token" element={<PublicTravelPage />} />
              <Route element={<PrivateRoute />}>
                <Route path="dashboard" element={<DashboardPage />} />
                <Route path="admin" element={<AdminPage />} />
                <Route path="gallery" element={<GalleryPage />} />
                <Route path="map" element={<Map2DPage />} />
                <Route path="editor" element={<EditorIndexPage />} />
                <Route path="editor/bulk" element={<BulkEditorPage />} />
                <Route path="editor/ai" element={<AiEditorPage />} />
                <Route path="planner" element={<PlannerPage />} />
                <Route path="planner/:planId" element={<PlanViewPage />} />
                <Route path="travel/new" element={<TravelEditorPage />} />
                <Route path="travel/:travelId/edit" element={<TravelEditorPage />} />
                <Route path="travel/:travelId" element={<TravelDetailPage />} />
                <Route path="travel/:travelId/:tab" element={<TravelDetailPage />} />
                <Route path="transport" element={<TransportPage />} />
                <Route path="expenses" element={<ExpensesPage />} />
                <Route path="accommodations" element={<AccommodationsPage />} />
                <Route path="attractions" element={<AttractionsPage />} />
                <Route path="statistics" element={<StatisticsPage />} />
                <Route path="statistics/airports" element={<Navigate to="/statistics/transport" replace />} />
                <Route path="statistics/transport" element={<TransportStatisticsPage />} />
                <Route path="countries" element={<CountriesPage />} />
                <Route path="*" element={<NotFoundPage />} />
              </Route>
            </Routes>
          </Suspense>
        </BrowserRouter>
        {import.meta.env.DEV && <Suspense fallback={null}><DevTools initialIsOpen={false} /></Suspense>}
      </QueryClientProvider>
    </ErrorBoundary>
  )
}
