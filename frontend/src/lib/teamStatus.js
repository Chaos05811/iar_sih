/**
 * Team approval status — mirrors backend deriveTeamState (DRAFT/PENDING/APPROVED/REJECTED).
 * Frontend uses lowercase teamStatus + approvalState for existing squad UI.
 */

export function normalizeTeamStatus(state) {
  const s = String(state || 'DRAFT').toUpperCase();
  if (s === 'PENDING') return 'pending';
  if (s === 'APPROVED') return 'approved';
  if (s === 'REJECTED') return 'rejected';
  return 'draft';
}

/** Maps API team state to squad approval UI state (idle / waiting / approved / rejected). */
export function approvalStateFromTeamState(state) {
  const status = normalizeTeamStatus(state);
  if (status === 'pending') return 'waiting';
  if (status === 'approved') return 'approved';
  if (status === 'rejected') return 'rejected';
  return 'idle';
}

export function enrichTeamMeta(apiTeam) {
  if (!apiTeam) return { teamStatus: 'draft', approvalState: 'idle', state: 'DRAFT' };
  const state = apiTeam.state || 'DRAFT';
  return {
    state,
    teamStatus: normalizeTeamStatus(state),
    approvalState: approvalStateFromTeamState(state),
  };
}
