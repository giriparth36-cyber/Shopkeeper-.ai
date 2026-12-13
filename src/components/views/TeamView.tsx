import React, {useState} from 'react';
import {useLiveQuery} from 'dexie-react-hooks';
import {
  AlertCircle,
  CheckCircle2,
  Shield,
  ShieldCheck,
  Trash2,
  UserPlus,
  Users,
} from 'lucide-react';
import {offlineDb, type TeamMemberRecord, type TeamRole} from '../../db/offlineDb';
import type {Language} from '../../i18n';
import {
  getRoleLabel,
  getRolePermissions,
  inviteOrUpdateTeamMember,
  removeTeamMember,
  updateTeamMemberRole,
} from '../../lib/rbac';

interface TeamViewProps {
  language: Language;
  activeBusinessId: string;
  actorName: string;
  actorEmail: string | null;
  activeRole: TeamRole;
  cloudRoleLocked: boolean;
  onChangeLocalTerminalRole: (role: TeamRole) => void;
}

const PERMISSION_MATRIX: Array<{
  capability: string;
  owner: boolean;
  manager: boolean;
  staff: boolean;
}> = [
  {capability: 'POS Billing, Barcode Scan & Loose Items', owner: true, manager: true, staff: true},
  {capability: 'View Stock Quantities & Selling Prices', owner: true, manager: true, staff: true},
  {capability: 'Customer Khata Billing & Settlements', owner: true, manager: true, staff: true},
  {capability: 'View Net Profit, Margin % & Charts', owner: true, manager: true, staff: false},
  {capability: 'Edit Purchase Prices & Cost Margins', owner: true, manager: true, staff: false},
  {capability: 'Adjust or Delete Stock / Products', owner: true, manager: true, staff: false},
  {capability: 'Manage Expenses & Export GST Reports', owner: true, manager: true, staff: false},
  {capability: 'Edit Business Settings & Backup/Restore', owner: true, manager: true, staff: false},
  {capability: 'Assign Owner Role & Manage Team', owner: true, manager: false, staff: false},
];

