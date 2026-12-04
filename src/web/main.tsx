import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter, Route, Routes } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import './index.css';
import './theme.ts';
import { Layout } from './components/Layout.tsx';
import { EmptyState } from './components/common.tsx';
import { Overview } from './pages/Overview.tsx';
import { Jobs } from './pages/Jobs.tsx';
import { Approvals } from './pages/Approvals.tsx';
import { Applied } from './pages/Applied.tsx';
import { Manual } from './pages/Manual.tsx';
import { JobDetailPage } from './pages/JobDetail.tsx';
import { Insights } from './pages/Insights.tsx';
import { ProfilePage } from './pages/Profile.tsx';
import { SettingsPage } from './pages/Settings.tsx';

const queryClient = new QueryClient({
  defaultOptions: { queries: { retry: 1, retryDelay: 1000, staleTime: 5000 } },
});

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <BrowserRouter>
        <Routes>
          <Route element={<Layout />}>
            <Route index element={<Overview />} />
            <Route path="jobs" element={<Jobs />} />
            <Route path="jobs/:id" element={<JobDetailPage />} />
            <Route path="approvals" element={<Approvals />} />
            <Route path="applied" element={<Applied />} />
            <Route path="manual" element={<Manual />} />
            <Route path="insights" element={<Insights />} />
            <Route path="profile" element={<ProfilePage />} />
            <Route path="settings" element={<SettingsPage />} />
            <Route path="*" element={<EmptyState title="Page not found" hint="Use the sidebar to get back." />} />
          </Route>
        </Routes>
      </BrowserRouter>
    </QueryClientProvider>
  </StrictMode>,
);
