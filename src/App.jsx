import React from 'react';
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { ThemeProvider } from './context/ThemeContext';
import { AppProvider } from './context/AppContext';
import { AuthProvider, useAuth } from './context/AuthContext';
import Layout from './components/Layout/Layout';
import Dashboard from './pages/Dashboard/Dashboard';
import Clients from './pages/Clients/Clients';
import Appointments from './pages/Appointments/Appointments';
import PatientHistory from './pages/PatientHistory/PatientHistory';
import Schedule from './pages/Schedule/Schedule';
import Sales from './pages/Sales/Sales';
import Reports from './pages/Reports/Reports';
import Settings from './pages/Settings/Settings';
import Login from './pages/Login/Login';

import './pages/Clients/Clients.css';
import './pages/Appointments/Appointments.css';
import './pages/Schedule/Schedule.css';
import './pages/Sales/Sales.css';

// Matches the Vite base path (e.g. "/pphysio" on GitHub Pages, "" on Netlify)
const routerBasename = import.meta.env.BASE_URL.replace(/\/$/, '');

// Protected App Container
const MainApp = () => {
  const { user, authLoading, passwordRecovery } = useAuth();

  if (authLoading) {
    return (
      <div style={{ minHeight: '100vh', display: 'grid', placeItems: 'center', color: 'var(--teal, #1A6B72)' }}>
        Loading session...
      </div>
    );
  }

  if (!user || passwordRecovery) {
    return <Login />;
  }

  return (
    <BrowserRouter basename={routerBasename}>
      <Routes>
        <Route path="/" element={<Layout />}>
          <Route index element={<Dashboard />} />
          <Route path="clients" element={<Clients />} />
          <Route path="history" element={<PatientHistory />} />
          <Route path="appointments" element={<Appointments />} />
          <Route path="schedule" element={<Schedule />} />
          <Route path="sales" element={<Sales />} />
          <Route path="reports" element={<Reports />} />
          <Route path="settings" element={<Settings />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Route>
      </Routes>
    </BrowserRouter>
  );
};

const App = () => (
  <ThemeProvider>
    <AuthProvider>
      <AppProvider>
        <MainApp />
      </AppProvider>
    </AuthProvider>
  </ThemeProvider>
);

export default App;
