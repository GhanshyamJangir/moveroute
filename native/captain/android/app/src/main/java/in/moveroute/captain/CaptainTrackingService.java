package in.moveroute.captain;

import android.Manifest;
import android.app.Notification;
import android.app.KeyguardManager;
import android.os.PowerManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.location.Location;
import android.location.LocationListener;
import android.location.LocationManager;
import android.os.Build;
import android.os.Bundle;
import android.os.IBinder;
import android.os.Looper;
import android.webkit.CookieManager;
import androidx.core.app.NotificationCompat;
import androidx.core.content.ContextCompat;
import org.json.JSONObject;
import java.net.URL;
import javax.net.ssl.HttpsURLConnection;
import java.nio.charset.StandardCharsets;
import java.util.concurrent.Executors;
import java.util.concurrent.ScheduledExecutorService;
import java.util.concurrent.TimeUnit;
import java.util.regex.Pattern;
import java.util.regex.Matcher;

// Runs independently of the WebView and keeps the existing authenticated GPS
// endpoint fresh. No location is collected until the Captain goes online.
public class CaptainTrackingService extends Service implements LocationListener {
    private static final String ORIGIN="https://moveroute.vercel.app";
    private static final int NOTIFICATION_ID=29015;
    private volatile Location latest;
    private volatile boolean stopped;
    static volatile boolean running;
    static volatile long lastLocationSync;
    static volatile long lastOfferCheck;
    static volatile String state="Not running";
    private String alertedRide,popupAlertedRide;
    private long localOfferUntil;
    // Only the upload worker reads/writes this value. GPS callbacks update latest.
    private long lastUploadedMeasuredAt;
    private static final Pattern RIDE_ID=Pattern.compile("^RD-[A-F0-9]{16}$");
    private LocationManager locations;
    private ScheduledExecutorService worker;
    private String sessionCookie;
    private static final Pattern SESSION=Pattern.compile("(?:^|;\\s*)(moveroute_session=[a-f0-9]{64})(?:;|$)");

    static String readSession(){
        String cookie=CookieManager.getInstance().getCookie(ORIGIN+"/picker");
        if(cookie==null)return null;
        Matcher match=SESSION.matcher(cookie);
        return match.find()?match.group(1):null;
    }

    @Override
    public int onStartCommand(Intent intent,int flags,int startId){
        if(worker!=null)return START_NOT_STICKY;
        state="Starting";
        lastLocationSync=0;
        lastOfferCheck=0;
        CaptainAlerts.createChannels(this);
        Intent open=new Intent(this,MainActivity.class).addFlags(Intent.FLAG_ACTIVITY_CLEAR_TOP|Intent.FLAG_ACTIVITY_SINGLE_TOP);
        PendingIntent tap=PendingIntent.getActivity(this,0,open,PendingIntent.FLAG_UPDATE_CURRENT|PendingIntent.FLAG_IMMUTABLE);
        Notification notification=new NotificationCompat.Builder(this,CaptainAlerts.TRACKING)
            .setSmallIcon(android.R.drawable.ic_menu_mylocation)
            .setContentTitle("MoveRoute Captain")
            .setContentText("Online · sharing live location")
            .setOngoing(true).setOnlyAlertOnce(true).setSilent(true)
            .setContentIntent(tap).setVisibility(NotificationCompat.VISIBILITY_PRIVATE).build();
        try{
            if(Build.VERSION.SDK_INT>=29)startForeground(NOTIFICATION_ID,notification,android.content.pm.ServiceInfo.FOREGROUND_SERVICE_TYPE_LOCATION);
            else startForeground(NOTIFICATION_ID,notification);
            sessionCookie=readSession();
            if(sessionCookie==null){state="Sign in again: session unavailable";stopSelf();return START_NOT_STICKY;}
            boolean fine=ContextCompat.checkSelfPermission(this,Manifest.permission.ACCESS_FINE_LOCATION)==PackageManager.PERMISSION_GRANTED;
            boolean coarse=ContextCompat.checkSelfPermission(this,Manifest.permission.ACCESS_COARSE_LOCATION)==PackageManager.PERMISSION_GRANTED;
            if(!fine&&!coarse){state="Allow location permission";stopSelf();return START_NOT_STICKY;}
            locations=(LocationManager)getSystemService(Context.LOCATION_SERVICE);
            if(locations==null){state="Location services unavailable";stopSelf();return START_NOT_STICKY;}
            boolean subscribed=false;
            for(String provider:new String[]{LocationManager.GPS_PROVIDER,LocationManager.NETWORK_PROVIDER}){
                if(provider.equals(LocationManager.GPS_PROVIDER)&&!fine)continue;
                try{
                    if(!locations.getAllProviders().contains(provider))continue;
                    locations.requestLocationUpdates(provider,4000L,0f,this,Looper.getMainLooper());
                    subscribed=true;
                    Location initial=locations.getLastKnownLocation(provider);
                    if(initial!=null)onLocationChanged(initial);
                }catch(SecurityException|IllegalArgumentException ignored){}
            }
            if(!subscribed){state="Enable location services";stopSelf();return START_NOT_STICKY;}
            worker=Executors.newScheduledThreadPool(2);
            running=true;
            state="Waiting for fresh GPS";
            worker.scheduleWithFixedDelay(this::upload,0,6,TimeUnit.SECONDS);
            worker.scheduleWithFixedDelay(this::pollOffer,0,6,TimeUnit.SECONDS);
        }catch(Exception error){state="Android could not start background tracking";stopSelf();}
        return START_NOT_STICKY;
    }

