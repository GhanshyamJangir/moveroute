// Accept plain GPS coordinates or a full Google Maps link with an explicit pin.
// Shortened maps.app.goo.gl links need expanding in Google Maps before pasting.
export function parseDropPin(value){
  const input=String(value||'').trim();
  if(!input||input.length>2000)return null;
  const coord='(-?\\d{1,2}(?:\\.\\d{1,10})?)\\s*,\\s*(-?\\d{1,3}(?:\\.\\d{1,10})?)';
  const patterns=[
    new RegExp('^'+coord+'$'),
    new RegExp('[?&](?:q|query|destination|ll)='+coord,'i'),
    /!3d(-?\d{1,2}(?:\.\d+)?)!4d(-?\d{1,3}(?:\.\d+)?)/i,
    new RegExp('/@'+coord,'i')
  ];
  let candidate=input;
  try{candidate=decodeURIComponent(input);}catch{}
  for(const pattern of patterns){
    const match=candidate.match(pattern);
    if(!match)continue;
    const lat=Number(match[1]),lng=Number(match[2]);
    if(Number.isFinite(lat)&&Number.isFinite(lng)&&lat>=-90&&lat<=90&&lng>=-180&&lng<=180)return {lat,lng};
  }
  return null;
}
