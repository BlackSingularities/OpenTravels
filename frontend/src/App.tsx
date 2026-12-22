import { BrowserRouter, Routes, Route, Navigate, Outlet, useLocation, useParams } from 'react-router-dom'
import { planTripHref } from './features/assistant/askAssistant'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { useAuthStore } from './stores/authStore'
import AppLayout from './components/layout/AppLayout'
import ErrorBoundary from './components/ui/ErrorBoundary'
import { BASE_PATH } from './config/env'
import { useEffect, useLayoutEffect, lazy, Suspense } from 'react'
import ModuleGate from './components/ModuleGate'
import { useInstance } from './hooks/useInstance'
import { adoptInstanceLang, t } from './i18n'
import { adoptInstanceCurrency } from './config/currency'
import BrandLogo from './components/brand/BrandLogo'
import { TOUR } from './features/tour/boot'

const LoginPage = lazy(() => import('./pages/LoginPage'))
const RegisterPage = lazy(() => import('./pages/RegisterPage'))
const ActivatePage = lazy(() => import('./pages/ActivatePage'))
const ResetPasswordPage = lazy(() => import('./pages/ResetPasswordPage'))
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
const CountriesPage = lazy(() => import('./pages/CountriesPage'))
const TravelEditorPage = lazy(() => import('./pages/TravelEditorPage'))
const EditorIndexPage = lazy(() => import('./pages/EditorIndexPage'))
const BulkEditorPage = lazy(() => import('./pages/BulkEditorPage'))
const AssistantPage = lazy(() => import('./pages/AssistantPage'))
const PhotoEditorPage = lazy(() => import('./pages/PhotoEditorPage'))
const RecordingPage = lazy(() => import('./pages/RecordingPage'))
const PlanViewPage = lazy(() => import('./pages/PlanViewPage'))
const JourneyPage = lazy(() => import('./pages/JourneyPage'))
const TourDirector = lazy(() => import('./features/tour/TourDirector'))
const NotFoundPage = lazy(() => import('./pages/NotFoundPage'))
const SetupPage = lazy(() => import('./pages/SetupPage'))
const RemindersPage = lazy(() => import('./pages/RemindersPage'))
const DocumentsPage = lazy(() => import('./pages/DocumentsPage'))
const PairPage = lazy(() => import('./pages/PairPage'))
const AccountPage = lazy(() => import('./pages/AccountPage'))
const DevTools = lazy(() =>
  import('@tanstack/react-query-devtools').then(m => ({ default: m.ReactQueryDevtools }))
)

const queryClient = new QueryClient({
  defaultOptions: { queries: { staleTime: 5 * 60 * 1000, retry: 1 } },
})

/** Old addresses keep working: the query string (?travel=…) goes along. */
function KeepQuery({ to }: { to: string }) {
  const { search } = useLocation()
  return <Navigate to={`${to}${search}`} replace />
}

function RecordingRedirect() {
  const { recordingId } = useParams()
  return <Navigate to={`/assistant/recordings/${recordingId}`} replace />
}