    @Override
    public void onLocationChanged(Location location){
        if(location==null||(location.hasAccuracy()&&location.getAccuracy()>65f))return;
        Location previous=latest;
        if(previous==null||location.getTime()>=previous.getTime()){
            // Prefer a recent precise fix over a much less accurate network fix.
            if(previous==null||location.getTime()-previous.getTime()>15000
                ||location.getAccuracy()<=previous.getAccuracy()*1.5f)latest=new Location(location);
        }
    }

    @Override public void onProviderEnabled(String provider){}
    @Override public void onProviderDisabled(String provider){}
    @Override public void onStatusChanged(String provider,int status,Bundle extras){}

    private void upload(){
        if(stopped)return;
        if(!sessionStillValid())return;
        Location point=latest;
        if(point==null)return;
        long now=System.currentTimeMillis(),measured=point.getTime();
        // Never extend availability from a stale GPS fix.
        if(measured<now-30000||measured>now+5000){state="Waiting for fresh GPS";return;}
        if(measured<=lastUploadedMeasuredAt)return;
        HttpsURLConnection connection=null;
        try{
            JSONObject body=new JSONObject();
            body.put("action","location");
            body.put("lat",point.getLatitude());body.put("lng",point.getLongitude());
            body.put("accuracy",point.hasAccuracy()?point.getAccuracy():JSONObject.NULL);
            body.put("measuredAt",measured);
            connection=(HttpsURLConnection)new URL(ORIGIN+"/api/parcel-presence").openConnection();
            connection.setInstanceFollowRedirects(false);
            connection.setConnectTimeout(7000);connection.setReadTimeout(7000);
            connection.setRequestMethod("POST");connection.setDoOutput(true);
            connection.setRequestProperty("Origin",ORIGIN);
            connection.setRequestProperty("Cookie",sessionCookie);
            connection.setRequestProperty("Content-Type","application/json");
            byte[] bytes=body.toString().getBytes(StandardCharsets.UTF_8);
            if(stopped)return;
            try(java.io.OutputStream out=connection.getOutputStream()){out.write(bytes);}
            int status=connection.getResponseCode();
            if(status==401||status==403||status==409){state="Offline or session expired";stopSelf();}
            else if(status>=200&&status<300){lastUploadedMeasuredAt=measured;lastLocationSync=System.currentTimeMillis();state="Online location synced";}
            else state="Location sync returned HTTP "+status;
        }catch(Exception ignored){
            state="Waiting for network";
            // Transient network failure: retry with the next fresh fix; never log credentials.
        }finally{if(connection!=null)connection.disconnect();}
    }

    private boolean sessionStillValid(){
        if(stopped)return false;
        try{
            // Never keep sharing after the local signed-in session changes.
            if(!sessionCookie.equals(readSession())){
                state="Account changed";stopSelf();return false;
            }
            return true;
        }catch(Exception error){return false;}
    }

    private boolean activityVisible(){
        PowerManager power=getSystemService(PowerManager.class);
        KeyguardManager keyguard=getSystemService(KeyguardManager.class);
        return MainActivity.foreground&&power!=null&&power.isInteractive()
            &&(keyguard==null||!keyguard.isKeyguardLocked());
    }

