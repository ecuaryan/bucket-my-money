import { lazy, Suspense, type ReactNode } from 'react'
import { Navigate, Route, Routes } from 'react-router-dom'
import PageFallback from '@/components/PageFallback'
import RequireAuth from '@/components/RequireAuth'
import AppShell from '@/components/layout/AppShell'
import LoginPage from '@/features/auth/LoginPage'

const FamilyLoginPage = lazy(() => import('@/features/auth/FamilyLoginPage'))
const JoinPage = lazy(() => import('@/features/auth/JoinPage'))
const ForgotPasswordPage = lazy(() => import('@/features/auth/ForgotPasswordPage'))
const ResetPasswordPage = lazy(() => import('@/features/auth/ResetPasswordPage'))
const BucketsPage = lazy(() => import('@/features/buckets/BucketsPage'))
const KidsPage = lazy(() => import('@/features/kids/KidsPage'))
const GivePage = lazy(() => import('@/features/give/GivePage'))
const HistoryPage = lazy(() => import('@/features/history/HistoryPage'))
const SettingsPage = lazy(() => import('@/features/settings/SettingsPage'))
const AdminPage = lazy(() => import('@/features/admin/AdminPage'))
const DemoPage = lazy(() => import('@/features/demo/DemoPage'))

function Lazy({ children }: { children: ReactNode }) {
  return <Suspense fallback={<PageFallback />}>{children}</Suspense>
}

export default function App() {
  return (
    <Routes>
      <Route path="/login" element={<LoginPage />} />
      <Route path="/signup" element={<Navigate to="/login?signup=1" replace />} />
      <Route
        path="/login/family"
        element={
          <Lazy>
            <FamilyLoginPage />
          </Lazy>
        }
      />
      <Route
        path="/login/forgot"
        element={
          <Lazy>
            <ForgotPasswordPage />
          </Lazy>
        }
      />
      <Route
        path="/login/reset"
        element={
          <Lazy>
            <ResetPasswordPage />
          </Lazy>
        }
      />
      <Route
        path="/demo"
        element={
          <Lazy>
            <DemoPage />
          </Lazy>
        }
      />
      <Route
        path="/join"
        element={
          <Lazy>
            <JoinPage />
          </Lazy>
        }
      />
      <Route
        element={
          <RequireAuth>
            <AppShell />
          </RequireAuth>
        }
      >
        <Route
          path="/"
          element={
            <Lazy>
              <BucketsPage />
            </Lazy>
          }
        />
        <Route
          path="/kids"
          element={
            <Lazy>
              <KidsPage />
            </Lazy>
          }
        />
        <Route
          path="/give"
          element={
            <Lazy>
              <GivePage />
            </Lazy>
          }
        />
        <Route
          path="/history"
          element={
            <Lazy>
              <HistoryPage />
            </Lazy>
          }
        />
        <Route
          path="/settings"
          element={
            <Lazy>
              <SettingsPage />
            </Lazy>
          }
        />
        <Route
          path="/admin"
          element={
            <Lazy>
              <AdminPage />
            </Lazy>
          }
        />
      </Route>
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  )
}
