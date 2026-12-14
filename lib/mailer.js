const brand=process.env.APP_BRAND_NAME||'MoveRoute';
const fromAddress=process.env.NOTIFY_FROM_EMAIL||'';
const resendKey=process.env.RESEND_API_KEY||'';
const publicBaseUrl=(process.env.PUBLIC_BASE_URL||process.env.NEXT_PUBLIC_APP_URL||'').replace(/\/$/,'');

function enabled(){return Boolean(fromAddress&&resendKey);}
function asArray(value){return Array.isArray(value)?value:[value];}
function uniqueEmails(values){
  const seen=new Set();
  return values.flatMap(asArray).map(v=>String(v||'').trim().toLowerCase()).filter(v=>v&&v.includes('@')&&!seen.has(v)&&(seen.add(v),true));
}
function escapeHtml(value){
  return String(value??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
}
function renderHtml(lines,actionLabel,actionUrl){
  return `<!doctype html><html><body style="font-family:Arial,sans-serif;line-height:1.5;color:#102a43;background:#f8fafc;padding:24px;">
  <div style="max-width:640px;margin:0 auto;background:#ffffff;border-radius:16px;padding:24px;border:1px solid #e2e8f0;">
    <h2 style="margin-top:0;color:#102a43;">${escapeHtml(brand)}</h2>
    ${lines.map(line=>`<p style="margin:0 0 12px;">${escapeHtml(line)}</p>`).join('')}
    ${actionUrl?`<p style="margin-top:20px;"><a href="${escapeHtml(actionUrl)}" style="display:inline-block;padding:12px 18px;border-radius:10px;background:#0f172a;color:#fff;text-decoration:none;">${escapeHtml(actionLabel||'Open')}</a></p>`:''}
  </div></body></html>`;
}
function renderText(lines,actionLabel,actionUrl){
  return [...lines, actionUrl?`${actionLabel||'Open'}: ${actionUrl}`:''].filter(Boolean).join('\n');
}
export async function sendEmail({to,subject,lines=[],actionLabel='',actionPath=''}){
  const recipients=uniqueEmails(to);
  if(!recipients.length||!enabled())return false;
  const actionUrl=actionPath?(actionPath.startsWith('http')?actionPath:(publicBaseUrl?publicBaseUrl+actionPath:'')):'';
  try{
    const response=await fetch('https://api.resend.com/emails',{
      method:'POST',
      headers:{'Authorization':`Bearer ${resendKey}`,'Content-Type':'application/json'},
      body:JSON.stringify({
        from:fromAddress,
        to:recipients,
        subject,
        html:renderHtml(lines,actionLabel,actionUrl),
        text:renderText(lines,actionLabel,actionUrl)
      })
    });
    return response.ok;
  }catch{return false;}
}
export async function sendToAdmins(db,{subject,lines=[],actionPath=''}){
  const {rows}=await db.query("SELECT email FROM accounts WHERE role='admin' AND status='active' AND email<>''");
  const emails=rows.map(row=>row.email);
  if(process.env.ADMIN_NOTIFICATION_EMAIL)emails.push(...process.env.ADMIN_NOTIFICATION_EMAIL.split(',').map(v=>v.trim()).filter(Boolean));
  return sendEmail({to:emails,subject,lines,actionPath,actionLabel:'Open panel'});
}
export async function sendToAccountIds(db,ids,{subject,lines=[],actionPath=''}){
  const clean=[...new Set(ids.filter(Boolean))];
  if(!clean.length)return false;
  const {rows}=await db.query('SELECT email FROM accounts WHERE id = ANY($1::uuid[]) AND email<>\'\'',[clean]);
  return sendEmail({to:rows.map(row=>row.email),subject,lines,actionPath,actionLabel:'Open panel'});
}
export function emailConfigHint(){
  return 'Set RESEND_API_KEY, NOTIFY_FROM_EMAIL and PUBLIC_BASE_URL to enable transactional email notifications.';
}
