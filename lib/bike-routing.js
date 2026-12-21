// Explicitly configured, operator-controlled routing provider.
export function routingOrigin(){
 const origin=new URL(process.env.MR_ROUTING_ORIGIN||'about:blank');
 if(origin.protocol!=='https:'||origin.username||origin.password)throw Error('Configure MR_ROUTING_ORIGIN');
 return origin.origin;
}
