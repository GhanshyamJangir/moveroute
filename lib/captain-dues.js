export async function expireCaptainDues(db,id){
  return db.query(`UPDATE accounts SET captain_dues_blocked_at=now(),captain_online=false,captain_online_at=NULL
    WHERE captain_dues_blocked_at IS NULL AND captain_dues_due_at<=now() ${id?'AND id=$1':''}`,id?[id]:[]);
}

export function captainDuesPolicy(account){
  return {
    dueAt:account?.captain_dues_due_at??null,
    blockedAt:account?.captain_dues_blocked_at??null,
    locked:account?.dues_allowed===false
  };
}

export const activeCaptainWork=`(
  EXISTS(SELECT 1 FROM rides WHERE captain_id=accounts.id AND status IN ('accepted','arrived','in_progress'))
  OR EXISTS(SELECT 1 FROM parcels WHERE captain_id=accounts.id AND status IN ('accepted','picked_up','in_transit'))
)`;

export const captainDuesBlockedMessage='Pay your outstanding platform dues in full to go online again.';
