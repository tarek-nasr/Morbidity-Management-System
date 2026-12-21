import { useEffect, useState } from 'react';
import { getContext } from '@microsoft/power-apps/app';
import './App.css';
import { ToastProvider } from './lib/toast';
import Icon from './components/Icon';
import { getJobTitleByObjectId } from './lib/users';
import type { NavParams, ViewName } from './types';
import Dashboard from './screens/Dashboard';
import Registry from './screens/Registry';
import NewRequest from './screens/NewRequest';
import CaseDetails from './screens/CaseDetails/CaseDetails';
import { APP_VERSION } from './appVersion';

function AppShell() {
  const [view, setView] = useState<ViewName>('registry');
  const [params, setParams] = useState<NavParams>({});
  // The M&M sidebar is always shown on wide screens; this only opens it as an overlay on phones.
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [userName, setUserName] = useState('Clinical Governance');
  const [jobTitle, setJobTitle] = useState('');
  const [registryKey, setRegistryKey] = useState(0);
  const [dashboardKey, setDashboardKey] = useState(0);
  const [detailsKey, setDetailsKey] = useState(0);

  useEffect(() => {
    getContext()
      .then((ctx) => {
        // Deep link from the new-case email: ...?caseId=<guid> opens that case. Hosts may change the key's case.
        const qp = ctx?.app?.queryParams || {};
        const linkedCase = Object.entries(qp).find(([k]) => k.toLowerCase() === 'caseid')?.[1];
        if (linkedCase) go('details', { id: linkedCase });
        if (ctx?.user?.fullName) setUserName(ctx.user.fullName);
        if (ctx?.user?.objectId) return getJobTitleByObjectId(ctx.user.objectId).then((t) => setJobTitle(t || ''));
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
          {/* Phones only (hidden on wide screens, where the M&M sidebar is always visible). */}
          <button
            type="button"
            className="tb-icon-btn tb-menu-btn"
            onClick={() => setSidebarOpen((o) => !o)}
            aria-label={sidebarOpen ? 'Close M&M navigation' : 'Open M&M navigation'}
            aria-expanded={sidebarOpen}
          >
            <Icon name={sidebarOpen ? 'close' : 'menu'} />
          </button>
          <div className="tb-logo">
            <Icon name="pulse" />
          </div>
          <span className="tb-brand" title="Morbidity and Mortality">M&amp;M</span>
          <span className="tb-brand-full">Morbidity and Mortality</span>
        </div>
        <div className="tb-right">
          <div className="tb-user">
            <div className="tb-user-info" style={{ textAlign: 'right' }}>
              <div className="tb-user-name">{userName}</div>
              {jobTitle && <div className="tb-user-role">{jobTitle}</div>}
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
            <Icon name="chart" />
            Insights Dashboard
          </button>
          <button className={'sb-item' + (view === 'registry' ? ' active' : '')} onClick={() => go('registry')}>
            <Icon name="fileMedical" />
            Case Registry
          </button>
          <button className={'sb-item' + (view === 'newrequest' ? ' active' : '')} onClick={() => go('newrequest')}>
            <Icon name="plus" />
            New Request
          </button>
        </div>
        {APP_VERSION && <div className="sidebar-version">Version {APP_VERSION}</div>}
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
