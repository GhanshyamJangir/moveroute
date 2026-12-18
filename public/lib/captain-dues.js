const deadlineFormat=new Intl.DateTimeFormat('en-IN',{
  timeZone:'Asia/Kolkata',day:'numeric',month:'short',year:'numeric',
  hour:'numeric',minute:'2-digit',timeZoneName:'short'
});

export function captainDuesMessage(policy){
  if(policy?.locked)return 'You are offline. Pay your outstanding platform dues in full to go online again.';
  if(!policy?.dueAt)return '';
  const deadline=deadlineFormat.format(new Date(policy.dueAt));
  return `Pay your outstanding platform dues in full within 3 days. Your deadline is ${deadline}. If any dues remain after the deadline, you will automatically go offline and can go online again once the dues are paid in full.`;
}
