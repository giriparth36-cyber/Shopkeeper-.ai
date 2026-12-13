import {
  createClientTxId,
  enqueueSyncMutation,
  offlineDb,
  recordAuditLog,
  type TeamMemberRecord,
  type TeamRole,
} from '../db/offlineDb';
import {isCloudEnabled, supabase} from './supabase';
import {syncPendingQueue} from './syncEngine';

export interface RolePermissions {
  canViewNetProfit: boolean;
  canEditPurchasePrice: boolean;
  canEditBusinessSettings: boolean;
  canAdjustOrDeleteStock: boolean;
  canManageExpenses: boolean;
  canViewReports: boolean;
  canManageTeam: boolean;
  canAssignOwnerRole: boolean;
  canViewAuditLogs: boolean;
}

export function getRolePermissions(role: TeamRole): RolePermissions {
  switch (role) {
    case 'owner':
      return {
        canViewNetProfit: true,
        canEditPurchasePrice: true,
        canEditBusinessSettings: true,
        canAdjustOrDeleteStock: true,
        canManageExpenses: true,
        canViewReports: true,
        canManageTeam: true,
        canAssignOwnerRole: true,
        canViewAuditLogs: true,
      };
    case 'manager':
      return {
        canViewNetProfit: true,
        canEditPurchasePrice: true,
        canEditBusinessSettings: true,
        canAdjustOrDeleteStock: true,
        canManageExpenses: true,
        canViewReports: true,
        canManageTeam: true,
        canAssignOwnerRole: false,
        canViewAuditLogs: true,
      };
    case 'staff':
    default:
      return {
        canViewNetProfit: false,
        canEditPurchasePrice: false,
        canEditBusinessSettings: false,
        canAdjustOrDeleteStock: false,
        canManageExpenses: false,
        canViewReports: false,
        canManageTeam: false,
        canAssignOwnerRole: false,
        canViewAuditLogs: false,
      };
  }
}

export function getRoleLabel(role: TeamRole, isHi: boolean): string {
  switch (role) {
    case 'owner':
      return isHi ? 'मालिक (Owner)' : 'Owner';
    case 'manager':
      return isHi ? 'मैनेजर (Manager)' : 'Manager';
    case 'staff':
    default:
      return isHi ? 'स्टाफ / कैशियर (Staff)' : 'Staff';
  }
}

export async function inviteOrUpdateTeamMember(params: {
  businessId: string;
  existingId?: number;
  fullName: string;
  email: string;
  phone?: string;
  role: TeamRole;
  actorName: string;
  actorRole: TeamRole;
}): Promise<TeamMemberRecord> {
  const perms = getRolePermissions(params.actorRole);
  if (!perms.canManageTeam) {
    throw new Error('Only Owners or Managers can invite or update team roles.');
  }
  if (params.role === 'owner' && !perms.canAssignOwnerRole) {
    throw new Error('Only a Store Owner can assign the Owner role.');
  }

  const cleanName = params.fullName.trim();
  const cleanEmail = params.email.trim().toLowerCase();
  const cleanPhone = params.phone?.replace(/\D/g, '').slice(0, 10) || undefined;

  if (!cleanName) {
    throw new Error('Team member full name is required.');
  }
  if (!cleanEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
    throw new Error('Please enter a valid email address.');
  }

  const nowIso = new Date().toISOString();

  if (params.existingId !== undefined) {
    const existing = await offlineDb.team_members.get(params.existingId);
    if (!existing) throw new Error('Team member record not found.');

    const updated: TeamMemberRecord = {
      ...existing,
      full_name: cleanName,
      email: cleanEmail,
      phone: cleanPhone,
      role: params.role,
      updated_at: nowIso,
    };

    await offlineDb.team_members.update(params.existingId, updated);
    await enqueueSyncMutation({
      entity_type: 'team_members',
      action: 'update',
      payload: updated as unknown as Record<string, unknown>,
      is_demo: false,
    });
    await recordAuditLog({
      actor_name: params.actorName,
      actor_role: params.actorRole,
      action: 'ROLE_CHANGE',
      entity_type: 'team_members',
      entity_id: existing.member_id,
      summary: `Updated ${cleanName} (${cleanEmail}) role from ${existing.role.toUpperCase()} to ${params.role.toUpperCase()}`,
      is_demo: false,
    });

    if (typeof navigator !== 'undefined' && navigator.onLine) {
      void syncPendingQueue().catch(() => {});
    }
    return updated;
  }

  const duplicate = await offlineDb.team_members.where('email').equals(cleanEmail).first();
  if (duplicate) {
    throw new Error(`A team member with email ${cleanEmail} already exists.`);
  }

  const record: TeamMemberRecord = {
    member_id: createClientTxId(),
    business_id: params.businessId,
    full_name: cleanName,
    email: cleanEmail,
    phone: cleanPhone,
    role: params.role,
    status: 'invited',
    invited_at: nowIso,
    updated_at: nowIso,
    is_demo: false,
  };

  const id = await offlineDb.team_members.add(record);
  await enqueueSyncMutation({
    entity_type: 'team_members',
    action: 'create',
    payload: record as unknown as Record<string, unknown>,
    is_demo: false,
  });
  await recordAuditLog({
    actor_name: params.actorName,
    actor_role: params.actorRole,
    action: 'INVITE_MEMBER',
    entity_type: 'team_members',
    entity_id: record.member_id,
    summary: `Invited ${cleanName} (${cleanEmail}) as ${params.role.toUpperCase()}`,
    is_demo: false,
  });

  if (typeof navigator !== 'undefined' && navigator.onLine) {
    void syncPendingQueue().catch(() => {});
  }

  return {...record, id};
}

