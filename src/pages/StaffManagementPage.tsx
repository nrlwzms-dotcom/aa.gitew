import { useEffect, useState, type FormEvent } from 'react';
import { Power, Plus, Trash2, UserCheck, Users, X } from 'lucide-react';
import { apiFetch } from '../lib/api';
import type { RoleCode, StaffWorkload, UserAccount } from '../types/apwts';

export default function StaffManagementPage({ user }: { user: UserAccount }) {
  const isAdmin = user.role_code === 'admin';
  const canViewStaff = ['admin', 'partner', 'reviewer'].includes(user.role_code);
  const [staff, setStaff] = useState<StaffWorkload[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshTick, setRefreshTick] = useState(0);

  const [showCreate, setShowCreate] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<StaffWorkload | null>(null);
  const [busyId, setBusyId] = useState<number | null>(null);
  const [error, setError] = useState('');
  const [toast, setToast] = useState('');

  const [form, setForm] = useState({
    full_name: '',
    email: '',
    password: 'aa1234',
    contact_number: '',
    position: '',
    role_code: 'assistant' as RoleCode,
  });

  useEffect(() => {
    if (!canViewStaff) {
      setLoading(false);
      return;
    }
    setLoading(true);
    apiFetch<{ staff: StaffWorkload[] }>('/api/staff')
      .then((res) => setStaff(res.staff))
      .catch((err) => setError((err as Error).message))
      .finally(() => setLoading(false));
  }, [refreshTick, canViewStaff]);

  function notify(msg: string) {
    setToast(msg);
    setTimeout(() => setToast(''), 3500);
  }

  async function handleCreate(e: FormEvent) {
    e.preventDefault();
    setError('');
    try {
      await apiFetch('/api/staff', {
        method: 'POST',
        body: JSON.stringify(form),
      });
      setShowCreate(false);
      setForm({
        full_name: '',
        email: '',
        password: 'aa1234',
        contact_number: '',
        position: '',
        role_code: 'assistant',
      });
      notify('New staff account added.');
      setRefreshTick((t) => t + 1);
    } catch (err) {
      setError((err as Error).message);
    }
  }

  async function handleToggleStatus(target: StaffWorkload) {
    const nextStatus = target.account_status === 'Active' ? 'Inactive' : 'Active';
    setError('');
    setBusyId(target.id);
    try {
      await apiFetch(`/api/staff/${target.id}/status`, {
        method: 'PATCH',
        body: JSON.stringify({ account_status: nextStatus }),
      });
      notify(
        `${target.full_name} has been ${
          nextStatus === 'Active' ? 'activated' : 'deactivated'
        }.`
      );
      setRefreshTick((t) => t + 1);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusyId(null);
    }
  }

  async function handleDeleteStaff() {
    if (!deleteTarget) return;
    setError('');
    setBusyId(deleteTarget.id);
    try {
      await apiFetch(`/api/staff/${deleteTarget.id}`, {
        method: 'DELETE',
      });
      const removedName = deleteTarget.full_name;
      setDeleteTarget(null);
      notify(`Deleted staff account for ${removedName}.`);
      setRefreshTick((t) => t + 1);
    } catch (err) {
      setError((err as Error).message);
      setDeleteTarget(null);
    } finally {
      setBusyId(null);
    }
  }

  if (!canViewStaff) {
    return (
      <div className="bg-white border border-slate-200 rounded-md p-8 text-center text-xs text-slate-600">
        Staff Management can only be viewed by Manager, Senior Audit, and Admin accounts.
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <div className="bg-white border border-slate-200 rounded-md p-4 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-2.5">
          <Users className="w-5 h-5 text-blue-700" />
          <div>
            <h2 className="text-sm font-bold text-slate-900">
              {isAdmin ? 'Staff Account Administration' : 'Staff Directory & Workload Allocation'}
            </h2>
            <p className="text-xs text-slate-500">
              {isAdmin
                ? 'Add new staff accounts, delete staff records, and activate or deactivate user access'
                : 'View staff roles, account access, and individual audit workloads'}
            </p>
          </div>
        </div>
        <div className="flex items-center gap-3">
          {toast && (
            <span className="px-3 py-1.5 rounded bg-emerald-50 border border-emerald-200 text-xs font-semibold text-emerald-800">
              {toast}
            </span>
          )}
          {isAdmin && (
            <button
              type="button"
              onClick={() => {
                setError('');
                setForm({
                  full_name: '',
                  email: '',
                  password: 'aa1234',
                  contact_number: '',
                  position: '',
                  role_code: 'assistant',
                });
                setShowCreate(true);
              }}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              Add New Staff
            </button>
          )}
        </div>
      </div>

      {error && !showCreate && (
        <div className="px-4 py-2.5 rounded border border-red-200 bg-red-50 text-xs font-medium text-red-700">
          {error}
        </div>
      )}

      <div className="bg-white border border-slate-200 rounded-md overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold text-slate-600">
                <th className="py-2.5 px-4">Staff ID</th>
                <th className="py-2.5 px-3">Full Name &amp; Contact</th>
                <th className="py-2.5 px-3">Position</th>
                <th className="py-2.5 px-3">User Role</th>
                {!isAdmin && (
                  <>
                    <th className="py-2.5 px-3 text-right">Total</th>
                    <th className="py-2.5 px-3 text-right">Completed</th>
                    <th className="py-2.5 px-3 text-right">Ongoing</th>
                    <th className="py-2.5 px-3 text-right">Overdue</th>
                  </>
                )}
                <th className="py-2.5 px-3">Account</th>
                {isAdmin && <th className="py-2.5 px-4 text-right">Action</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 text-xs">
              {loading ? (
                <tr>
                  <td colSpan={isAdmin ? 6 : 9} className="py-8 text-center text-slate-500">
                    Loading staff directory...
                  </td>
                </tr>
              ) : staff.length === 0 ? (
                <tr>
                  <td colSpan={isAdmin ? 6 : 9} className="py-8 text-center text-slate-500">
                    No staff accounts found.
                  </td>
                </tr>
              ) : (
                staff.map((s) => {
                  const isSelf = s.id === user.id;
                  const isActive = s.account_status === 'Active';
                  return (
                    <tr key={s.id} className="hover:bg-slate-50">
                      <td className="py-2.5 px-4 font-mono text-slate-600 whitespace-nowrap">
                        {s.staff_id}
                      </td>
                      <td className="py-2.5 px-3">
                        <div className="font-semibold text-slate-900">{s.full_name}</div>
                        <div className="text-[11px] text-slate-500 font-mono">
                          {s.email} · {s.contact_number || '-'}
                        </div>
                      </td>
                      <td className="py-2.5 px-3 text-slate-700">{s.position || '-'}</td>
                      <td className="py-2.5 px-3">
                        <span className="inline-flex items-center gap-1 font-medium text-slate-800">
                          <UserCheck className="w-3.5 h-3.5 text-blue-700" />
                          {s.role_name}
                        </span>
                      </td>
                      {!isAdmin && (
                        <>
                          <td className="py-2.5 px-3 text-right font-mono tabular-nums font-semibold text-slate-900">
                            {s.total_assignments}
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono tabular-nums text-emerald-700">
                            {s.completed_assignments}
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono tabular-nums text-blue-700">
                            {s.ongoing_assignments}
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono tabular-nums font-semibold text-red-700">
                            {s.overdue_assignments}
                          </td>
                        </>
                      )}
                      <td className="py-2.5 px-3">
                        <span
                          className={`inline-flex px-2 py-0.5 text-xs font-semibold rounded border ${
                            isActive
                              ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
                              : 'border-slate-200 bg-slate-100 text-slate-500'
                          }`}
                        >
                          {s.account_status}
                        </span>
                      </td>
                      {isAdmin && (
                        <td className="py-2.5 px-4 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              disabled={isSelf || busyId === s.id}
                              onClick={() => handleToggleStatus(s)}
                              title={
                                isSelf
                                  ? 'Cannot deactivate your own active Admin account'
                                  : isActive
                                  ? 'Deactivate staff account'
                                  : 'Activate staff account'
                              }
                              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded border text-[11px] font-semibold cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${
                                isActive
                                  ? 'border-amber-300 bg-amber-50 hover:bg-amber-100 text-amber-800'
                                  : 'border-emerald-300 bg-emerald-50 hover:bg-emerald-100 text-emerald-800'
                              }`}
                            >
                              <Power className="w-3 h-3" />
                              {isActive ? 'Deactivate' : 'Activate'}
                            </button>
                            <button
                              type="button"
                              disabled={isSelf || busyId === s.id}
                              onClick={() => {
                                setError('');
                                setDeleteTarget(s);
                              }}
                              title={
                                isSelf
                                  ? 'Cannot delete your own active Admin account'
                                  : 'Delete staff account'
                              }
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-red-200 bg-white hover:bg-red-50 text-[11px] font-semibold text-red-700 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                            >
                              <Trash2 className="w-3 h-3" />
                              Delete
                            </button>
                          </div>
                        </td>
                      )}
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Add New Staff Modal */}
      {showCreate && isAdmin && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-lg max-w-lg w-full overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
              <h3 className="text-base font-bold text-slate-900">
                Add New Staff Account
              </h3>
              <button
                type="button"
                onClick={() => setShowCreate(false)}
                className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleCreate} className="p-6 space-y-4 text-xs">
              {error && (
                <div className="px-3.5 py-2 rounded border border-red-200 bg-red-50 text-red-700 font-medium">
                  {error}
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="sm:col-span-2">
                  <label className="block font-semibold text-slate-700 mb-1">
                    Full Name *
                  </label>
                  <input
                    type="text"
                    required
                    value={form.full_name}
                    onChange={(e) => setForm({ ...form, full_name: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-300 rounded"
                  />
                </div>

                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    Email Address *
                  </label>
                  <input
                    type="email"
                    required
                    value={form.email}
                    onChange={(e) => setForm({ ...form, email: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-300 rounded"
                  />
                </div>

                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    Initial Password *
                  </label>
                  <input
                    type="password"
                    required
                    minLength={6}
                    value={form.password}
                    onChange={(e) => setForm({ ...form, password: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-300 rounded"
                  />
                </div>

                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    Contact Number
                  </label>
                  <input
                    type="text"
                    value={form.contact_number}
                    onChange={(e) => setForm({ ...form, contact_number: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-300 rounded"
                  />
                </div>

                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    Position / Title
                  </label>
                  <input
                    type="text"
                    value={form.position}
                    onChange={(e) => setForm({ ...form, position: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-300 rounded"
                  />
                </div>

                <div className="sm:col-span-2">
                  <label className="block font-semibold text-slate-700 mb-1">
                    User Role *
                  </label>
                  <select
                    value={form.role_code}
                    onChange={(e) =>
                      setForm({ ...form, role_code: e.target.value as RoleCode })
                    }
                    className="w-full px-3 py-2 border border-slate-300 rounded bg-white"
                  >
                    <option value="assistant">Audit Assistant</option>
                    <option value="reviewer">Senior Audit</option>
                    <option value="partner">Manager</option>
                    <option value="admin">Admin</option>
                  </select>
                </div>
              </div>

              <div className="pt-3 border-t border-slate-200 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowCreate(false)}
                  className="px-4 py-2 rounded border border-slate-300 bg-white font-semibold cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 rounded bg-slate-900 hover:bg-slate-800 text-white font-semibold cursor-pointer"
                >
                  Add Staff
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Delete Confirmation Modal */}
      {deleteTarget && isAdmin && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-lg max-w-md w-full p-6 space-y-4 text-xs">
            <h3 className="text-sm font-bold text-slate-900">
              Confirm Delete Staff Account
            </h3>
            <p className="text-slate-600 leading-relaxed">
              Are you sure you want to permanently delete{' '}
              <strong className="text-slate-900">
                {deleteTarget.full_name} ({deleteTarget.staff_id})
              </strong>
              ? This will remove their login credentials and unassign them from pending audit tasks.
            </p>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setDeleteTarget(null)}
                className="px-3.5 py-1.5 rounded border border-slate-300 bg-white font-semibold text-slate-700 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={busyId === deleteTarget.id}
                onClick={handleDeleteStaff}
                className="px-4 py-1.5 rounded bg-red-600 hover:bg-red-700 text-white font-semibold cursor-pointer disabled:opacity-60"
              >
                {busyId === deleteTarget.id ? 'Deleting...' : 'Delete Staff'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
