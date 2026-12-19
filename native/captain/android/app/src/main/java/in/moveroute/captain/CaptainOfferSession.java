package in.moveroute.captain;

import android.content.Context;
import android.content.Intent;
import android.app.KeyguardManager;
import android.os.Handler;
import android.os.Looper;
import org.json.JSONObject;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import javax.net.ssl.HttpsURLConnection;

// One active native offer, shared only within the app process. Actions always
// use the original server endpoint (assignment, expiry and eligibility verified there).
final class CaptainOfferSession {
    static final String ORIGIN="https://moveroute.vercel.app";
    private static final Handler MAIN=new Handler(Looper.getMainLooper());
    static volatile CaptainOffer current;
    static volatile boolean busy;
    private static volatile String resolvedId;
    private static volatile String actionError="";
    private CaptainOfferSession(){}

    static CaptainOffer get(String id){
        CaptainOffer offer=current;
        return offer!=null&&offer.id.equals(id)&&offer.remaining()>0
            &&!offer.id.equals(resolvedId)?offer:null;
    }
    static boolean same(CaptainOffer offer){
        CaptainOffer active=offer==null?null:get(offer.id);
        return active!=null&&offer.session.equals(active.session);
    }
    static String error(){return actionError;}
    static void update(Context context,CaptainOffer offer){
        if(offer.id.equals(resolvedId))return;
        CaptainOffer before=current;
        if(before!=null&&before.id.equals(offer.id)&&before.session.equals(offer.session)){
            offer.pickupDistance=before.pickupDistance;
            current=offer;
            return;
        }
        current=offer;
        actionError="";
        // Independent road lookup: never delay the popup for a map request.
        new Thread(()->{
            HttpsURLConnection c=null;
            try{
                if(!offer.session.equals(CaptainTrackingService.readSession()))return;
                c=connect("/api/ride-road-estimate?rideId="+offer.id+"&leg=pickup",offer.session);
                if(c.getResponseCode()!=200)return;
                JSONObject value=read(c);
                double distance=value.optDouble("distanceKm",Double.NaN);
                String label=!Double.isNaN(distance)&&!Double.isInfinite(distance)&&distance>=0?String.format(java.util.Locale.US,"%.1f km",distance):"Unavailable";
                CaptainOffer active=get(offer.id);
                if(active!=null&&active.session.equals(offer.session))active.pickupDistance=label;
            }catch(Exception ignored){}
            finally{if(c!=null)c.disconnect();
                CaptainOffer active=get(offer.id);
                if(active!=null&&active.session.equals(offer.session)&&"Calculating…".equals(active.pickupDistance))active.pickupDistance="Unavailable";
            }
        },"ride-popup-distance").start();
    }
    static void clear(Context context){
        current=null;actionError="";
        MAIN.post(()->CaptainOfferPopup.dismiss());
    }
    static void submit(Context context,String id,String action){
        if(Looper.myLooper()!=Looper.getMainLooper()){
            MAIN.post(()->submit(context,id,action));return;
        }
        final Context app=context.getApplicationContext();
        final CaptainOffer offer=get(id);
        if(offer==null||busy||!("accept".equals(action)||"decline".equals(action)))return;
        KeyguardManager lock=app.getSystemService(KeyguardManager.class);
        if(lock!=null&&lock.isKeyguardLocked()){actionError="Unlock to respond.";return;}
        if(!CaptainTrackingService.running){actionError="Captain is no longer online.";return;}
        busy=true;actionError="";
        new Thread(()->{
            boolean ok=false;String error="Could not respond. Try again.";
            HttpsURLConnection c=null;
            try{
                if(!same(offer)||!offer.session.equals(CaptainTrackingService.readSession()))throw new IllegalStateException();
                c=connect("/api/ride-action",offer.session);
                c.setRequestMethod("POST");c.setDoOutput(true);
                c.setRequestProperty("Origin",ORIGIN);
                c.setRequestProperty("Content-Type","application/json");
                JSONObject data=new JSONObject().put("id",offer.id).put("action",action);
                try(java.io.OutputStream out=c.getOutputStream()){out.write(data.toString().getBytes(StandardCharsets.UTF_8));}
                int status=c.getResponseCode();
                if(status>=200&&status<300)ok=read(c).optBoolean("ok",false);
                else if(status==403||status==404||status==409||status==422)error="Ride is no longer available. Open MoveRoute to refresh.";
            }catch(Exception ignored){}
            finally{if(c!=null)c.disconnect();}
            final boolean accepted=ok;final String message=error;
            MAIN.post(()->{
                busy=false;
                if(accepted){
                    resolvedId=id;
                    if(current!=null&&id.equals(current.id)){
                        clear(app);CaptainOfferAlert.clear(app);
                    }
                    if("accept".equals(action)){
                        try{if(offer.session.equals(CaptainTrackingService.readSession()))app.startActivity(new Intent(app,MainActivity.class)
                            .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK|Intent.FLAG_ACTIVITY_CLEAR_TOP|Intent.FLAG_ACTIVITY_SINGLE_TOP));}
                        catch(Exception ignored){}
                    }
                }else if(get(id)!=null)actionError=message;
            });
        },"ride-popup-action").start();
    }
    private static HttpsURLConnection connect(String path,String session)throws Exception{
        HttpsURLConnection c=(HttpsURLConnection)new URL(ORIGIN+path).openConnection();
        c.setInstanceFollowRedirects(false);c.setConnectTimeout(5000);c.setReadTimeout(7000);
        c.setRequestProperty("Cookie",session);c.setRequestProperty("Accept","application/json");
        c.setRequestProperty("Cache-Control","no-cache");
        return c;
    }
    private static JSONObject read(HttpsURLConnection c)throws Exception{
        java.io.ByteArrayOutputStream output=new java.io.ByteArrayOutputStream();
        try(java.io.InputStream in=c.getInputStream()){
            byte[] buf=new byte[2048];int n;
            while((n=in.read(buf))!=-1){if(output.size()+n>16384)throw new java.io.IOException();output.write(buf,0,n);}
        }
        return new JSONObject(output.toString("UTF-8"));
    }
}
