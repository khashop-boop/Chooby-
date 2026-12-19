import React, { useMemo, useState } from 'react';
import { Pencil, Plus, Search, Trash2 } from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Modal } from '../components/Modal';
import { formatCompactMoney, formatDateDisplay, formatMoney } from '../lib/finance';
import {
  createExpense,
  deleteExpense,
  updateExpense,
  type ExpenseInput,
} from '../lib/firestoreService';
import { todayISO } from '../lib/validation';
import {
  EXPENSE_CATEGORY_LIST,
  ExpenseCategory,
  type BusinessSettings,
  type Expense,
} from '../types/models';

interface ExpensesPageProps {
  ownerId: string;
  actorEmail: string;
  settings: BusinessSettings;
  expenses: Expense[];
  onNotify: (msg: string, tone?: 'success' | 'error') => void;
}

function emptyExpense(): ExpenseInput {
  return {
    category: ExpenseCategory.DELIVERY,
    title: '',
    amount: 0,
    date: todayISO(),
    vendor: '',
    reference: '',
    notes: '',
  };
}

export function ExpensesPage({
  ownerId,
  actorEmail,
  settings,
  expenses,
  onNotify,
}: ExpensesPageProps) {
  const sym = settings.currencySymbol;
  const [search, setSearch] = useState('');
  const [catFilter, setCatFilter] = useState<'all' | ExpenseCategory>('all');
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Expense | null>(null);
  const [form, setForm] = useState<ExpenseInput>(emptyExpense);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<Expense | null>(null);

  const byCategory = useMemo(() => {
    const totals: Record<ExpenseCategory, number> = {
      [ExpenseCategory.TRANSPORTATION]: 0,
      [ExpenseCategory.DELIVERY]: 0,
      [ExpenseCategory.PACKAGING]: 0,
      [ExpenseCategory.INTERNET]: 0,
      [ExpenseCategory.OTHER]: 0,
    };
    let grand = 0;
    for (const e of expenses) {
      totals[e.category] = (totals[e.category] || 0) + e.amount;
      grand += e.amount;
    }
    return {
      grand,
      rows: EXPENSE_CATEGORY_LIST.map((category) => ({
        category,
        amount: Math.round((totals[category] || 0) * 100) / 100,
      })),
    };
  }, [expenses]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return expenses.filter((e) => {
      if (catFilter !== 'all' && e.category !== catFilter) return false;
      if (!q) return true;
      return (
        e.title.toLowerCase().includes(q) ||
        (e.vendor || '').toLowerCase().includes(q) ||
        (e.reference || '').toLowerCase().includes(q)
      );
    });
  }, [expenses, search, catFilter]);

  const openCreate = () => {
    setEditing(null);
    setForm(emptyExpense());
    setError(null);
    setModalOpen(true);
  };

  const openEdit = (exp: Expense) => {
    setEditing(exp);
    setForm({
      category: exp.category,
      title: exp.title,
      amount: exp.amount,
      date: exp.date,
      vendor: exp.vendor || '',
      reference: exp.reference || '',
      notes: exp.notes || '',
    });
    setError(null);
    setModalOpen(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!form.title.trim()) {
      setError('Expense title is required.');
      return;
    }
    if (!Number.isFinite(Number(form.amount)) || Number(form.amount) <= 0) {
      setError('Amount must be greater than zero.');
      return;
    }
    setSaving(true);
    try {
      if (editing) {
        await updateExpense(ownerId, actorEmail, editing.id, form);
        onNotify(`Updated expense: ${form.title}`);
      } else {
        await createExpense(ownerId, actorEmail, form);
        onNotify(`Recorded expense: ${form.title}`);
      }
      setModalOpen(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save expense.');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!confirmDelete) return;
    try {
      await deleteExpense(ownerId, actorEmail, confirmDelete);
      onNotify(`Deleted ${confirmDelete.title}`);
      setConfirmDelete(null);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Could not delete expense.', 'error');
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-3xl sm:text-4xl font-semibold text-[#14201C] tracking-tight">
            Business Expenses
          </h1>
          <p className="text-sm text-[#52615B] mt-1">
            Track operating costs deducted from gross profit to calculate true net profit.
          </p>
        </div>
        <button
          type="button"
          onClick={openCreate}
          className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#0E4B3A] text-white text-sm font-medium hover:bg-[#0A382B] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Plus className="w-4 h-4" />
          <span>Record Expense</span>
        </button>
      </div>

      {/* Category Totals & Chart */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
        <div className="xl:col-span-5 bg-white border border-[#E2E6E3] rounded-xl p-5 flex flex-col justify-between">
          <div>
            <p className="text-xs text-[#52615B] font-medium">Total Operating Expenses</p>
            <p className="font-mono-num text-3xl font-semibold text-[#14201C] mt-1.5">
              {formatMoney(byCategory.grand, sym)}
            </p>
          </div>
          <div className="mt-5 divide-y divide-[#F1F3F1]">
            {byCategory.rows.map((r) => (
              <div key={r.category} className="py-2.5 flex items-center justify-between text-sm">
                <span className="text-[#52615B]">{r.category}</span>
                <span className="font-mono-num font-medium text-[#14201C]">
                  {formatMoney(r.amount, sym)}
                </span>
              </div>
            ))}
          </div>
        </div>

        <div className="xl:col-span-7 bg-white border border-[#E2E6E3] rounded-xl p-5">
          <h2 className="font-display text-xl font-semibold text-[#14201C] mb-4">
            Spending by Category
          </h2>
          {byCategory.grand === 0 ? (
            <div className="h-56 flex items-center justify-center text-sm text-[#52615B] bg-[#F7F8F7] rounded-lg">
              Record an operating expense to visualize your cost breakdown.
            </div>
          ) : (
            <div className="h-60 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={byCategory.rows} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E2E6E3" vertical={false} />
                  <XAxis dataKey="category" tick={{ fontSize: 12, fill: '#52615B' }} axisLine={false} tickLine={false} />
                  <YAxis
                    tick={{ fontSize: 11, fill: '#52615B' }}
                    axisLine={false}
                    tickLine={false}
                    tickFormatter={(v) => formatCompactMoney(Number(v), sym)}
                  />
                  <Tooltip
                    formatter={(value) => formatMoney(Number(value), sym)}
                    contentStyle={{
                      backgroundColor: '#FFFFFF',
                      borderColor: '#E2E6E3',
                      borderRadius: '8px',
                      fontSize: '12px',
                    }}
                  />
                  <Bar dataKey="amount" name="Amount" fill="#0E4B3A" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>
      </div>

      {/* Filters */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="relative flex-1 max-w-sm">
          <Search className="w-4 h-4 text-[#6B7A74] absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search title, vendor, or reference..."
            className="w-full pl-9 pr-3 py-2 text-sm bg-white border border-[#E2E6E3] rounded-lg focus:outline-none focus:border-[#0E4B3A]"
          />
        </div>

        <div className="overflow-x-auto pb-1">
          <div className="inline-flex items-center gap-1 p-1 bg-[#E9ECEA] rounded-lg">
            <button
              type="button"
              onClick={() => setCatFilter('all')}
              className={`px-3 py-1.5 text-xs font-medium rounded-md whitespace-nowrap cursor-pointer ${
                catFilter === 'all' ? 'bg-white text-[#14201C] shadow-xs' : 'text-[#52615B]'
              }`}
            >
              All
            </button>
            {EXPENSE_CATEGORY_LIST.map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setCatFilter(cat)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md whitespace-nowrap cursor-pointer ${
                  catFilter === cat ? 'bg-white text-[#14201C] shadow-xs' : 'text-[#52615B]'
                }`}
              >
                {cat}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Expenses Table */}
      <div className="bg-white border border-[#E2E6E3] rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="bg-[#F7F8F7] border-b border-[#E2E6E3] text-xs font-medium text-[#52615B]">
                <th className="text-left px-5 py-3">Date</th>
                <th className="text-left px-4 py-3">Category</th>
                <th className="text-left px-4 py-3">Expense</th>
                <th className="text-left px-4 py-3">Vendor / Ref</th>
                <th className="text-right px-4 py-3">Amount</th>
                <th className="text-right px-5 py-3">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E2E6E3]">
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-5 py-12 text-center text-[#52615B]">
                    No operating expenses recorded yet.
                  </td>
                </tr>
              ) : (
                filtered.map((exp) => (
                  <tr key={exp.id} className="hover:bg-[#F7F8F7]/60 transition-colors">
                    <td className="px-5 py-3 text-xs text-[#52615B] whitespace-nowrap">
                      {formatDateDisplay(exp.date)}
                    </td>
                    <td className="px-4 py-3 text-xs font-medium text-[#0E4B3A] whitespace-nowrap">
                      {exp.category}
                    </td>
                    <td className="px-4 py-3">
                      <p className="font-medium text-[#14201C]">{exp.title}</p>
                      {exp.notes && <p className="text-xs text-[#52615B] truncate max-w-xs">{exp.notes}</p>}
                    </td>
                    <td className="px-4 py-3 text-xs text-[#52615B]">
                      <p>{exp.vendor || '—'}</p>
                      {exp.reference && <p className="font-mono text-[11px]">{exp.reference}</p>}
                    </td>
                    <td className="px-4 py-3 text-right font-mono-num font-semibold text-[#14201C] whitespace-nowrap">
                      {formatMoney(exp.amount, sym)}
                    </td>
                    <td className="px-5 py-3 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => openEdit(exp)}
                          className="p-1.5 rounded-md text-[#52615B] hover:bg-[#F1F3F1] hover:text-[#14201C] cursor-pointer"
                          title="Edit Expense"
                        >
                          <Pencil className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDelete(exp)}
                          className="p-1.5 rounded-md text-[#52615B] hover:bg-red-50 hover:text-red-700 cursor-pointer"
                          title="Delete Expense"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Add/Edit Expense Modal */}
      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editing ? 'Edit Expense' : 'Record Business Expense'}
        size="md"
      >
        <form onSubmit={handleSubmit} className="space-y-4">
          {error && (
            <div className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-800">
              {error}
            </div>
          )}

          <div className="grid sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-[#52615B] mb-1">Category *</label>
              <select
                value={form.category}
                onChange={(e) => setForm((p) => ({ ...p, category: e.target.value as ExpenseCategory }))}
                className="w-full px-3 py-2 text-sm border border-[#E2E6E3] rounded-lg bg-white focus:outline-none focus:border-[#0E4B3A]"
              >
                {EXPENSE_CATEGORY_LIST.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-[#52615B] mb-1">Date *</label>
              <input
                type="date"
                required
                value={form.date}
                onChange={(e) => setForm((p) => ({ ...p, date: e.target.value }))}
                className="w-full px-3 py-2 text-sm border border-[#E2E6E3] rounded-lg focus:outline-none focus:border-[#0E4B3A]"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-[#52615B] mb-1">Title / Description *</label>
            <input
              type="text"
              required
              value={form.title}
              onChange={(e) => setForm((p) => ({ ...p, title: e.target.value }))}
              placeholder="e.g. Monthly business internet plan"
              className="w-full px-3 py-2 text-sm border border-[#E2E6E3] rounded-lg focus:outline-none focus:border-[#0E4B3A]"
            />
          </div>

          <div className="grid sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-[#52615B] mb-1">
                Amount ({settings.currencyCode}) *
              </label>
              <input
                type="number"
                step="0.01"
                min="0.01"
                required
                value={form.amount || ''}
                onChange={(e) => setForm((p) => ({ ...p, amount: Number(e.target.value) || 0 }))}
                placeholder="0.00"
                className="w-full px-3 py-2 text-sm font-mono-num border border-[#E2E6E3] rounded-lg focus:outline-none focus:border-[#0E4B3A]"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#52615B] mb-1">Vendor / Payee</label>
              <input
                type="text"
                value={form.vendor}
                onChange={(e) => setForm((p) => ({ ...p, vendor: e.target.value }))}
                placeholder="Optional"
                className="w-full px-3 py-2 text-sm border border-[#E2E6E3] rounded-lg focus:outline-none focus:border-[#0E4B3A]"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-[#52615B] mb-1">Reference</label>
            <input
              type="text"
              value={form.reference}
              onChange={(e) => setForm((p) => ({ ...p, reference: e.target.value }))}
              placeholder="Receipt or invoice #"
              className="w-full px-3 py-2 text-sm font-mono border border-[#E2E6E3] rounded-lg focus:outline-none focus:border-[#0E4B3A]"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-[#52615B] mb-1">Notes</label>
            <textarea
              rows={2}
              value={form.notes}
              onChange={(e) => setForm((p) => ({ ...p, notes: e.target.value }))}
              className="w-full px-3 py-2 text-sm border border-[#E2E6E3] rounded-lg focus:outline-none focus:border-[#0E4B3A]"
            />
          </div>

          <div className="flex items-center justify-end gap-2.5 pt-3 border-t border-[#E2E6E3]">
            <button
              type="button"
              onClick={() => setModalOpen(false)}
              className="px-4 py-2 rounded-lg border border-[#CBD3CE] text-sm font-medium text-[#14201C] hover:bg-[#F1F3F1] cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-5 py-2 rounded-lg bg-[#0E4B3A] text-white text-sm font-medium hover:bg-[#0A382B] disabled:opacity-60 cursor-pointer"
            >
              {saving ? 'Saving...' : editing ? 'Save Expense' : 'Record Expense'}
            </button>
          </div>
        </form>
      </Modal>

      <Modal
        open={!!confirmDelete}
        onClose={() => setConfirmDelete(null)}
        title="Delete Expense"
        size="sm"
      >
        <p className="text-sm text-[#52615B]">
          Remove <strong className="text-[#14201C]">{confirmDelete?.title}</strong> (
          <span className="font-mono">{formatMoney(confirmDelete?.amount ?? 0, sym)}</span>)? Net
          profit will recalculate immediately.
        </p>
        <div className="flex items-center justify-end gap-2.5 mt-6">
          <button
            type="button"
            onClick={() => setConfirmDelete(null)}
            className="px-4 py-2 rounded-lg border border-[#CBD3CE] text-sm font-medium text-[#14201C] hover:bg-[#F1F3F1] cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={() => void handleDelete()}
            className="px-4 py-2 rounded-lg bg-red-700 text-white text-sm font-medium hover:bg-red-800 cursor-pointer"
          >
            Delete Expense
          </button>
        </div>
      </Modal>
    </div>
  );
}
