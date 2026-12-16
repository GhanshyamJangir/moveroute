export const JAIPUR_BOUNDS=[[26.72,75.62],[27.06,75.98]];
export const JAIPUR_CENTRE=[26.9124,75.7873];

export function inJaipur(lat,lng){
  if(lat==null||lng==null||String(lat).trim()===''||String(lng).trim()==='')return false;
  return Number(lat)>=JAIPUR_BOUNDS[0][0]&&Number(lat)<=JAIPUR_BOUNDS[1][0]&&
    Number(lng)>=JAIPUR_BOUNDS[0][1]&&Number(lng)<=JAIPUR_BOUNDS[1][1];
}
