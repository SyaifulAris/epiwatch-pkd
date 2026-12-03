import { lazy, Suspense, type ReactNode } from 'react';
import { HashRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AppProvider, useApp } from './state/app';
import { Layout } from './components/Layout';
import { Loading, Notice } from './components/ui';
import type { Permission } from './lib/permissions';
import Login from './pages/Login';
import Dashboard from './pages/Dashboard';
import { AllCasesPage, NoActionPage, OverduePage, PendingRegistrationPage, TodayPage } from './pages/CasesPages';
import Analytics from './pages/Analytics';
import Ews from './pages/Ews';
import Outbreaks from './pages/Outbreaks';
import Facilities from './pages/Facilities';
import { DailyReportPage, WeeklyReportPage } from './pages/Reports';
import SyncPage from './pages/SyncPage';
import Users from './pages/Users';
import Rules from './pages/Rules';

const GisMap = lazy(() => import('./pages/GisMap'));

function Guard({ perm, children }: { perm?: Permission; children: ReactNode }) {
  const { can, t } = useApp();
  if (perm && !can(perm)) return <Notice tone="amber">{t('c.no_permission')}</Notice>;
  return <>{children}</>;
}

function Gate() {
  const { ready, user } = useApp();
  if (!ready) return <Loading text="EpiWatch PKD…" />;
  if (!user) return <Login />;
  return (
    <Routes>
      <Route element={<Layout />}>
        <Route index element={<Dashboard />} />
        <Route path="today" element={<Guard perm="view_cases"><TodayPage /></Guard>} />
        <Route path="cases" element={<Guard perm="view_cases"><AllCasesPage /></Guard>} />
        <Route path="cases/pending-registration" element={<Guard perm="view_cases"><PendingRegistrationPage /></Guard>} />
        <Route path="cases/no-action" element={<Guard perm="view_cases"><NoActionPage /></Guard>} />
        <Route path="cases/overdue" element={<Guard perm="view_cases"><OverduePage /></Guard>} />
        <Route path="analytics" element={<Guard perm="view_analytics"><Analytics /></Guard>} />
        <Route path="gis" element={<Guard perm="view_analytics"><Suspense fallback={<Loading />}><GisMap /></Suspense></Guard>} />
        <Route path="ews" element={<Guard perm="view_ews"><Ews /></Guard>} />
        <Route path="outbreaks" element={<Guard perm="view_ews"><Outbreaks /></Guard>} />
        <Route path="facilities" element={<Guard perm="view_analytics"><Facilities /></Guard>} />
        <Route path="reports/daily" element={<Guard perm="view_reports"><DailyReportPage /></Guard>} />
        <Route path="reports/weekly" element={<Guard perm="view_reports"><WeeklyReportPage /></Guard>} />
        <Route path="sync" element={<SyncPage />} />
        <Route path="users" element={<Guard perm="manage_users"><Users /></Guard>} />
        <Route path="rules" element={<Rules />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Route>
    </Routes>
  );
}

export default function App() {
  return (
    <AppProvider>
      <HashRouter>
        <Gate />
      </HashRouter>
    </AppProvider>
  );
}