export async function updateTeamMemberRole(params: {
  member: TeamMemberRecord;
  newRole: TeamRole;
  actorName: string;
  actorRole: TeamRole;
}): Promise<void> {
  if (params.member.id === undefined) return;
  const perms = getRolePermissions(params.actorRole);
  if (!perms.canManageTeam) {
    throw new Error('Only Owners or Managers can change team roles.');
  }
  if ((params.newRole === 'owner' || params.member.role === 'owner') && !perms.canAssignOwnerRole) {
    throw new Error('Only a Store Owner can modify Owner role assignments.');
  }

  const oldRole = params.member.role;
  if (oldRole === params.newRole) return;

  await offlineDb.team_members.update(params.member.id, {
    role: params.newRole,
    updated_at: new Date().toISOString(),
  });

  await enqueueSyncMutation({
    entity_type: 'team_members',
    action: 'update',
    payload: {
      member_id: params.member.member_id,
      email: params.member.email,
      role: params.newRole,
    },
    is_demo: false,
  });

  await recordAuditLog({
    actor_name: params.actorName,
    actor_role: params.actorRole,
    action: 'ROLE_CHANGE',
    entity_type: 'team_members',
    entity_id: params.member.member_id,
    summary: `Changed ${params.member.full_name} role from ${oldRole.toUpperCase()} to ${params.newRole.toUpperCase()}`,
    is_demo: false,
  });

  if (typeof navigator !== 'undefined' && navigator.onLine) {
    void syncPendingQueue().catch(() => {});
  }
}

export async function removeTeamMember(params: {
  member: TeamMemberRecord;
  actorName: string;
  actorRole: TeamRole;
}): Promise<void> {
  if (params.member.id === undefined) return;
  const perms = getRolePermissions(params.actorRole);
  if (!perms.canManageTeam) {
    throw new Error('Only Owners or Managers can remove team members.');
  }
  if (params.member.role === 'owner') {
    throw new Error('The primary Store Owner cannot be removed.');
  }

  await offlineDb.team_members.delete(params.member.id);
  await enqueueSyncMutation({
    entity_type: 'team_members',
    action: 'delete',
    payload: {member_id: params.member.member_id, email: params.member.email},
    is_demo: false,
  });
  await recordAuditLog({
    actor_name: params.actorName,
    actor_role: params.actorRole,
    action: 'REMOVE_MEMBER',
    entity_type: 'team_members',
    entity_id: params.member.member_id,
    summary: `Removed ${params.member.full_name} (${params.member.role.toUpperCase()}) from team`,
    is_demo: false,
  });
}

/**
 * Fetches authoritative user role from Supabase business_members when cloud session is active.
 */
export async function fetchCloudMemberRole(
  businessId: string,
  userId: string,
): Promise<TeamRole | null> {
  if (!isCloudEnabled || !supabase || !businessId || !userId) return null;
  try {
    const {data, error} = await supabase
      .from('business_members')
      .select('role')
      .eq('business_id', businessId)
      .eq('user_id', userId)
      .maybeSingle();

    if (error || !data?.role) return null;
    const role = String(data.role).toLowerCase();
    if (role === 'owner' || role === 'manager' || role === 'staff') {
      return role;
    }
    return null;
  } catch {
    return null;
  }
}
