import { useEffect, useState, type FormEvent } from 'react';
import { ShieldCheck, Lock, Mail, ArrowRight, KeyRound, LogOut } from 'lucide-react';
import { apiFetch, setAuthToken } from '../lib/api';
import type { UserAccount } from '../types/apwts';

const STAFF_PROFILES = [
  {
    label: 'Manager',
    name: 'Dyla',
    email: 'dyla@aa.associates',
    scope: 'Audit planning, Excel import & reports',
  },
  {
    label: 'Audit Assistant',
    name: 'Harith Amsyar',
    email: 'amsyar@aa.associates',
    scope: 'Assigned jobs & 7-stage tracker',
  },
  {
    label: 'Audit Assistant',
    name: 'Hairiel',
    email: 'hairiel@aa.associates',
    scope: 'Assigned jobs & 7-stage tracker',
  },
  {
    label: 'Audit Assistant',
    name: 'Syukran',
    email: 'syukran@aa.associates',
    scope: 'Assigned jobs & 7-stage tracker',
  },
  {
    label: 'Senior Audit',
    name: 'Liyana Haron',
    email: 'liyana@aa.associates',
    scope: 'Senior review, queries & 3-day alerts',
  },
  {
    label: 'Manager',
    name: 'Harizah Bahari',
    email: 'harizah@aa.associates',
    scope: 'Audit planning, Excel import & reports',
  },
];

