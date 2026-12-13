import React, {useMemo, useState} from 'react';
import {useLiveQuery} from 'dexie-react-hooks';
import {Download, Lock, Search, ShieldCheck} from 'lucide-react';
import {offlineDb, type AuditLogRecord, type TeamRole} from '../../db/offlineDb';
import type {Language} from '../../i18n';
import {getRolePermissions} from '../../lib/rbac';
import {exportReportCsv} from '../../lib/reportExporter';
import {RoleRestrictedNotice} from '../rbac/RoleRestrictedNotice';

interface AuditLogsViewProps {
  language: Language;
  activeRole: TeamRole;
  businessName: string;
  onGoToPos?: () => void;
}

type AuditCategoryFilter =
  | 'ALL'
  | 'sales'
  | 'stock'
  | 'returns'
  | 'products'
  | 'purchases'
  | 'expenses'
  | 'team';

function matchesCategory(log: AuditLogRecord, cat: AuditCategoryFilter): boolean {
  if (cat === 'ALL') return true;
  const act = log.action.toUpperCase();
  const ent = log.entity_type.toLowerCase();
  switch (cat) {
    case 'sales':
      return ent === 'sales' || act.includes('SALE');
    case 'stock':
      return ent === 'stock_movements' || act.includes('ADJUST') || act.includes('STOCK');
    case 'returns':
      return ent === 'product_returns' || act.includes('RETURN');
    case 'products':
      return ent === 'products' || act.includes('PRODUCT') || act.includes('PRICE');
    case 'purchases':
      return ent === 'purchases' || ent === 'suppliers' || act.includes('PURCHASE');
    case 'expenses':
      return ent === 'expenses' || act.includes('EXPENSE');
    case 'team':
      return (
        ent === 'team_members' ||
        act.includes('ROLE') ||
        act.includes('MEMBER') ||
        act.includes('PRO_MODE')
      );
  }
}

