import {readFileSync,writeFileSync,existsSync} from 'node:fs';
import {resolve} from 'node:path';
const target=resolve(process.cwd(),'public/lib/rides.js');
if(!existsSync(target))throw new Error('Run this script from the MoveRoute project root (public/lib/rides.js missing).');
let src=readFileSync(target,'utf8');
const marker='MR_ADMIN_PRICING_EDIT_STABLE_V2';
if(src.includes(marker)){console.log('Admin pricing stability fix already installed.');process.exit(0);}
const found=(needle)=>src.includes(needle);
const refreshGuard="    if((role==='customer'&&bookingPending)||actionPending||upiDialog?.open)return;";
const pollGuard="    if(busy||actionPending||document.hidden||root.hidden||!root.isConnected)return;";
if(!found(refreshGuard)||!found(pollGuard)||!found("if(b.dataset.rideTab){adminTab=b.dataset.rideTab;await refresh();return;}")||!found("if(form.matches('.ride-settings-form')){"))throw new Error('Different rides.js version. No files changed. Please share current public/lib/rides.js.');
// Prevent background polls from replacing Admin's input elements while editing.
src=src.replace(refreshGuard,refreshGuard+"\n    // "+marker+"\n    // Pricing is an editor, not a live feed: only manual refresh or save may redraw it.\n    if(role==='admin'&&adminTab==='pricing'&&!adminPriceRefreshRequested)return;");
src=src.replace("  let adminTab='requests';","  let adminTab='requests';\n  let adminPriceRefreshRequested=false;");
// During admin settings, skip entire background polling (dispatch+UI), not merely focused text fields.
src=src.replace(pollGuard,pollGuard+"\n    if(role==='admin'&&adminTab==='pricing')return;");
// Manual refresh is allowed, even when pricing tab active.
src=src.replace("if(b.matches('.ride-refresh')){customerDraft=null;await poll();return;}","if(b.matches('.ride-refresh')){customerDraft=null;adminPriceRefreshRequested=true;try{await refresh();}finally{adminPriceRefreshRequested=false;}return;}");
// Clicking tabs explicitly requests a refresh, not a background poll.
src=src.replace("if(b.dataset.rideTab){adminTab=b.dataset.rideTab;await refresh();return;}","if(b.dataset.rideTab){adminTab=b.dataset.rideTab;adminPriceRefreshRequested=true;try{await refresh();}finally{adminPriceRefreshRequested=false;}return;}");
// Save settings, then do one explicit refresh with saved values; never discard on failure.
const saveNeedle="        notice.textContent='Ride settings saved.';\n        await refresh();";
if(!found(saveNeedle))throw new Error('Different pricing-save implementation. No files changed.');
src=src.replace(saveNeedle,"        notice.textContent='Ride settings saved.';\n        adminPriceRefreshRequested=true;\n        try{await refresh();}finally{adminPriceRefreshRequested=false;}");
// Avoid other parallel requests during the transition: any queued background poll checks on enter.
writeFileSync(target,src);
console.log('OK: Admin Pricing & Dispatch form no longer refreshes every 5 seconds. Save + manual Refresh still work.');
