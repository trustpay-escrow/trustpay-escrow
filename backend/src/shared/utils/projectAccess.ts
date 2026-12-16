import { supabase } from '../../config/supabase.js';
import { logger } from './logger.js';

export interface ProjectParticipantsInfo {
  project: any;
  clientAddress?: string;
  freelancerAddress?: string;
  arbiterAddress?: string;
  participantAddresses: string[];
}

export type ProjectRole = 'client' | 'freelancer' | 'arbiter';

const BASE_PROJECT_COLUMNS = 'id, title, client_id, freelancer_id, arbiter_id';

/** Case-insensitive Stellar address comparison that treats missing values as non-matching. */
export function sameAddress(a?: string | null, b?: string | null): boolean {
  if (!a || !b) return false;
  return a.trim().toUpperCase() === b.trim().toUpperCase();
}

/**
 * Resolves the participants (client, freelancer, arbiter) for a given project ID.
 * `extraColumns` lets callers pull additional project fields (e.g. status, project_id_onchain)
 * in the same query so authorization and state checks read one consistent row.
 */
export async function getProjectParticipants(
  projectId: string,
  extraColumns: string[] = []
): Promise<ProjectParticipantsInfo | null> {
  const columns = [BASE_PROJECT_COLUMNS, ...extraColumns].join(', ');
  const { data: project, error: pError } = await supabase
    .from('projects')
    .select(columns)
    .eq('id', projectId)
    .maybeSingle();

  if (pError || !project) {
    return null;
  }

  const proj = project as any;
  const userIds = [proj.client_id, proj.freelancer_id, proj.arbiter_id].filter(Boolean);
  let clientAddress: string | undefined;
  let freelancerAddress: string | undefined;
  let arbiterAddress: string | undefined;
  const participantAddresses: string[] = [];

  if (userIds.length > 0) {
    const { data: users, error: uError } = await supabase
      .from('users')
      .select('id, stellar_address')
      .in('id', userIds);

    if (!uError && users) {
      const userMap = new Map(users.map((u: any) => [u.id, u.stellar_address]));
      clientAddress = proj.client_id ? userMap.get(proj.client_id) : undefined;
      freelancerAddress = proj.freelancer_id ? userMap.get(proj.freelancer_id) : undefined;
      arbiterAddress = proj.arbiter_id ? userMap.get(proj.arbiter_id) : undefined;

      if (clientAddress) participantAddresses.push(clientAddress.toUpperCase());
      if (freelancerAddress) participantAddresses.push(freelancerAddress.toUpperCase());
      if (arbiterAddress) participantAddresses.push(arbiterAddress.toUpperCase());
    }
  }

  return {
    project: proj,
    clientAddress,
    freelancerAddress,
    arbiterAddress,
    participantAddresses,
  };
}

/** Returns every project role the address holds (a wallet may in theory hold more than one). */
export function getProjectRoles(userAddress: string, participants: ProjectParticipantsInfo): ProjectRole[] {
  const roles: ProjectRole[] = [];
  if (sameAddress(userAddress, participants.clientAddress)) roles.push('client');
  if (sameAddress(userAddress, participants.freelancerAddress)) roles.push('freelancer');
  if (sameAddress(userAddress, participants.arbiterAddress)) roles.push('arbiter');
  return roles;
}

/** Platform-wide arbiters/admins (from the JWT role claim) may read any project. */
export function isPlatformArbiter(userRole?: string): boolean {
  return userRole === 'arbiter' || userRole === 'admin';
}

export function isUserAuthorizedForProject(
  userAddress: string,
  userRole: string | undefined,
  participants: ProjectParticipantsInfo
): boolean {
  if (participants.participantAddresses.includes(userAddress.toUpperCase())) {
    return true;
  }
  return isPlatformArbiter(userRole);
}

/**
 * Structured audit trail for rejected write attempts. Emitted at warn level with a stable
 * `audit` tag so log pipelines can alert on repeated IDOR / RBAC probing.
 */
export function auditDenied(event: {
  action: string;
  actor?: string;
  resource: string;
  resourceId: string;
  reason: string;
  details?: Record<string, unknown>;
}): void {
  logger.warn(`[AUDIT] Denied ${event.action} on ${event.resource} ${event.resourceId} by ${event.actor || 'unknown'}: ${event.reason}`, {
    audit: true,
    ...event,
  });
}
