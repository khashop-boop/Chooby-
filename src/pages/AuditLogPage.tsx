import { useMemo, useState } from 'react';
import { Search, ShieldCheck } from 'lucide-react';
import type { AuditEntityType, AuditLog } from '../types/models';

interface AuditLogPageProps {
  logs: AuditLog[];
}

function formatTimestamp(val: unknown): string {
  if (!val) return 'Just now';
  if (val instanceof Date) {
    return val.toLocaleString('en-US', {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  }
  if (
    typeof val === 'object' &&
    val !== null &&
    'toDate' in val &&
    typeof (val as { toDate: () => Date }).toDate === 'function'
  ) {
    return (val as { toDate: () => Date }).toDate().toLocaleString('en-US', {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  }
  return '—';
}

const ENTITY_OPTIONS: ('all' | AuditEntityType)[] = [
  'all',
  'customer',
  'wallet',
  'order',
  'tracking',
  'expense',
  'settings',
  'system',
];

export function AuditLogPage({ logs }: AuditLogPageProps) {
  const [search, setSearch] = useState('');
  const [entityFilter, setEntityFilter] = useState<'all' | AuditEntityType>('all');

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return logs.filter((l) => {
      if (entityFilter !== 'all' && l.entityType !== entityFilter) return false;
      if (!q) return true;
      return (
        l.summary.toLowerCase().includes(q) ||
        l.action.toLowerCase().includes(q) ||
        l.actorEmail.toLowerCase().includes(q)
      );
    });
  }, [logs, search, entityFilter]);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-3xl sm:text-4xl font-semibold text-[#14201C] tracking-tight">
          Audit Log
        </h1>
        <p className="text-sm text-[#52615B] mt-1">
          Immutable, append-only trail of every financial, customer, order, expense, and settings action.
        </p>
      </div>

      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="relative flex-1 max-w-sm">
          <Search className="w-4 h-4 text-[#6B7A74] absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search audit activity..."
            className="w-full pl-9 pr-3 py-2 text-sm bg-white border border-[#E2E6E3] rounded-lg focus:outline-none focus:border-[#0E4B3A]"
          />
        </div>

        <div className="overflow-x-auto pb-1">
          <div className="inline-flex items-center gap-1 p-1 bg-[#E9ECEA] rounded-lg">
            {ENTITY_OPTIONS.map((opt) => (
              <button
                key={opt}
                type="button"
                onClick={() => setEntityFilter(opt)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md capitalize whitespace-nowrap cursor-pointer ${
                  entityFilter === opt ? 'bg-white text-[#14201C] shadow-xs' : 'text-[#52615B]'
                }`}
              >
                {opt}
              </button>
            ))}
          </div>
        </div>
      </div>

      <div className="bg-white border border-[#E2E6E3] rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="bg-[#F7F8F7] border-b border-[#E2E6E3] text-xs font-medium text-[#52615B]">
                <th className="text-left px-5 py-3">Timestamp</th>
                <th className="text-left px-4 py-3">Area</th>
                <th className="text-left px-4 py-3">Summary</th>
                <th className="text-left px-5 py-3">Actor</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E2E6E3]">
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={4} className="px-5 py-12 text-center text-[#52615B]">
                    <ShieldCheck className="w-6 h-6 text-[#9AA7A0] mx-auto mb-2" />
                    <p>No audit log entries match the current filter.</p>
                  </td>
                </tr>
              ) : (
                filtered.map((log) => (
                  <tr key={log.id}>
                    <td className="px-5 py-3 text-xs font-mono text-[#52615B] whitespace-nowrap">
                      {formatTimestamp(log.createdAt)}
                    </td>
                    <td className="px-4 py-3 text-xs font-medium capitalize text-[#0E4B3A] whitespace-nowrap">
                      {log.entityType}
                    </td>
                    <td className="px-4 py-3 text-[#14201C]">{log.summary}</td>
                    <td className="px-5 py-3 text-xs font-mono text-[#52615B] whitespace-nowrap">
                      {log.actorEmail}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
