import { useEffect, useState } from 'react';
import { getContext } from '@microsoft/power-apps/app';
import './App.css';
import { ToastProvider } from './lib/toast';
import Icon from './components/Icon';
import type { NavParams, ViewName } from './types';
import Dashboard from './screens/Dashboard';
import Registry from './screens/Registry';
import NewRequest from './screens/NewRequest';
import CaseDetails from './screens/CaseDetails/CaseDetails';

function AppShell() {
  const [view, setView] = useState<ViewName>('registry');
  const [params, setParams] = useState<NavParams>({});
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [userName, setUserName] = useState('Clinical Governance');
  const [registryKey, setRegistryKey] = useState(0);
  const [dashboardKey, setDashboardKey] = useState(0);
  const [detailsKey, setDetailsKey] = useState(0);

  useEffect(() => {
    getContext()
      .then((ctx) => {
        if (ctx?.user?.fullName) setUserName(ctx.user.fullName);
      })
      .catch(() => {});
  }, []);

  function go(target: ViewName, p: NavParams = {}) {
    setSidebarOpen(false);
    setParams(p);
    if (target === 'registry') setRegistryKey((k) => k + 1);
    if (target === 'dashboard') setDashboardKey((k) => k + 1);
    if (target === 'details') setDetailsKey((k) => k + 1);
    setView(target);
  }

  const initials = (userName.split(' ').map((w) => w[0]).slice(0, 2).join('') || '··').toUpperCase();

  return (
    <>
      <div className="topbar">
        <div className="tb-left">
          <button className="tb-menu-btn" onClick={() => setSidebarOpen((o) => !o)} aria-label="Menu">
            <Icon name="menu" />
          </button>
          <div className="tb-logo">
            <svg className="icon" viewBox="0 0 24 24">
              <polyline points="22 12 18 12 15 21 9 3 6 12 2 12" />
            </svg>
          </div>
          <span className="tb-brand" title="Morbidity and Mortality">M&amp;M</span>
          <span className="tb-brand-full">Morbidity and Mortality</span>
          <span className="tb-divider" />
          <span className="tb-org">Andalusia Healthcare Group</span>
        </div>
        <div className="tb-right">
          <div className="tb-bell">
            <svg className="icon" viewBox="0 0 24 24">
              <path d="M18 8A6 6 0 006 8c0 7-3 9-3 9h18s-3-2-3-9" />
              <path d="M13.73 21a2 2 0 01-3.46 0" />
            </svg>
            <span className="dot">1</span>
          </div>
          <div className="tb-user">
            <div className="tb-user-info" style={{ textAlign: 'right' }}>
              <div className="tb-user-name">{userName}</div>
              <div className="tb-user-role">Can submit cases</div>
            </div>
            <div className="tb-avatar">{initials}</div>
          </div>
        </div>
      </div>

      <div className={'sidebar-backdrop' + (sidebarOpen ? ' open' : '')} onClick={() => setSidebarOpen(false)} />
      <div className={'sidebar' + (sidebarOpen ? ' open' : '')}>
        <div className="sb-section">Navigation</div>
        <div className="sb-nav">
          <button className={'sb-item' + (view === 'dashboard' ? ' active' : '')} onClick={() => go('dashboard')}>
            <svg className="icon" viewBox="0 0 24 24">
              <line x1="12" y1="20" x2="12" y2="10" />
              <line x1="18" y1="20" x2="18" y2="4" />
              <line x1="6" y1="20" x2="6" y2="16" />
            </svg>
            Insights Dashboard
          </button>
          <button className={'sb-item' + (view === 'registry' ? ' active' : '')} onClick={() => go('registry')}>
            <svg className="icon" viewBox="0 0 24 24">
              <path d="M14 2H6a2 2 0 00-2 2v16a2 2 0 002 2h12a2 2 0 002-2V8z" />
              <polyline points="14 2 14 8 20 8" />
            </svg>
            Case Registry
          </button>
          <button className={'sb-item' + (view === 'newrequest' ? ' active' : '')} onClick={() => go('newrequest')}>
            <svg className="icon" viewBox="0 0 24 24">
              <line x1="12" y1="5" x2="12" y2="19" />
              <line x1="5" y1="12" x2="19" y2="12" />
            </svg>
            New Request
          </button>
        </div>
      </div>

      <div className="app-main">
        <div className={'app-screen' + (view === 'dashboard' ? ' active' : '')}>
          {view === 'dashboard' ? <Dashboard key={dashboardKey} /> : null}
        </div>
        <div className={'app-screen' + (view === 'registry' ? ' active' : '')}>
          {view === 'registry' ? <Registry key={registryKey} onOpenCase={(id) => go('details', { id })} onNew={() => go('newrequest')} /> : null}
        </div>
        <div className={'app-screen' + (view === 'newrequest' ? ' active' : '')}>
          {view === 'newrequest' ? <NewRequest caseId={params.caseId} onDone={() => go('registry')} /> : null}
        </div>
        <div className={'app-screen' + (view === 'details' ? ' active' : '')}>
          {view === 'details' && params.id ? (
            <CaseDetails key={detailsKey} caseId={params.id} onBack={() => go('registry')} />
          ) : null}
        </div>
      </div>
    </>
  );
}

export default function App() {
  return (
    <ToastProvider>
      <AppShell />
    </ToastProvider>
  );
}
