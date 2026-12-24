import { useEffect, useState, type FormEvent } from 'react';
import { Building2, Edit3, Eye, Plus, Search, X } from 'lucide-react';
import { apiFetch, formatCurrency } from '../lib/api';
import type { AuditEngagement, Company, UserAccount } from '../types/apwts';
import { EngagementStatusBadge } from '../components/StatusBadge';

const EMPTY_FORM = {
  company_name: '',
  registration_number: '',
  address: '',
  contact_person: '',
  contact_designation: '',
  contact_number: '',
  fax_number: '',
  email: '',
  secretary_name: '',
  secretary_firm: '',
  secretary_contact: '',
  sst_number: '',
  tin_number: '',
  status: 'Active' as 'Active' | 'Inactive',
  general_remarks: '',
};

export default function CompaniesPage({
  user,
  onOpenEngagement,
}: {
  user: UserAccount;
  onOpenEngagement: (id: number) => void;
}) {
  const canManageCompanies = user.role_code === 'partner';
  const [companies, setCompanies] = useState<Company[]>([]);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('All');
  const [loading, setLoading] = useState(true);
  const [refreshTick, setRefreshTick] = useState(0);

  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [form, setForm] = useState(EMPTY_FORM);
  const [formError, setFormError] = useState('');

  const [profileCompany, setProfileCompany] = useState<Company | null>(null);
  const [profileEngagements, setProfileEngagements] = useState<AuditEngagement[]>([]);

  useEffect(() => {
    setLoading(true);
    const params = new URLSearchParams();
    if (search) params.set('search', search);
    if (statusFilter !== 'All') params.set('status', statusFilter);
    apiFetch<{ companies: Company[] }>(`/api/companies?${params.toString()}`)
      .then((res) => setCompanies(res.companies))
      .catch(() => {})
      .finally(() => setLoading(false));
  }, [search, statusFilter, refreshTick]);

  function openCreate() {
    setEditingId(null);
    setForm(EMPTY_FORM);
    setFormError('');
    setShowForm(true);
  }

  function openEdit(c: Company) {
    setEditingId(c.id);
    setForm({
      company_name: c.company_name,
      registration_number: c.registration_number,
      address: c.address,
      contact_person: c.contact_person,
      contact_designation: c.contact_designation,
      contact_number: c.contact_number,
      fax_number: c.fax_number,
      email: c.email,
      secretary_name: c.secretary_name,
      secretary_firm: c.secretary_firm,
      secretary_contact: c.secretary_contact,
      sst_number: c.sst_number,
      tin_number: c.tin_number,
      status: c.status,
      general_remarks: c.general_remarks,
    });
    setFormError('');
    setShowForm(true);
  }

  async function openProfile(c: Company) {
    try {
      const res = await apiFetch<{
        company: Company;
        engagements: AuditEngagement[];
      }>(`/api/companies/${c.id}`);
      setProfileCompany(res.company);
      setProfileEngagements(res.engagements);
    } catch {
      setProfileCompany(c);
      setProfileEngagements([]);
    }
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setFormError('');
    try {
      if (editingId) {
        await apiFetch(`/api/companies/${editingId}`, {
          method: 'PUT',
          body: JSON.stringify(form),
        });
      } else {
        await apiFetch('/api/companies', {
          method: 'POST',
          body: JSON.stringify(form),
        });
      }
      setShowForm(false);
      setRefreshTick((t) => t + 1);
    } catch (err) {
      setFormError((err as Error).message);
    }
  }

  return (
    <div className="space-y-5">
      <div className="bg-white border border-slate-200 rounded-md p-4 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3 flex-wrap">
          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search company name, registration no., contact..."
              className="pl-9 pr-3 py-2 text-xs border border-slate-300 rounded bg-white w-72"
            />
          </div>
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="px-3 py-2 text-xs border border-slate-300 rounded bg-white text-slate-800"
          >
            <option value="All">All Company Statuses</option>
            <option value="Active">Active</option>
            <option value="Inactive">Inactive</option>
          </select>
        </div>

        {canManageCompanies && (
          <button
            type="button"
            onClick={openCreate}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            Add New Company
          </button>
        )}
      </div>

      <div className="bg-white border border-slate-200 rounded-md overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold text-slate-600">
                <th className="py-2.5 px-4">Company ID</th>
                <th className="py-2.5 px-3">Company Name</th>
                <th className="py-2.5 px-3">Registration No.</th>
                <th className="py-2.5 px-3">Contact Person</th>
                <th className="py-2.5 px-3">Company Secretary</th>
                <th className="py-2.5 px-3 text-right">Audits</th>
                <th className="py-2.5 px-3">Status</th>
                <th className="py-2.5 px-4 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 text-xs">
              {loading ? (
                <tr>
                  <td colSpan={8} className="py-8 text-center text-slate-500">
                    Loading company directory...
                  </td>
                </tr>
              ) : companies.length === 0 ? (
                <tr>
                  <td colSpan={8} className="py-8 text-center text-slate-500">
                    No companies found matching your filter.
                  </td>
                </tr>
              ) : (
                companies.map((c) => (
                  <tr key={c.id} className="hover:bg-slate-50">
                    <td className="py-2.5 px-4 font-mono text-slate-600 whitespace-nowrap">
                      {c.company_code}
                    </td>
                    <td className="py-2.5 px-3">
                      <button
                        type="button"
                        onClick={() => openProfile(c)}
                        className="font-semibold text-slate-900 hover:text-blue-700 text-left cursor-pointer"
                      >
                        {c.company_name}
                      </button>
                      <div className="text-[11px] text-slate-500">
                        TIN: {c.tin_number || '-'} · SST: {c.sst_number || '-'}
                      </div>
                    </td>
                    <td className="py-2.5 px-3 font-mono text-slate-700 whitespace-nowrap">
                      {c.registration_number}
                    </td>
                    <td className="py-2.5 px-3">
                      <div className="text-slate-800 font-medium">{c.contact_person || '-'}</div>
                      <div className="text-[11px] text-slate-500">
                        {c.contact_designation} {c.contact_number ? `· ${c.contact_number}` : ''}
                      </div>
                    </td>
                    <td className="py-2.5 px-3">
                      <div className="text-slate-800">{c.secretary_name || '-'}</div>
                      <div className="text-[11px] text-slate-500">{c.secretary_firm}</div>
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono font-semibold text-slate-900">
                      {c.engagement_count ?? 0}
                    </td>
                    <td className="py-2.5 px-3">
                      <span
                        className={`inline-flex px-2 py-0.5 text-xs font-semibold rounded border ${
                          c.status === 'Active'
                            ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
                            : 'border-slate-200 bg-slate-100 text-slate-500'
                        }`}
                      >
                        {c.status}
                      </span>
                    </td>
                    <td className="py-2.5 px-4 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => openProfile(c)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-slate-300 bg-white hover:bg-slate-100 text-[11px] font-semibold text-slate-700 cursor-pointer"
                        >
                          <Eye className="w-3.5 h-3.5" />
                          Profile
                        </button>
                        {canManageCompanies && (
                          <button
                            type="button"
                            onClick={() => openEdit(c)}
                            className="p-1.5 rounded border border-slate-200 bg-white hover:bg-slate-100 text-slate-600 cursor-pointer"
                            title="Edit company"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Add / Edit Company Modal */}
      {showForm && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-lg w-full max-w-3xl max-h-[90vh] flex flex-col overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
              <h3 className="text-base font-bold text-slate-900">
                {editingId ? 'Edit Company Profile' : 'Register New Audit Client Company'}
              </h3>
              <button
                type="button"
                onClick={() => setShowForm(false)}
                className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleSubmit} className="p-6 overflow-y-auto space-y-4 text-xs">
              {formError && (
                <div className="px-3.5 py-2 rounded border border-red-200 bg-red-50 text-red-700 font-medium">
                  {formError}
                </div>
              )}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    Company Name *
                  </label>
                  <input
                    type="text"
                    required
                    value={form.company_name}
                    onChange={(e) => setForm({ ...form, company_name: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-300 rounded"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    Company Registration Number *
                  </label>
                  <input
                    type="text"
                    required
                    value={form.registration_number}
                    onChange={(e) =>
                      setForm({ ...form, registration_number: e.target.value })
                    }
                    className="w-full px-3 py-2 border border-slate-300 rounded font-mono"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block font-semibold text-slate-700 mb-1">
                    Company Address
                  </label>
                  <input
                    type="text"
                    value={form.address}
                    onChange={(e) => setForm({ ...form, address: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-300 rounded"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    Contact Person
                  </label>
                  <input
                    type="text"
                    value={form.contact_person}
                    onChange={(e) => setForm({ ...form, contact_person: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-300 rounded"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    Contact Person&apos;s Designation
                  </label>
                  <input
                    type="text"
                    value={form.contact_designation}
                    onChange={(e) =>
                      setForm({ ...form, contact_designation: e.target.value })
                    }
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
                    Fax Number
                  </label>
                  <input
                    type="text"
                    value={form.fax_number}
                    onChange={(e) => setForm({ ...form, fax_number: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-300 rounded"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    Email Address
                  </label>
                  <input
                    type="email"
                    value={form.email}
                    onChange={(e) => setForm({ ...form, email: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-300 rounded"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    Company Status
                  </label>
                  <select
                    value={form.status}
                    onChange={(e) =>
                      setForm({ ...form, status: e.target.value as 'Active' | 'Inactive' })
                    }
                    className="w-full px-3 py-2 border border-slate-300 rounded bg-white"
                  >
                    <option value="Active">Active</option>
                    <option value="Inactive">Inactive</option>
                  </select>
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    Company Secretary Name
                  </label>
                  <input
                    type="text"
                    value={form.secretary_name}
                    onChange={(e) => setForm({ ...form, secretary_name: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-300 rounded"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    Company Secretary Firm
                  </label>
                  <input
                    type="text"
                    value={form.secretary_firm}
                    onChange={(e) => setForm({ ...form, secretary_firm: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-300 rounded"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    Company Secretary Contact Number
                  </label>
                  <input
                    type="text"
                    value={form.secretary_contact}
                    onChange={(e) =>
                      setForm({ ...form, secretary_contact: e.target.value })
                    }
                    className="w-full px-3 py-2 border border-slate-300 rounded"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    SST Registration Number
                  </label>
                  <input
                    type="text"
                    value={form.sst_number}
                    onChange={(e) => setForm({ ...form, sst_number: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-300 rounded font-mono"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    TIN Number
                  </label>
                  <input
                    type="text"
                    value={form.tin_number}
                    onChange={(e) => setForm({ ...form, tin_number: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-300 rounded font-mono"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block font-semibold text-slate-700 mb-1">
                    General Remarks
                  </label>
                  <textarea
                    rows={2}
                    value={form.general_remarks}
                    onChange={(e) => setForm({ ...form, general_remarks: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-300 rounded"
                  />
                </div>
              </div>
              <div className="pt-3 border-t border-slate-200 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowForm(false)}
                  className="px-4 py-2 rounded border border-slate-300 bg-white font-semibold cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 rounded bg-slate-900 hover:bg-slate-800 text-white font-semibold cursor-pointer"
                >
                  {editingId ? 'Save Company' : 'Register Company'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Company Profile & Audit History Modal */}
      {profileCompany && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-lg w-full max-w-4xl max-h-[90vh] flex flex-col overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <Building2 className="w-5 h-5 text-blue-700" />
                <div>
                  <h3 className="text-base font-bold text-slate-900">
                    {profileCompany.company_name}
                  </h3>
                  <p className="text-xs font-mono text-slate-500">
                    {profileCompany.company_code} · Reg: {profileCompany.registration_number}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setProfileCompany(null)}
                className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-6 overflow-y-auto space-y-6 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 p-4 rounded border border-slate-200 bg-slate-50">
                <div>
                  <span className="text-slate-500 block">Address</span>
                  <span className="text-slate-900 font-medium">{profileCompany.address || '-'}</span>
                </div>
                <div>
                  <span className="text-slate-500 block">Primary Contact</span>
                  <span className="text-slate-900 font-medium">
                    {profileCompany.contact_person || '-'} ({profileCompany.contact_designation || '-'})
                  </span>
                  <div className="text-slate-600 font-mono mt-0.5">
                    {profileCompany.contact_number} · {profileCompany.email}
                  </div>
                </div>
                <div>
                  <span className="text-slate-500 block">Company Secretary</span>
                  <span className="text-slate-900 font-medium">
                    {profileCompany.secretary_name || '-'}
                  </span>
                  <div className="text-slate-600 mt-0.5">
                    {profileCompany.secretary_firm} ({profileCompany.secretary_contact})
                  </div>
                </div>
                <div>
                  <span className="text-slate-500 block">SST Registration No.</span>
                  <span className="font-mono text-slate-900">{profileCompany.sst_number || '-'}</span>
                </div>
                <div>
                  <span className="text-slate-500 block">TIN Number</span>
                  <span className="font-mono text-slate-900">{profileCompany.tin_number || '-'}</span>
                </div>
                <div>
                  <span className="text-slate-500 block">Fax / Remarks</span>
                  <span className="text-slate-800">
                    {profileCompany.fax_number || '-'} · {profileCompany.general_remarks || '-'}
                  </span>
                </div>
              </div>

              <div>
                <h4 className="text-sm font-bold text-slate-900 mb-2.5">
                  Historical Audit Engagements ({profileEngagements.length})
                </h4>
                <div className="border border-slate-200 rounded overflow-x-auto">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-semibold text-slate-600">
                        <th className="py-2 px-3">Code</th>
                        <th className="py-2 px-3">FYE</th>
                        <th className="py-2 px-3">Assistants</th>
                        <th className="py-2 px-3 text-right">Fees</th>
                        <th className="py-2 px-3">Stage</th>
                        <th className="py-2 px-3">Status</th>
                        <th className="py-2 px-3 text-right">Action</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200">
                      {profileEngagements.length === 0 ? (
                        <tr>
                          <td colSpan={7} className="py-5 text-center text-slate-500">
                            No audit engagements linked to this company yet.
                          </td>
                        </tr>
                      ) : (
                        profileEngagements.map((eng) => (
                          <tr key={eng.id}>
                            <td className="py-2 px-3 font-mono">{eng.engagement_code}</td>
                            <td className="py-2 px-3 font-mono">{eng.financial_year_ended}</td>
                            <td className="py-2 px-3">{eng.assistant_names}</td>
                            <td className="py-2 px-3 text-right font-mono">
                              {formatCurrency(eng.estimated_audit_fees)}
                            </td>
                            <td className="py-2 px-3">
                              Stage {eng.current_stage_number} ({eng.progress_percentage}%)
                            </td>
                            <td className="py-2 px-3">
                              <EngagementStatusBadge
                                status={eng.status}
                                isOverdue={eng.is_overdue}
                                monthsOverdue={eng.months_overdue}
                              />
                            </td>
                            <td className="py-2 px-3 text-right">
                              <button
                                type="button"
                                onClick={() => {
                                  setProfileCompany(null);
                                  onOpenEngagement(eng.id);
                                }}
                                className="px-2.5 py-1 rounded border border-slate-300 bg-white hover:bg-slate-100 font-semibold cursor-pointer"
                              >
                                Open Tracker
                              </button>
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
