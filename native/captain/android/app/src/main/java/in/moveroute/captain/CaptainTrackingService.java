package in.moveroute.captain;

import android.Manifest;
import android.app.Notification;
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
    private LocationManager locations;
    private ScheduledExecutorService worker;
    private String sessionCookie;
    private static final Pattern SESSION=Pattern.compile("(?:^|;\\s*)(moveroute_session=[a-f0-9]{64})(?:;|$)");

    private String readSession(){
        String cookie=CookieManager.getInstance().getCookie(ORIGIN+"/picker");
        if(cookie==null)return null;
        Matcher match=SESSION.matcher(cookie);
        return match.find()?match.group(1):null;
    }

    @Override
    public int onStartCommand(Intent intent,int flags,int startId){
        if(worker!=null)return START_NOT_STICKY;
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
            if(sessionCookie==null){stopSelf();return START_NOT_STICKY;}
            boolean fine=ContextCompat.checkSelfPermission(this,Manifest.permission.ACCESS_FINE_LOCATION)==PackageManager.PERMISSION_GRANTED;
            boolean coarse=ContextCompat.checkSelfPermission(this,Manifest.permission.ACCESS_COARSE_LOCATION)==PackageManager.PERMISSION_GRANTED;
            if(!fine&&!coarse){stopSelf();return START_NOT_STICKY;}
            locations=(LocationManager)getSystemService(Context.LOCATION_SERVICE);
            if(locations==null){stopSelf();return START_NOT_STICKY;}
            boolean subscribed=false;
            for(String provider:new String[]{LocationManager.GPS_PROVIDER,LocationManager.NETWORK_PROVIDER}){
                if(provider.equals(LocationManager.GPS_PROVIDER)&&!fine)continue;
                try{
                    if(!locations.getAllProviders().contains(provider))continue;
                    locations.requestLocationUpdates(provider,10000L,0f,this,Looper.getMainLooper());
                    subscribed=true;
                    Location initial=locations.getLastKnownLocation(provider);
                    if(initial!=null)onLocationChanged(initial);
                }catch(SecurityException|IllegalArgumentException ignored){}
            }
            if(!subscribed){stopSelf();return START_NOT_STICKY;}
            worker=Executors.newSingleThreadScheduledExecutor();
            worker.scheduleWithFixedDelay(this::upload,0,15,TimeUnit.SECONDS);
        }catch(Exception error){stopSelf();}
        return START_NOT_STICKY;
    }

    @Override
    public void onLocationChanged(Location location){
        if(location==null)return;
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
        try{if(!sessionCookie.equals(readSession())){stopSelf();return;}}catch(Exception error){stopSelf();return;}
        Location point=latest;
        if(point==null)return;
        long now=System.currentTimeMillis(),measured=point.getTime();
        // Never extend availability from a stale GPS fix.
        if(measured<now-30000||measured>now+5000)return;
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
            if(status==401||status==403||status==409){stopSelf();}
        }catch(Exception ignored){
            // Transient network failure: retry with the next fresh fix; never log credentials.
        }finally{if(connection!=null)connection.disconnect();}
    }

    @Override public IBinder onBind(Intent intent){return null;}
    @Override public void onDestroy(){
        stopped=true;
        if(worker!=null){worker.shutdownNow();worker=null;}
        if(locations!=null){try{locations.removeUpdates(this);}catch(Exception ignored){}}
        super.onDestroy();
    }
}
