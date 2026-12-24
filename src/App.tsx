import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import {
  AlertTriangle,
  BarChart3,
  Bell,
  Building2,
  CalendarRange,
  ClipboardCheck,
  Clock,
  LayoutDashboard,
  LogOut,
  Menu,
  Search,
  ShieldCheck,
  Users,
  X,
} from 'lucide-react';
import { apiFetch, getAuthToken, setAuthToken } from './lib/api';
import type { NotificationsResponse, UserAccount } from './types/apwts';
import LoginPage from './pages/LoginPage';
import DashboardPage from './pages/DashboardPage';
import AuditPlanningPage from './pages/AuditPlanningPage';
import WorkTrackerIndexPage from './pages/WorkTrackerIndexPage';
import EngagementDetailPage from './pages/EngagementDetailPage';
import CompaniesPage from './pages/CompaniesPage';
import StaffManagementPage from './pages/StaffManagementPage';
import ReportsPage from './pages/ReportsPage';

type NavKey =
  | 'dashboard'
  | 'planning'
  | 'tracker'
  | 'companies'
  | 'staff'
  | 'reports';

const NAV_ITEMS: Array<{
  key: NavKey;
  label: string;
  icon: typeof LayoutDashboard;
}> = [
  { key: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { key: 'planning', label: 'Audit Planning', icon: CalendarRange },
  { key: 'tracker', label: 'Work Tracker', icon: ClipboardCheck },
  { key: 'companies', label: 'Company Directory', icon: Building2 },
  { key: 'staff', label: 'Staff Management', icon: Users },
  { key: 'reports', label: 'Reports', icon: BarChart3 },
];

export default function App() {
  const [user, setUser] = useState<UserAccount | null>(null);
  const [authChecking, setAuthChecking] = useState(true);
  const [activeTab, setActiveTab] = useState<NavKey>('dashboard');
  const [selectedEngagementId, setSelectedEngagementId] = useState<number | null>(
    null
  );
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [globalSearch, setGlobalSearch] = useState('');
  const [notifications, setNotifications] = useState<NotificationsResponse | null>(
    null
  );
  const [notifOpen, setNotifOpen] = useState(false);
  const notifRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const token = getAuthToken();
    if (!token) {
      setAuthChecking(false);
      return;
    }
    apiFetch<{ user: UserAccount }>('/api/auth/me')
      .then((res) => {
        setUser(res.user);
        if (res.user.role_code === 'admin') {
          setActiveTab('staff');
        }
      })
      .catch(() => {
        setAuthToken(null);
        setUser(null);
      })
      .finally(() => setAuthChecking(false));
  }, []);

  const refreshNotifications = useCallback(() => {
    if (!user || user.must_change_password || user.role_code === 'admin') {
      setNotifications(null);
      return;
    }
    apiFetch<NotificationsResponse>('/api/notifications')
      .then((res) => setNotifications(res))
      .catch(() => {});
  }, [user]);

  useEffect(() => {
    refreshNotifications();
  }, [refreshNotifications, activeTab, selectedEngagementId]);

  useEffect(() => {
    function handleOutsideClick(e: MouseEvent) {
      if (notifRef.current && !notifRef.current.contains(e.target as Node)) {
        setNotifOpen(false);
      }
    }
    if (notifOpen) {
      document.addEventListener('mousedown', handleOutsideClick);
    }
    return () => document.removeEventListener('mousedown', handleOutsideClick);
  }, [notifOpen]);

  async function handleLogout() {
    await apiFetch('/api/auth/logout', { method: 'POST' }).catch(() => {});
    setAuthToken(null);
    setUser(null);
    setNotifications(null);
    setNotifOpen(false);
    setSelectedEngagementId(null);
    setActiveTab('dashboard');
  }

  function openEngagement(id: number) {
    if (user?.role_code === 'admin') return;
    setSelectedEngagementId(id);
    setActiveTab('tracker');
    setMobileMenuOpen(false);
    setNotifOpen(false);
  }

  function navigateTo(tab: string) {
    if (user?.role_code === 'admin' && tab !== 'staff') {
      setActiveTab('staff');
      setMobileMenuOpen(false);
      return;
    }
    if (user?.role_code === 'assistant' && tab === 'staff') {
      setActiveTab('dashboard');
      setMobileMenuOpen(false);
      return;
    }
    setSelectedEngagementId(null);
    setActiveTab(tab as NavKey);
    setMobileMenuOpen(false);
  }

  function handleGlobalSearchSubmit(e: FormEvent) {
    e.preventDefault();
    if (user?.role_code === 'admin' || !globalSearch.trim()) return;
    setSelectedEngagementId(null);
    setActiveTab('planning');
  }

  if (authChecking) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center text-xs font-medium text-slate-500">
        Verifying APWTS session...
      </div>
    );
  }

  if (!user || user.must_change_password) {
    return (
      <LoginPage
        pendingUser={user}
        onLoginSuccess={(u) => {
          setUser(u);
          setSelectedEngagementId(null);
          setActiveTab(u.role_code === 'admin' ? 'staff' : 'dashboard');
        }}
        onLogout={handleLogout}
      />
    );
  }

  const isAdminOnly = user.role_code === 'admin';
  const isAssistant = user.role_code === 'assistant';
  const visibleNavItems = isAdminOnly
    ? NAV_ITEMS.filter((item) => item.key === 'staff')
    : isAssistant
    ? NAV_ITEMS.filter((item) => item.key !== 'staff')
    : NAV_ITEMS;
  const effectiveTab: NavKey = isAdminOnly
    ? 'staff'
    : isAssistant && activeTab === 'staff'
    ? 'dashboard'
    : activeTab;

  const currentNav = visibleNavItems.find((n) => n.key === effectiveTab);
  const pageTitle =
    selectedEngagementId && !isAdminOnly
      ? 'Audit Engagement Detail & 7-Stage Pipeline'
      : currentNav?.label || (isAdminOnly ? 'Staff Management' : 'Dashboard');

  const dueSoonCount = notifications?.due_soon_count || 0;
  const overdueCount = notifications?.overdue_count || 0;
  const alertBadgeCount = dueSoonCount > 0 ? dueSoonCount : overdueCount;

  return (
    <div className="min-h-screen bg-slate-50 flex">
      {/* Mobile Sidebar Backdrop */}
      {mobileMenuOpen && (
        <div
          className="fixed inset-0 z-40 bg-slate-900/50 lg:hidden"
          onClick={() => setMobileMenuOpen(false)}
        />
      )}

      {/* Fixed Left Sidebar */}
      <aside
        className={`fixed inset-y-0 left-0 z-50 w-64 bg-slate-900 text-slate-100 flex flex-col justify-between transition-transform duration-200 lg:translate-x-0 ${
          mobileMenuOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div>
          <div className="h-16 px-5 border-b border-slate-800 flex items-center justify-between">
            <div className="flex items-center gap-2.5">
              <div className="w-8 h-8 rounded bg-blue-600 flex items-center justify-center shrink-0">
                <ShieldCheck className="w-4 h-4 text-white" />
              </div>
              <div className="leading-tight">
                <div className="font-display text-sm font-bold text-white tracking-tight whitespace-nowrap">
                  AA ASSOCIATES
                </div>
                <div className="text-[11px] text-slate-400 whitespace-nowrap">
                  APWTS Work Tracker
                </div>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setMobileMenuOpen(false)}
              className="lg:hidden p-1 text-slate-400 hover:text-white cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          <nav className="p-3 space-y-1">
            {visibleNavItems.map((item) => {
              const Icon = item.icon;
              const active = effectiveTab === item.key;
              return (
                <button
                  key={item.key}
                  type="button"
                  onClick={() => navigateTo(item.key)}
                  className={`w-full flex items-center gap-3 px-3.5 py-2.5 rounded text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                    active
                      ? 'bg-blue-700 text-white font-semibold'
                      : 'text-slate-300 hover:bg-slate-800 hover:text-white'
                  }`}
                >
                  <Icon className="w-4 h-4 shrink-0" />
                  <span>{item.label}</span>
                </button>
              );
            })}
          </nav>
        </div>

        <div className="p-3 border-t border-slate-800 space-y-2">
          <div className="px-3 py-2 rounded bg-slate-800/60">
            <div className="text-xs font-semibold text-white truncate">
              {user.full_name}
            </div>
            <div className="text-[11px] text-slate-400 truncate">
              {user.role_name}
            </div>
          </div>
          <button
            type="button"
            onClick={handleLogout}
            className="w-full flex items-center gap-3 px-3.5 py-2 rounded text-xs font-medium text-slate-300 hover:bg-red-900/40 hover:text-red-200 transition-colors cursor-pointer"
          >
            <LogOut className="w-4 h-4 shrink-0" />
            <span>Logout</span>
          </button>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 lg:pl-64 flex flex-col min-w-0">
        {/* Top Bar */}
        <header className="sticky top-0 z-30 h-16 bg-white border-b border-slate-200 px-4 sm:px-6 flex items-center justify-between gap-6">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden p-1.5 rounded border border-slate-300 text-slate-700 hover:bg-slate-100 cursor-pointer"
              aria-label="Open navigation menu"
            >
              <Menu className="w-4 h-4" />
            </button>
            <div className="min-w-0">
              <div className="text-xs text-slate-500 flex items-center gap-1.5 whitespace-nowrap">
                <span>AA ASSOCIATES</span>
                <span aria-hidden="true">/</span>
                <span className="truncate font-medium text-slate-900">
                  {pageTitle}
                </span>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-4 shrink-0">
            {!isAdminOnly && (
              <form onSubmit={handleGlobalSearchSubmit} className="hidden md:block relative">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={globalSearch}
                  onChange={(e) => setGlobalSearch(e.target.value)}
                  placeholder="Quick search planning..."
                  className="pl-8 pr-3 py-1.5 text-xs border border-slate-300 rounded bg-slate-50 focus:bg-white text-slate-900 w-56"
                />
              </form>
            )}

            {/* 3-Day Deadline Notification Bell */}
            {!isAdminOnly && (
              <div className="relative" ref={notifRef}>
                <button
                  type="button"
                  onClick={() => setNotifOpen((v) => !v)}
                  className={`relative inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded border text-xs font-semibold cursor-pointer transition-colors whitespace-nowrap ${
                    dueSoonCount > 0
                      ? 'border-amber-300 bg-amber-50 text-amber-900 hover:bg-amber-100'
                      : overdueCount > 0
                      ? 'border-red-300 bg-red-50 text-red-800 hover:bg-red-100'
                      : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
                  }`}
                  aria-label="Deadline notifications"
                >
                  <Bell className="w-4 h-4 shrink-0" />
                  <span className="hidden sm:inline">Alerts</span>
                  {alertBadgeCount > 0 && (
                    <span
                      className={`px-1.5 py-0.5 text-[11px] font-mono tabular-nums font-bold rounded ${
                        dueSoonCount > 0
                          ? 'bg-amber-600 text-white'
                          : 'bg-red-600 text-white'
                      }`}
                    >
                      {alertBadgeCount}
                    </span>
                  )}
                </button>

                {notifOpen && (
                  <div className="absolute right-0 mt-2 w-80 sm:w-96 bg-white border border-slate-200 rounded-md shadow-lg z-50 overflow-hidden">
                    <div className="px-4 py-3 border-b border-slate-200 bg-slate-50 flex items-center justify-between">
                      <div>
                        <div className="text-xs font-bold text-slate-900">
                          Deadline Notifications (≤ 3 Days Left)
                        </div>
                        <div className="text-[11px] text-slate-500 font-mono">
                          As of {notifications?.reference_date || '-'}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => setNotifOpen(false)}
                        className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    </div>

                    <div className="max-h-96 overflow-y-auto divide-y divide-slate-200">
                      {dueSoonCount === 0 && overdueCount === 0 ? (
                        <div className="p-5 text-center text-xs text-slate-500">
                          No engagements are due within the next 3 days or overdue.
                        </div>
                      ) : (
                        <>
                          {notifications?.due_soon.map((item) => (
                            <button
                              key={`due-${item.id}`}
                              type="button"
                              onClick={() => openEngagement(item.id)}
                              className="w-full text-left px-4 py-3 hover:bg-amber-50/70 transition-colors cursor-pointer block"
                            >
                              <div className="flex items-start justify-between gap-2">
                                <span className="text-xs font-bold text-slate-900">
                                  {item.company_name}
                                </span>
                                <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-amber-100 text-amber-900 text-[11px] font-mono font-bold whitespace-nowrap shrink-0">
                                  <Clock className="w-3 h-3" />
                                  {item.days_remaining === 0
                                    ? 'Due Today'
                                    : `${item.days_remaining}d left`}
                                </span>
                              </div>
                              <div className="text-[11px] text-slate-600 mt-1">
                                Stage {item.current_stage_number}: {item.current_stage_title}
                              </div>
                              <div className="text-[11px] font-mono text-amber-800 mt-0.5">
                                {item.message}
                              </div>
                            </button>
                          ))}

                          {notifications?.overdue.slice(0, 5).map((item) => (
                            <button
                              key={`ov-${item.id}`}
                              type="button"
                              onClick={() => openEngagement(item.id)}
                              className="w-full text-left px-4 py-3 hover:bg-red-50/70 transition-colors cursor-pointer block bg-red-50/20"
                            >
                              <div className="flex items-start justify-between gap-2">
                                <span className="text-xs font-bold text-red-900">
                                  {item.company_name}
                                </span>
                                <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-red-600 text-white text-[11px] font-mono font-bold whitespace-nowrap shrink-0">
                                  <AlertTriangle className="w-3 h-3" />
                                  {item.days_overdue}d overdue
                                </span>
                              </div>
                              <div className="text-[11px] text-slate-600 mt-1">
                                Stage {item.current_stage_number}: {item.current_stage_title}
                              </div>
                              <div className="text-[11px] font-mono text-red-700 mt-0.5">
                                Planned end: {item.planned_end_date}
                              </div>
                            </button>
                          ))}
                        </>
                      )}
                    </div>
                  </div>
                )}
              </div>
            )}

            <div className="text-right hidden sm:block">
              <div className="text-xs font-semibold text-slate-900 whitespace-nowrap">
                {user.full_name}
              </div>
              <div className="text-[11px] font-mono text-slate-500 whitespace-nowrap">
                {user.staff_id} · {user.role_name}
              </div>
            </div>
          </div>
        </header>

        {/* Page Viewport */}
        <main className="flex-1 p-4 sm:p-6 max-w-[1440px] w-full mx-auto">
          {effectiveTab === 'dashboard' && (
            <DashboardPage
              user={user}
              onOpenEngagement={openEngagement}
              onNavigate={navigateTo}
            />
          )}

          {effectiveTab === 'planning' && (
            <AuditPlanningPage
              user={user}
              onOpenEngagement={openEngagement}
              initialSearch={globalSearch}
            />
          )}

          {effectiveTab === 'tracker' &&
            (selectedEngagementId ? (
              <EngagementDetailPage
                engagementId={selectedEngagementId}
                user={user}
                onBack={() => setSelectedEngagementId(null)}
              />
            ) : (
              <WorkTrackerIndexPage
                user={user}
                onOpenEngagement={openEngagement}
              />
            ))}

          {effectiveTab === 'companies' && (
            <CompaniesPage
              user={user}
              onOpenEngagement={openEngagement}
            />
          )}

          {effectiveTab === 'staff' && <StaffManagementPage user={user} />}

          {effectiveTab === 'reports' && <ReportsPage user={user} />}
        </main>
      </div>
    </div>
  );
}
