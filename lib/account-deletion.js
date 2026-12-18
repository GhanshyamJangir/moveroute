import {withinLimit} from './auth.js';

const respond=(body,status=200)=>Response.json(body,{status,headers:{'Cache-Control':'private, no-store'}});

export async function accountDeletion(db,user,request,body){
  if(!['customer','picker'].includes(user?.role))return respond({error:'Sign in to your Customer or Captain account.'},401);
  if(body){
    if(body.confirm!==true)return respond({error:'Confirm that you want to request account deletion.'},422);
    if(!await withinLimit(db,request,'account-deletion',8,user.id))return respond({error:'Too many requests. Try again later.'},429);
    await db.query(`INSERT INTO account_deletion_requests(account_id)
      SELECT id FROM accounts WHERE id=$1 AND deleted_at IS NULL AND status<>'disabled'
      ON CONFLICT(account_id) DO NOTHING`,[user.id]);
  }
  const {rows:[entry]}=await db.query(
    'SELECT requested_at,completed_at FROM account_deletion_requests WHERE account_id=$1',[user.id]);
  return respond({requestedAt:entry?.requested_at??null,completedAt:entry?.completed_at??null},body&&entry?202:200);
}
