const reply=(body,status=200)=>Response.json(body,{status,headers:{'Cache-Control':'private, no-store'}});
export async function cashReport(db,user,body){
 const admin=user?.role==='admin';
 if(user?.status!=='active'||(!admin&&user?.role!=='picker'))return reply({error:'Access denied'},403);
 const scope=admin?null:user.id;
 if(body.action==='receive'){
  if(!admin)return reply({error:'Admin only'},403);
  const {captain,receipt,amount,remark}=body;
  if(!/^[a-f0-9-]{36}$/i.test(captain)||!/^MR-[A-Z0-9-]{5,50}$/.test(receipt)||!Number.isSafeInteger(amount)||amount<=0||typeof remark!=='string'||remark.length>300)return reply({error:'Invalid receipt'},422);
  try{
   await db.query('INSERT INTO ridego.cash_receipts(receipt,captain_id,admin_id,amount_paise,remark) VALUES($1,$2,$3,$4,$5)',[receipt,captain,user.id,amount,remark]);
   return reply({ok:true});
  }catch(e){
   if(e.code==='23505')return reply({error:'Receipt already recorded. Refresh history.'},409);
   if(e.code==='P0001')return reply({error:'Check the captain and remaining balance.'},409);
   throw e;
  }
 }
 if(!['day','month'].includes(body.period)||!/^20\d\d-\d\d-\d\d$/.test(body.date)||!Number.isFinite(Date.parse(body.date))||new Date(body.date).toISOString().slice(0,10)!==body.date)return reply({error:'Choose a valid date'},422);
 const params=[scope,body.period,body.date];
 const period=`WITH bounds AS (SELECT date_trunc($2::text,$3::date::timestamp) AS start_at)
 SELECT c.*, a.name,a.vehicle_no FROM ridego.cash_rides c JOIN public.accounts a ON a.id=c.captain_id CROSS JOIN bounds
 WHERE ($1::uuid IS NULL OR c.captain_id=$1) AND c.paid_at>=start_at AT TIME ZONE 'Asia/Kolkata'
 AND c.paid_at<(start_at+CASE WHEN $2='day' THEN interval '1 day' ELSE interval '1 month' END) AT TIME ZONE 'Asia/Kolkata'`;
 const {rows:rides}=await db.query(period+' ORDER BY paid_at DESC LIMIT 501',params);
 const {rows:[stats]}=await db.query('SELECT count(*) AS trips,coalesce(sum(total_paise),0) AS cash,coalesce(sum(commission_paise),0) AS fees FROM ('+period+') report',params);
 const {rows:balances}=await db.query(`SELECT a.id,a.name,a.vehicle_no,b.due_paise FROM ridego.balances b JOIN public.accounts a ON a.id=b.captain_id WHERE ($1::uuid IS NULL OR a.id=$1) AND b.due_paise>0 ORDER BY b.due_paise DESC`,[scope]);
 const {rows:history}=await db.query(`SELECT a.name,h.receipt,h.received_at,h.amount_paise FROM ridego.cash_receipts h JOIN public.accounts a ON a.id=h.captain_id WHERE ($1::uuid IS NULL OR h.captain_id=$1) ORDER BY received_at DESC LIMIT 50`,[scope]);
 const live=admin?(await db.query(`SELECT count(*) FILTER (WHERE status IN ('accepted','arrived','in_progress')) AS live,count(*) FILTER (WHERE status='searching') AS searching FROM rides WHERE vehicle_type IN ('bike','auto')`)).rows[0]:null;
 return reply({rides:rides.slice(0,500),limited:rides.length>500,stats,balances,history,live});
}
