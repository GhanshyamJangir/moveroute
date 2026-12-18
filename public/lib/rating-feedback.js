const captainFeedback=['Polite Captain','Safe driving','Clean helmet','Clean vehicle','Vehicle number matched','Vehicle number mismatch','Helmet unavailable','Poor behaviour'];
const customerFeedback=['Polite customer','Ready at pickup','Clear directions','Delayed pickup','Poor behaviour'];

export function ratingTags(role,values){
  const allowed=role==='picker'?customerFeedback:captainFeedback;
  return Array.isArray(values)?allowed.filter(item=>values.includes(item)):[];
}

export function ratingOptions(role){
  return '<fieldset class="mr-rating-tags"><legend>What stood out?</legend>'+
    (role==='picker'?customerFeedback:captainFeedback)
      .map(item=>`<label><input type="checkbox" name="feedbackTags" value="${item}"> ${item}</label>`).join('')+
    '</fieldset>';
}
