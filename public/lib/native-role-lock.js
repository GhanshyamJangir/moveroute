/* Capacitor Android ID is scoped by app signing key/user/device. This is a best-effort
   same-phone restriction, not proof of a device's identity. Browser is not restricted. */
export async function nativeDeviceToken(){
  try{
    const cap=window.Capacitor;
    if(!cap?.isNativePlatform?.()||cap.getPlatform?.()!=='android')return null;
    const plugin=cap.Plugins?.Device;
    if(!plugin?.getId)return null;
    const result=await plugin.getId();
    const id=String(result?.identifier||'');
    if(!id||id.length>160)return null;
    return id;
  }catch{return null;}
}