export const TeamView: React.FC<TeamViewProps> = ({
  language,
  activeBusinessId,
  actorName,
  actorEmail,
  activeRole,
  cloudRoleLocked,
  onChangeLocalTerminalRole,
}) => {
  const isHi = language === 'hi';
  const perms = getRolePermissions(activeRole);

  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [role, setRole] = useState<TeamRole>('staff');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  const members = useLiveQuery(
    () => offlineDb.team_members.orderBy('invited_at').reverse().toArray(),
    [],
  );

  const showNotice = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(null), 3500);
  };

  const handleInvite = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      const saved = await inviteOrUpdateTeamMember({
        businessId: activeBusinessId,
        fullName,
        email,
        phone,
        role,
        actorName,
        actorRole: activeRole,
      });
      setFullName('');
      setEmail('');
      setPhone('');
      setRole('staff');
      showNotice(
        isHi
          ? `${saved.full_name} को ${getRoleLabel(saved.role, true)} के रूप में आमंत्रित किया गया।`
          : `Invited ${saved.full_name} (${saved.email}) as ${saved.role.toUpperCase()}.`,
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to invite team member.');
    } finally {
      setBusy(false);
    }
  };

  const handleRoleChange = async (member: TeamMemberRecord, nextRole: TeamRole) => {
    setError(null);
    try {
      await updateTeamMemberRole({
        member,
        newRole: nextRole,
        actorName,
        actorRole: activeRole,
      });
      showNotice(`Updated ${member.full_name}'s role to ${nextRole.toUpperCase()}.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not update role.');
    }
  };

  const handleRemove = async (member: TeamMemberRecord) => {
    setError(null);
    try {
      await removeTeamMember({member, actorName, actorRole: activeRole});
      showNotice(`Removed ${member.full_name} from team.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not remove member.');
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h2 className="font-display text-2xl font-bold tracking-tight text-[#0F172A]">
          {isHi ? 'टीम और रोल-आधारित एक्सेस (RBAC)' : 'Team & Role-Based Access Control (RBAC)'}
        </h2>
        <p className="mt-1 text-sm text-slate-600">
          {isHi
            ? 'स्टाफ, मैनेजर और मालिक की भूमिकाएं प्रबंधित करें — UI गार्ड और Supabase RLS दोनों स्तरों पर लागू।'
            : 'Invite staff, assign Owner / Manager / Staff roles, and enforce strict UI & Supabase RLS permissions.'}
        </p>
      </div>

      {/* Active Terminal Role Switcher (Counter Terminal Guard Test & Switching) */}
      <section className="rounded-2xl border border-blue-200 bg-blue-50/50 p-5">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <div className="flex items-center gap-2">
              <Shield className="h-4 w-4 text-[#2563EB]" />
              <h3 className="font-display text-sm font-bold text-[#0F172A]">
                {isHi ? 'इस डिवाइस पर सक्रिय भूमिका (Active Terminal Role)' : 'Active Role on This Terminal'}
              </h3>
            </div>
            <p className="mt-1 text-xs text-slate-600">
              {cloudRoleLocked
                ? isHi
                  ? 'आपका क्लाउड अकाउंट Supabase business_members से जुड़ा है — भूमिका सर्वर से सत्यापित है।'
                  : 'Authenticated cloud session active: authoritative role is enforced by Supabase business_members RLS.'
                : isHi
                  ? 'काउंटर पर स्टाफ मोड चालू करने या Role Guards जाँचने के लिए नीचे भूमिका बदलें।'
                  : 'Switch terminal mode for counter staff or verify UI Role Guards immediately (Profit, Purchase Prices, Stock Adjustments & Settings).'}
            </p>
          </div>

          <div className="flex items-center gap-1 rounded-xl bg-white p-1 border border-slate-200">
            {(['owner', 'manager', 'staff'] as const).map((r) => (
              <button
                key={r}
                type="button"
                disabled={cloudRoleLocked}
                onClick={() => onChangeLocalTerminalRole(r)}
                className={`min-h-[38px] rounded-lg px-3.5 py-1.5 text-xs font-bold capitalize transition-colors disabled:opacity-50 ${
                  activeRole === r
                    ? 'bg-[#2563EB] text-white'
                    : 'text-slate-600 hover:bg-slate-50 hover:text-[#0F172A]'
                }`}
              >
                {r}
              </button>
            ))}
          </div>
        </div>
      </section>

      {toast && (
        <div
          role="status"
          className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs font-semibold text-emerald-900"
        >
          <CheckCircle2 className="h-4 w-4 shrink-0 text-[#10B981]" />
          <span>{toast}</span>
        </div>
      )}

      {error && (
        <div
          role="alert"
          className="flex items-start gap-2 rounded-xl bg-red-50 px-4 py-2.5 text-xs font-medium text-red-800"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-600" />
          <span>{error}</span>
        </div>
      )}

      <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-12">
        {/* Invite Team Member Form (Owner/Manager only) */}
        <form
          onSubmit={(e) => void handleInvite(e)}
          className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 lg:col-span-5"
        >
          <div className="flex items-center gap-2">
            <UserPlus className="h-4 w-4 text-[#2563EB]" />
            <h3 className="font-display text-base font-bold text-[#0F172A]">
              {isHi ? 'नया टीम सदस्य जोड़ें' : 'Invite Team Member'}
            </h3>
          </div>

          {!perms.canManageTeam ? (
            <p className="rounded-xl bg-amber-50 p-3.5 text-xs font-medium text-amber-950">
              {isHi
                ? 'स्टाफ नए सदस्य नहीं जोड़ सकते। ऊपर से Owner/Manager भूमिका चुनें।'
                : 'Staff role cannot invite or modify team members. Switch to Owner or Manager to manage roles.'}
            </p>
          ) : (
            <>
              <div>
                <label className="block text-xs font-semibold text-slate-700">Full Name *</label>
                <input
                  type="text"
                  required
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder="e.g. Suresh Verma"
                  className="mt-1 min-h-[42px] w-full rounded-xl border border-slate-200 px-3 text-sm text-[#0F172A] focus:border-[#2563EB] focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700">Email *</label>
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="staff@shop.in"
                  className="mt-1 min-h-[42px] w-full rounded-xl border border-slate-200 px-3 text-sm text-[#0F172A] focus:border-[#2563EB] focus:outline-none"
                />
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="block text-xs font-semibold text-slate-700">Phone</label>
                  <input
                    type="tel"
                    maxLength={10}
                    value={phone}
                    onChange={(e) => setPhone(e.target.value.replace(/\D/g, '').slice(0, 10))}
                    placeholder="10-digit mobile"
                    className="mt-1 min-h-[42px] w-full rounded-xl border border-slate-200 px-3 font-mono text-sm text-[#0F172A] focus:border-[#2563EB] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700">Assign Role *</label>
                  <select
                    value={role}
                    onChange={(e) => setRole(e.target.value as TeamRole)}
                    className="mt-1 min-h-[42px] w-full rounded-xl border border-slate-200 bg-white px-3 text-sm font-semibold text-[#0F172A] focus:border-[#2563EB] focus:outline-none"
                  >
                    <option value="staff">Staff (POS / Scan / Stock View)</option>
                    <option value="manager">Manager (Operations & Profit)</option>
                    {perms.canAssignOwnerRole && <option value="owner">Owner (Full Admin)</option>}
                  </select>
                </div>
              </div>

              <button
                type="submit"
                disabled={busy}
                className="inline-flex min-h-[46px] w-full items-center justify-center gap-2 rounded-xl bg-[#2563EB] px-4 py-2.5 text-sm font-bold text-white hover:bg-[#1D4ED8] disabled:opacity-50"
              >
                <UserPlus className="h-4 w-4" />
                <span>{busy ? 'Inviting…' : isHi ? 'सदस्य आमंत्रित करें' : 'Invite & Assign Role'}</span>
              </button>
            </>
          )}
        </form>

        {/* Team Roster */}
        <section className="rounded-2xl border border-slate-200 bg-white p-5 lg:col-span-7">
          <div className="flex items-center justify-between pb-3">
            <h3 className="flex items-center gap-2 font-display text-base font-bold text-[#0F172A]">
              <Users className="h-4 w-4 text-[#2563EB]" />
              <span>{isHi ? 'स्टोर टीम सदस्य' : 'Store Team Members'}</span>
            </h3>
            <span className="font-mono text-xs text-slate-500 tabular-nums">
              {(members?.length ?? 0) + 1} members
            </span>
          </div>

          <ul className="divide-y divide-slate-100">
            {/* Primary Store Owner Row */}
            <li className="flex flex-wrap items-center justify-between gap-3 py-3">
              <div>
                <div className="text-sm font-bold text-[#0F172A]">{actorName}</div>
                <div className="text-xs text-slate-500">
                  {actorEmail ?? 'Primary Local Store Owner'} · Active
                </div>
              </div>
              <span className="font-mono text-xs font-bold text-[#10B981]">OWNER (PRIMARY)</span>
            </li>

            {(members ?? []).map((m) => (
              <li
                key={m.member_id}
                className="flex flex-wrap items-center justify-between gap-3 py-3"
              >
                <div className="min-w-0">
                  <div className="text-sm font-semibold text-[#0F172A]">{m.full_name}</div>
                  <div className="text-xs text-slate-500">
                    {m.email}
                    {m.phone ? ` · +91 ${m.phone}` : ''} · {m.status}
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  <select
                    disabled={!perms.canManageTeam || (m.role === 'owner' && !perms.canAssignOwnerRole)}
                    value={m.role}
                    onChange={(e) => void handleRoleChange(m, e.target.value as TeamRole)}
                    aria-label={`Role for ${m.full_name}`}
                    className="min-h-[36px] rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-semibold capitalize text-[#0F172A] disabled:bg-slate-50"
                  >
                    <option value="staff">Staff</option>
                    <option value="manager">Manager</option>
                    {perms.canAssignOwnerRole && <option value="owner">Owner</option>}
                  </select>

                  {perms.canManageTeam && m.role !== 'owner' && (
                    <button
                      type="button"
                      onClick={() => void handleRemove(m)}
                      aria-label={`Remove ${m.full_name}`}
                      className="flex h-9 w-9 items-center justify-center rounded-lg text-slate-400 hover:bg-red-50 hover:text-red-600"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  )}
                </div>
              </li>
            ))}
          </ul>
        </section>
      </div>

      {/* Role Permissions Matrix */}
      <section className="rounded-2xl border border-slate-200 bg-white">
        <div className="flex items-center gap-2 border-b border-slate-100 px-5 py-3.5">
          <ShieldCheck className="h-4 w-4 text-[#10B981]" />
          <h3 className="font-display text-sm font-bold text-[#0F172A]">
            {isHi ? 'रोल अनुमति मैट्रिक्स (UI + Supabase RLS)' : 'RBAC Permission Matrix (UI Guards + Supabase RLS)'}
          </h3>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[540px] text-left text-xs">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold text-slate-600">
                <th className="px-5 py-2.5">Capability</th>
                <th className="px-4 py-2.5 text-center">Owner</th>
                <th className="px-4 py-2.5 text-center">Manager</th>
                <th className="px-4 py-2.5 text-center">Staff</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {PERMISSION_MATRIX.map((row) => (
                <tr key={row.capability}>
                  <td className="px-5 py-2.5 font-medium text-[#0F172A]">{row.capability}</td>
                  <td className="px-4 py-2.5 text-center font-mono font-bold text-[#10B981]">
                    {row.owner ? 'Allow' : 'Block'}
                  </td>
                  <td
                    className={`px-4 py-2.5 text-center font-mono font-bold ${
                      row.manager ? 'text-[#10B981]' : 'text-red-500'
                    }`}
                  >
                    {row.manager ? 'Allow' : 'Block'}
                  </td>
                  <td
                    className={`px-4 py-2.5 text-center font-mono font-bold ${
                      row.staff ? 'text-[#10B981]' : 'text-red-500'
                    }`}
                  >
                    {row.staff ? 'Allow' : 'Block'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
};