function LoadingSpinner() {
  return (
    <div style={{ minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center', background: 'var(--paper, #eceff2)' }}>
      <div className="brand-loading-mark" aria-label={t('Ładowanie aplikacji OpenTravels')}>
        <BrandLogo compact />
      </div>
    </div>
  )
}

function PrivateRoute() {
  const token = useAuthStore(s => s.token)
  const location = useLocation()

  if (!token) return <Navigate to="/login" state={{ from: location }} replace />

  return (
    <AppLayout>
      <Outlet />
    </AppLayout>
  )
}

/** No start page: a signed-in user lands on the dashboard, anyone else on the sign-in page. */
function HomeRedirect() {
  const token = useAuthStore(s => s.token)
  return <Navigate to={token ? '/dashboard' : '/login'} replace />
}

/** Nothing is drawn until the server says whether it has been set up. */
function InstanceGate() {
  const { data, isError, refetch } = useInstance()
  const { token, isAdmin } = useAuthStore()
  const { pathname } = useLocation()
  useEffect(() => {
    if (data && !data.setupRequired) { adoptInstanceLang(data.language); adoptInstanceCurrency(data.currency) }
  }, [data])

  if (!data) return isError
    ? <div className="app-offline"><p>{t('Serwer nie odpowiada.')}</p><button type="button" className="btn-primary" onClick={() => refetch()}>{t('Spróbuj ponownie')}</button></div>
    : <LoadingSpinner />
  const inSetup = data.setupRequired || (!data.setupDone && !!token && isAdmin)
  if (inSetup !== (pathname === '/setup')) return <Navigate to={inSetup ? '/setup' : '/'} replace />
  return <Outlet />
}

function ScrollToTop() {
  const { pathname } = useLocation()

  useLayoutEffect(() => {
    window.scrollTo({ top: 0, left: 0, behavior: 'auto' })
    document.documentElement.scrollTop = 0
    document.body.scrollTop = 0
  }, [pathname])

  useEffect(() => {
    const previous = window.history.scrollRestoration
    window.history.scrollRestoration = 'manual'
    return () => { window.history.scrollRestoration = previous }
  }, [])

  return null
}

export default function App() {
  return (
    <ErrorBoundary>
      <QueryClientProvider client={queryClient}>
        <BrowserRouter basename={BASE_PATH === '/' ? undefined : BASE_PATH.replace(/\/$/, '')}>
          <ScrollToTop />
          {TOUR && <Suspense fallback={null}><TourDirector /></Suspense>}
          <Suspense fallback={<LoadingSpinner />}>
            <Routes>
              <Route element={<InstanceGate />}>
                <Route path="/setup" element={<SetupPage />} />
                <Route index element={<HomeRedirect />} />
                <Route path="/login" element={<LoginPage />} />
                <Route path="/register" element={<RegisterPage />} />
                <Route path="/pair" element={<PairPage />} />
                <Route path="/activate" element={<ActivatePage />} />
                <Route path="/reset-password" element={<ResetPasswordPage key="reset" />} />
                <Route path="/forgot-password" element={<ResetPasswordPage key="forgot" />} />
                <Route element={<PrivateRoute />}>
                  <Route path="dashboard" element={<DashboardPage />} />
                  <Route path="admin" element={<AdminPage />} />
                  <Route path="gallery" element={<GalleryPage />} />
                  <Route path="map" element={<Map2DPage />} />
                  <Route path="journey" element={<JourneyPage />} />
                  <Route path="journey/:travelId" element={<JourneyPage />} />
                  <Route path="editor" element={<EditorIndexPage />} />
                  <Route path="editor/bulk" element={<BulkEditorPage />} />
                  <Route path="editor/photos" element={<PhotoEditorPage />} />
                  <Route element={<ModuleGate module="ai" />}>
                    <Route path="editor/ai" element={<KeepQuery to="/assistant" />} />
                    <Route path="changes" element={<Navigate to="/assistant?panel=inbox" replace />} />
                    <Route path="planner" element={<Navigate to={planTripHref()} replace />} />
                    <Route path="planner/:planId" element={<PlanViewPage />} />
                    <Route path="assistant" element={<AssistantPage />} />
                    <Route path="assistant/:threadId" element={<AssistantPage />} />
                  </Route>
                  <Route element={<ModuleGate module="recorder" />}>
                    <Route path="assistant/recordings/:recordingId" element={<RecordingPage />} />
                    <Route path="recorder" element={<Navigate to="/assistant?panel=threads" replace />} />
                    <Route path="recorder/:recordingId" element={<RecordingRedirect />} />
                  </Route>
                  <Route element={<ModuleGate module="reminders" />}><Route path="reminders" element={<RemindersPage />} /></Route>
                  <Route element={<ModuleGate module="documents" />}><Route path="documents" element={<DocumentsPage />} /></Route>
                  <Route path="account" element={<AccountPage />} />
                  <Route path="travel/new" element={<TravelEditorPage />} />
                  <Route path="travel/:travelId/edit" element={<TravelEditorPage />} />
                  <Route path="travel/:travelId" element={<TravelDetailPage />} />
                  <Route path="travel/:travelId/:tab" element={<TravelDetailPage />} />
                  <Route path="transport" element={<TransportPage />} />
                  <Route path="expenses" element={<ExpensesPage />} />
                  <Route path="accommodations" element={<AccommodationsPage />} />
                  <Route path="attractions" element={<AttractionsPage />} />
                  <Route path="statistics" element={<StatisticsPage />} />
                  {/* transport and airports are a chapter of the one statistics page now */}
                  <Route path="statistics/airports" element={<Navigate to="/statistics#sx-droga" replace />} />
                  <Route path="statistics/transport" element={<Navigate to="/statistics#sx-droga" replace />} />
                  <Route path="countries" element={<CountriesPage />} />
                  <Route path="*" element={<NotFoundPage />} />
                </Route>
              </Route>
            </Routes>
          </Suspense>
        </BrowserRouter>
        {import.meta.env.DEV && <Suspense fallback={null}><DevTools initialIsOpen={false} /></Suspense>}
      </QueryClientProvider>
    </ErrorBoundary>
  )
}