export const AuditLogsView: React.FC<AuditLogsViewProps> = ({
  language,
  activeRole,
  businessName,
  onGoToPos,
}) => {
  const isHi = language === 'hi';
  const perms = getRolePermissions(activeRole);

  const [searchQuery, setSearchQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<AuditCategoryFilter>('ALL');
  const [roleFilter, setRoleFilter] = useState<string>('ALL');

  const logs = useLiveQuery(
    () => offlineDb.audit_logs.orderBy('created_at').reverse().toArray(),
    [],
  );

  const filteredLogs = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return (logs ?? []).filter((log) => {
      if (!matchesCategory(log, categoryFilter)) return false;
      if (roleFilter !== 'ALL' && log.actor_role !== roleFilter) return false;
      if (!q) return true;
      return (
        log.summary.toLowerCase().includes(q) ||
        log.action.toLowerCase().includes(q) ||
        log.actor_name.toLowerCase().includes(q) ||
        log.entity_type.toLowerCase().includes(q)
      );
    });
  }, [logs, categoryFilter, roleFilter, searchQuery]);

  if (!perms.canViewAuditLogs) {
    return (
      <RoleRestrictedNotice
        language={language}
        activeRole={activeRole}
        featureName={isHi ? 'ऑडिट लॉग्स (Audit Logs)' : 'Audit Logs'}
        onGoToPos={onGoToPos}
      />
    );
  }

  if (logs === undefined) {
    return <div className="h-80 animate-pulse rounded-2xl border border-slate-200 bg-white" />;
  }

  const handleExportCsv = () => {
    exportReportCsv({
      title: 'Immutable Audit Logs Timeline',
      subtitle: `${filteredLogs.length} entries`,
      fileNameBase: `stocksmart-audit-logs-${new Date().toISOString().slice(0, 10)}`,
      businessName,
      columns: [
        {key: 'created_at', label: 'Timestamp'},
        {key: 'actor_name', label: 'Actor'},
        {key: 'actor_role', label: 'Role'},
        {key: 'action', label: 'Action'},
        {key: 'entity_type', label: 'Entity'},
        {key: 'summary', label: 'Summary'},
      ],
      rows: filteredLogs.map((l) => ({
        created_at: new Date(l.created_at).toLocaleString(),
        actor_name: l.actor_name,
        actor_role: l.actor_role.toUpperCase(),
        action: l.action,
        entity_type: l.entity_type,
        summary: l.summary,
      })),
    });
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h2 className="font-display text-2xl font-bold tracking-tight text-[#0F172A]">
            {isHi ? 'अपरिवर्तनीय ऑडिट लॉग्स (Audit Timeline)' : 'Audit Logs Viewer (Read-Only)'}
          </h2>
          <p className="mt-1 text-sm text-slate-600">
            {isHi
              ? 'बिक्री, स्टॉक एडजस्टमेंट, ग्राहक रिटर्न, मूल्य बदलाव और रोल परिवर्तन की संपूर्ण टाइमलाइन।'
              : 'Tamper-proof read-only timeline of sales, stock adjustments, returns, price edits, purchases, and role changes.'}
          </p>
        </div>

        <div className="flex items-center gap-2">
          <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#10B981]">
            <Lock className="h-3.5 w-3.5" />
            Read-Only · Delete Blocked
          </span>
          <button
            type="button"
            onClick={handleExportCsv}
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-bold text-[#0F172A] hover:bg-slate-50 whitespace-nowrap"
          >
            <Download className="h-4 w-4 text-[#2563EB]" />
            <span>Export CSV</span>
          </button>
        </div>
      </div>

      {/* Filters */}
      <section className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4">
        <div className="flex flex-wrap items-center gap-3">
          <div className="relative min-w-[220px] flex-1">
            <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={
                isHi ? 'कार्रवाई, स्टाफ या सारांश खोजें…' : 'Search action, actor, or summary…'
              }
              className="min-h-[40px] w-full rounded-xl border border-slate-200 bg-slate-50/70 py-1.5 pr-3 pl-9 text-xs text-[#0F172A] focus:border-[#2563EB] focus:bg-white focus:outline-none"
            />
          </div>

          <select
            value={roleFilter}
            onChange={(e) => setRoleFilter(e.target.value)}
            className="min-h-[40px] rounded-xl border border-slate-200 bg-white px-3 text-xs font-semibold text-[#0F172A]"
          >
            <option value="ALL">All Roles</option>
            <option value="owner">Owner</option>
            <option value="manager">Manager</option>
            <option value="staff">Staff</option>
            <option value="cashier">Cashier</option>
          </select>
        </div>

        <div className="flex flex-wrap gap-1.5">
          {(
            [
              {id: 'ALL', label: 'All Activity'},
              {id: 'sales', label: 'Sales'},
              {id: 'stock', label: 'Stock Adjustments'},
              {id: 'returns', label: 'Returns'},
              {id: 'products', label: 'Price / Product Edits'},
              {id: 'purchases', label: 'Purchases'},
              {id: 'expenses', label: 'Expenses'},
              {id: 'team', label: 'Role Changes'},
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setCategoryFilter(tab.id)}
              className={`min-h-[34px] rounded-lg px-3 py-1 text-xs font-semibold transition-colors ${
                categoryFilter === tab.id
                  ? 'bg-[#0F172A] text-white'
                  : 'bg-slate-100 text-slate-600 hover:text-[#0F172A]'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </section>

      {/* Immutable Timeline */}
      <section className="rounded-2xl border border-slate-200 bg-white">
        <div className="flex items-center justify-between border-b border-slate-100 px-5 py-3.5">
          <div className="flex items-center gap-2 text-xs font-semibold text-slate-600">
            <ShieldCheck className="h-4 w-4 text-[#10B981]" />
            <span>Chronological Audit Trail</span>
          </div>
          <span className="font-mono text-xs text-slate-500 tabular-nums">
            {filteredLogs.length} / {logs.length} events
          </span>
        </div>

        {filteredLogs.length === 0 ? (
          <div className="px-6 py-10 text-center text-xs text-slate-500">
            No audit logs match the selected filters.
          </div>
        ) : (
          <ul className="divide-y divide-slate-100">
            {filteredLogs.map((log) => (
              <li
                key={log.log_id}
                className="flex flex-wrap items-start justify-between gap-3 px-5 py-3.5 hover:bg-slate-50/60"
              >
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-x-2">
                    <span className="font-mono text-xs font-bold text-[#2563EB]">
                      {log.action}
                    </span>
                    <span className="text-xs font-semibold text-[#0F172A]">{log.actor_name}</span>
                    <span className="font-mono text-[11px] uppercase text-slate-500">
                      ({log.actor_role})
                    </span>
                  </div>
                  <p className="mt-1 text-xs text-slate-700">{log.summary}</p>
                </div>

                <div className="shrink-0 text-right font-mono text-[11px] text-slate-500 tabular-nums">
                  <div>{new Date(log.created_at).toLocaleDateString('en-IN')}</div>
                  <div>
                    {new Date(log.created_at).toLocaleTimeString([], {
                      hour: '2-digit',
                      minute: '2-digit',
                    })}
                  </div>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
};