export default function LoginPage({
  pendingUser = null,
  onLoginSuccess,
  onLogout,
}: {
  pendingUser?: UserAccount | null;
  onLoginSuccess: (user: UserAccount) => void;
  onLogout?: () => void;
}) {
  const [email, setEmail] = useState('dyla@aa.associates');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  // Mandatory password change state
  const [forceChangeUser, setForceChangeUser] = useState<UserAccount | null>(
    pendingUser?.must_change_password ? pendingUser : null
  );
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');

  useEffect(() => {
    if (pendingUser?.must_change_password) {
      setForceChangeUser(pendingUser);
    } else if (!pendingUser) {
      setForceChangeUser(null);
    }
  }, [pendingUser]);

  async function handleLoginSubmit(e: FormEvent) {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const data = await apiFetch<{ token: string; user: UserAccount }>(
        '/api/auth/login',
        {
          method: 'POST',
          body: JSON.stringify({ email, password }),
        }
      );
      setAuthToken(data.token);
      if (data.user.must_change_password) {
        setForceChangeUser(data.user);
        setCurrentPassword(password);
        setNewPassword('');
        setConfirmPassword('');
        onLoginSuccess(data.user);
      } else {
        onLoginSuccess(data.user);
      }
    } catch (err) {
      setError((err as Error).message || 'Sign in failed.');
    } finally {
      setLoading(false);
    }
  }

  async function handleChangePasswordSubmit(e: FormEvent) {
    e.preventDefault();
    setError('');

    if (newPassword.length < 6) {
      setError('New password must be at least 6 characters long.');
      return;
    }
    if (newPassword === 'aa1234') {
      setError('Please choose a new password different from the default (aa1234).');
      return;
    }
    if (newPassword !== confirmPassword) {
      setError('New password and confirmation do not match.');
      return;
    }

    setLoading(true);
    try {
      const data = await apiFetch<{ user: UserAccount }>(
        '/api/auth/change-password',
        {
          method: 'POST',
          body: JSON.stringify({
            current_password: currentPassword,
            new_password: newPassword,
            confirm_password: confirmPassword,
          }),
        }
      );
      setForceChangeUser(null);
      setPassword('');
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      onLoginSuccess(data.user);
    } catch (err) {
      setError((err as Error).message || 'Unable to update password.');
    } finally {
      setLoading(false);
    }
  }

  function handleBackToLogin() {
    setError('');
    setForceChangeUser(null);
    setCurrentPassword('');
    setNewPassword('');
    setConfirmPassword('');
    setPassword('');
    if (onLogout) {
      onLogout();
    } else {
      setAuthToken(null);
    }
  }

  return (
    <div className="min-h-screen bg-slate-100 flex items-center justify-center p-4 sm:p-8">
      <div className="w-full max-w-4xl bg-white border border-slate-200 rounded-lg overflow-hidden grid grid-cols-1 lg:grid-cols-12">
        {/* Left Brand Panel */}
        <div className="lg:col-span-5 bg-slate-900 text-white p-7 flex flex-col justify-between">
          <div>
            <div className="flex items-center gap-2.5 text-white mb-5">
              <div className="w-9 h-9 rounded bg-blue-600 flex items-center justify-center shrink-0">
                <ShieldCheck className="w-5 h-5 text-white" />
              </div>
              <span className="font-display text-lg font-bold tracking-tight">
                AA ASSOCIATES
              </span>
            </div>
            <h1 className="font-display text-xl font-bold leading-snug text-white">
              Audit Planning &amp; Work Tracker System
            </h1>
          </div>

          <div className="mt-6 pt-5 border-t border-slate-800">
            <div className="flex items-center justify-between mb-2.5">
              <p className="text-xs font-semibold text-slate-300">
                Staff Accounts
              </p>
              <span className="text-[11px] font-mono text-blue-300">
                1st Password: aa1234
              </span>
            </div>
            <div className="space-y-1.5">
              {STAFF_PROFILES.map((acc) => (
                <button
                  key={acc.email}
                  type="button"
                  disabled={Boolean(forceChangeUser)}
                  onClick={() => {
                    setEmail(acc.email);
                    setPassword('');
                    setError('');
                  }}
                  className={`w-full text-left px-3 py-2 rounded border transition-colors cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed ${
                    email.toLowerCase() === acc.email
                      ? 'bg-slate-800 border-blue-500 text-white'
                      : 'bg-slate-900/50 border-slate-800 text-slate-300 hover:bg-slate-800'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold truncate">
                      {acc.name}{' '}
                      <span className="text-[11px] font-normal text-slate-400">
                        ({acc.label})
                      </span>
                    </span>
                    <span className="text-[11px] font-mono text-slate-300 shrink-0">
                      {acc.email}
                    </span>
                  </div>
                </button>
              ))}
            </div>

            <div className="mt-3 pt-2.5 border-t border-slate-800/80 flex items-center justify-between text-[11px] text-slate-400">
              <span>System Admin:</span>
              <button
                type="button"
                disabled={Boolean(forceChangeUser)}
                onClick={() => {
                  setEmail('admin@aa.associates');
                  setPassword('');
                  setError('');
                }}
                className="font-mono text-slate-300 hover:text-white underline cursor-pointer disabled:opacity-60"
              >
                admin@aa.associates
              </button>
            </div>
          </div>
        </div>

        {/* Right Sign-In / Mandatory Password Change Form */}
        <div className="lg:col-span-7 p-8 sm:p-10 flex flex-col justify-center">
          {forceChangeUser ? (
            <>
              <div className="mb-6">
                <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded border border-amber-300 bg-amber-50 text-amber-900 text-xs font-semibold mb-3">
                  <KeyRound className="w-3.5 h-3.5" />
                  Password Change Required
                </div>
                <h2 className="font-display text-xl font-bold text-slate-900">
                  Change Your Initial Password
                </h2>
                <p className="text-sm text-slate-600 mt-1">
                  Signed in as{' '}
                  <strong className="text-slate-900">
                    {forceChangeUser.full_name}
                  </strong>{' '}
                  (<span className="font-mono text-xs">{forceChangeUser.email}</span>).
                  You must set a new personal password before entering the system.
                </p>
              </div>

              {error && (
                <div className="mb-5 px-3.5 py-2.5 rounded border border-red-200 bg-red-50 text-xs font-medium text-red-700">
                  {error}
                </div>
              )}

              <form onSubmit={handleChangePasswordSubmit} className="space-y-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    Current Password
                  </label>
                  <div className="relative">
                    <Lock className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="password"
                      required
                      value={currentPassword}
                      onChange={(e) => setCurrentPassword(e.target.value)}
                      className="w-full pl-9 pr-3 py-2.5 text-sm border border-slate-300 rounded bg-white text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600 focus:border-blue-600"
                      placeholder="aa1234"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    New Password (minimum 6 characters)
                  </label>
                  <div className="relative">
                    <KeyRound className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="password"
                      required
                      minLength={6}
                      value={newPassword}
                      onChange={(e) => setNewPassword(e.target.value)}
                      className="w-full pl-9 pr-3 py-2.5 text-sm border border-slate-300 rounded bg-white text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600 focus:border-blue-600"
                      placeholder="Enter new password"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    Confirm New Password
                  </label>
                  <div className="relative">
                    <KeyRound className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="password"
                      required
                      minLength={6}
                      value={confirmPassword}
                      onChange={(e) => setConfirmPassword(e.target.value)}
                      className="w-full pl-9 pr-3 py-2.5 text-sm border border-slate-300 rounded bg-white text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600 focus:border-blue-600"
                      placeholder="Re-enter new password"
                    />
                  </div>
                </div>

                <div className="pt-2 space-y-2.5">
                  <button
                    type="submit"
                    disabled={loading}
                    className="w-full py-2.5 px-4 rounded bg-slate-900 hover:bg-slate-800 text-white text-sm font-semibold flex items-center justify-center gap-2 transition-colors disabled:opacity-60 cursor-pointer"
                  >
                    {loading ? 'Updating Password...' : 'Save New Password & Enter System'}
                    <ArrowRight className="w-4 h-4" />
                  </button>

                  <button
                    type="button"
                    onClick={handleBackToLogin}
                    className="w-full py-2 px-4 rounded border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <LogOut className="w-3.5 h-3.5" />
                    Back to Sign In
                  </button>
                </div>
              </form>
            </>
          ) : (
            <>
              <div className="mb-7">
                <h2 className="font-display text-xl font-bold text-slate-900">
                  Sign in to Practice Workspace
                </h2>
                <p className="text-sm text-slate-500 mt-1">
                  Enter your <span className="font-mono">@aa.associates</span> email and password. First-time users must sign in with{' '}
                  <span className="font-mono font-semibold text-slate-700">aa1234</span>{' '}
                  and set a new password before entering.
                </p>
              </div>

              {error && (
                <div className="mb-5 px-3.5 py-2.5 rounded border border-red-200 bg-red-50 text-xs font-medium text-red-700">
                  {error}
                </div>
              )}

              <form onSubmit={handleLoginSubmit} className="space-y-5">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    Staff Email Address
                  </label>
                  <div className="relative">
                    <Mail className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="email"
                      required
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      className="w-full pl-9 pr-3 py-2.5 text-sm border border-slate-300 rounded bg-white text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600 focus:border-blue-600"
                      placeholder="name@aa.associates"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    Password
                  </label>
                  <div className="relative">
                    <Lock className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="password"
                      required
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      className="w-full pl-9 pr-3 py-2.5 text-sm border border-slate-300 rounded bg-white text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600 focus:border-blue-600"
                      placeholder="Enter password (first login: aa1234)"
                    />
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={loading}
                  className="w-full py-2.5 px-4 rounded bg-slate-900 hover:bg-slate-800 text-white text-sm font-semibold flex items-center justify-center gap-2 transition-colors disabled:opacity-60 cursor-pointer"
                >
                  {loading ? 'Authenticating...' : 'Sign In'}
                  <ArrowRight className="w-4 h-4" />
                </button>
              </form>
            </>
          )}

          <div className="mt-8 pt-5 border-t border-slate-200 flex items-center justify-between text-xs text-slate-500">
            <span className="font-semibold text-slate-700">AA ASSOCIATES</span>
            <span className="font-mono">7-Stage Audit Workflow</span>
          </div>
        </div>
      </div>
    </div>
  );
}