    private void pollOffer(){
        if(!sessionStillValid())return;
        // WebView already polls while visible. Check separately on the lock
        // screen or while another app is open. FCM remains the fast path.
        if(activityVisible()){CaptainOfferPopup.dismiss();return;}
        if(localOfferUntil>0&&android.os.SystemClock.elapsedRealtime()>=localOfferUntil){
            CaptainOfferAlert.clear(this);CaptainOfferSession.clear(this);localOfferUntil=0;
        }
        HttpsURLConnection connection=null;
        try{
            connection=(HttpsURLConnection)new URL(ORIGIN+"/api/ride-focus?nativeOffer=1").openConnection();
            connection.setInstanceFollowRedirects(false);
            connection.setConnectTimeout(4000);connection.setReadTimeout(4000);
            connection.setRequestMethod("GET");
            connection.setRequestProperty("Cookie",sessionCookie);
            connection.setRequestProperty("Accept","application/json");
            connection.setRequestProperty("Cache-Control","no-cache");
            long started=android.os.SystemClock.elapsedRealtime();
            int code=connection.getResponseCode();
            if(code==401||code==403){state="Session expired";stopSelf();return;}
            if(code!=200)return;
            java.io.ByteArrayOutputStream output=new java.io.ByteArrayOutputStream();
            try(java.io.InputStream in=connection.getInputStream()){
                byte[] chunk=new byte[2048];int n;
                while((n=in.read(chunk))!=-1){
                    if(output.size()+n>16384)return;
                    output.write(chunk,0,n);
                }
            }
            JSONObject info=new JSONObject(output.toString("UTF-8"));
            lastOfferCheck=System.currentTimeMillis();
            JSONObject ride=info.optJSONObject("ride");
            long remaining=info.optLong("offerRemainingMs",0)-(android.os.SystemClock.elapsedRealtime()-started);
            if(stopped||!sessionStillValid())return;
            if(ride==null||!"offered".equals(ride.optString("status"))||remaining<=0){
                if(alertedRide!=null||CaptainOfferAlert.alreadyShowing(this))CaptainOfferAlert.clear(this);
                CaptainOfferSession.clear(this);alertedRide=null;popupAlertedRide=null;localOfferUntil=0;return;
            }
            String id=ride.optString("id");
            if(!RIDE_ID.matcher(id).matches())return;
            if(activityVisible())return;
            CaptainOffer offer=CaptainOffer.parse(info.optJSONObject("nativeOffer"),id,remaining,sessionCookie);
            if(offer!=null){
                CaptainOfferSession.update(this,offer);
                CaptainOfferPopup.refresh(this);
                if(CaptainOfferSession.get(id)==null)return;
                // Replace a plain Firebase notification even if it already arrived.
                // The independently authenticated offer now supports the popup.
                if(!id.equals(alertedRide)||!id.equals(popupAlertedRide)){
                    if(CaptainOfferAlert.show(this,remaining,offer)){
                        alertedRide=id;popupAlertedRide=id;
                        localOfferUntil=android.os.SystemClock.elapsedRealtime()+remaining;
                    }
                }
                return;
            }
            CaptainOfferSession.clear(this);
            if(id.equals(alertedRide))return;
            if(alertedRide==null&&CaptainOfferAlert.alreadyShowing(this)){
                // Firebase already posted the same active offer.
                alertedRide=id;localOfferUntil=android.os.SystemClock.elapsedRealtime()+remaining;return;
            }
            if(CaptainOfferAlert.show(this,remaining)){
                alertedRide=id;localOfferUntil=android.os.SystemClock.elapsedRealtime()+remaining;
            }
        }catch(Exception ignored){/* Offline/temporary API issue: retry. */}
        finally{if(connection!=null)connection.disconnect();}
    }

    @Override public IBinder onBind(Intent intent){return null;}
    @Override public void onDestroy(){
        stopped=true;running=false;
        if("Online location synced".equals(state)||"Waiting for fresh GPS".equals(state))state="Not running";
        CaptainOfferAlert.clear(this);
        CaptainOfferSession.clear(this);
        if(worker!=null){worker.shutdownNow();worker=null;}
        if(locations!=null){try{locations.removeUpdates(this);}catch(Exception ignored){}}
        super.onDestroy();
    }
}
