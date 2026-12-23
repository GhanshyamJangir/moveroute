package in.moveroute.captain;

import android.Manifest;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.content.Context;
import android.media.AudioManager;
import android.net.Uri;
import android.widget.Toast;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.media.MediaPlayer;
import android.os.Build;
import android.os.Handler;
import android.os.Looper;
import com.getcapacitor.JSObject;
import android.provider.Settings;
import androidx.core.content.ContextCompat;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;

@CapacitorPlugin(name="MoveRouteCaptain", permissions={
    @Permission(alias="location", strings={Manifest.permission.ACCESS_COARSE_LOCATION,Manifest.permission.ACCESS_FINE_LOCATION})
})
public class MoveRouteCaptain extends Plugin {
    private MediaPlayer buzzer;

    @PluginMethod
    public void startTracking(PluginCall call) {
        if(ContextCompat.checkSelfPermission(getContext(),Manifest.permission.ACCESS_FINE_LOCATION)!=PackageManager.PERMISSION_GRANTED
            && ContextCompat.checkSelfPermission(getContext(),Manifest.permission.ACCESS_COARSE_LOCATION)!=PackageManager.PERMISSION_GRANTED){
            requestPermissionForAlias("location",call,"locationPermission");
            return;
        }
        launchTracking(call);
    }

    @PermissionCallback
    private void locationPermission(PluginCall call) {
        if(ContextCompat.checkSelfPermission(getContext(),Manifest.permission.ACCESS_FINE_LOCATION)!=PackageManager.PERMISSION_GRANTED
            && ContextCompat.checkSelfPermission(getContext(),Manifest.permission.ACCESS_COARSE_LOCATION)!=PackageManager.PERMISSION_GRANTED){
            call.reject("Location permission required.");return;
        }
        launchTracking(call);
    }

    private void launchTracking(PluginCall call) {
        getActivity().runOnUiThread(()->{
            if(CaptainTrackingService.running){call.resolve();return;}
            try {
                CaptainTrackingService.state="Starting";
                ContextCompat.startForegroundService(getContext(),new Intent(getContext(),CaptainTrackingService.class));
                waitForTracking(call,25);
            } catch(Exception error) { call.reject("Background location could not start. Open the app and retry."); }
        });
    }

    private void waitForTracking(PluginCall call,int attempts){
        if(CaptainTrackingService.running){call.resolve();return;}
        if(attempts<=0){call.reject(CaptainTrackingService.state);return;}
        new Handler(Looper.getMainLooper()).postDelayed(()->waitForTracking(call,attempts-1),200);
    }

    @PluginMethod
    public void trackingStatus(PluginCall call){
        CaptainAlerts.createChannels(getContext());
        JSObject result=new JSObject();
        result.put("alertSetupVersion",1);
        result.put("alertSetupSeen",CaptainOfferPopup.preferences(getContext()).getBoolean("alertSetupSeenV1",false));
        result.put("overlayAllowed",CaptainOfferPopup.overlayAllowed(getContext()));
        result.put("lockscreenAllowed",CaptainOfferPopup.fullScreenAllowed(getContext()));
        result.put("buzzerReady",buzzerReady());
        result.put("running",CaptainTrackingService.running);
        result.put("state",CaptainTrackingService.state);
        result.put("lastLocationSync",CaptainTrackingService.lastLocationSync);
        result.put("lastOfferCheck",CaptainTrackingService.lastOfferCheck);
        result.put("alertsAllowed",CaptainOfferAlert.permitted(getContext()));
        result.put("locationAllowed",ContextCompat.checkSelfPermission(getContext(),Manifest.permission.ACCESS_FINE_LOCATION)==PackageManager.PERMISSION_GRANTED
            ||ContextCompat.checkSelfPermission(getContext(),Manifest.permission.ACCESS_COARSE_LOCATION)==PackageManager.PERMISSION_GRANTED);
        call.resolve(result);
    }

    private boolean buzzerReady(){
        AudioManager audio=getContext().getSystemService(AudioManager.class);
        if(audio==null||audio.getStreamVolume(AudioManager.STREAM_ALARM)<=0)return false;
        if(Build.VERSION.SDK_INT>=26){
            NotificationManager manager=getContext().getSystemService(NotificationManager.class);
            NotificationChannel channel=manager==null?null:manager.getNotificationChannel(CaptainAlerts.OFFERS);
            return channel!=null&&channel.getImportance()>=NotificationManager.IMPORTANCE_HIGH
                &&channel.getSound()!=null&&channel.shouldVibrate();
        }
        return true;
    }

    @PluginMethod
    public void markRideAlertSetupSeen(PluginCall call){
        CaptainOfferPopup.preferences(getContext()).edit().putBoolean("alertSetupSeenV1",true).apply();
        call.resolve();
    }

    // First-run setup opens each required Android screen once, in the foreground.
    // Never grant a system permission or alter the device's volume/DND policy.
    @PluginMethod
    public void openRideAlertPermission(PluginCall call){
        String step=call.getString("step","");
        getActivity().runOnUiThread(()->{
            try{
                Context c=getContext();
                Uri app=Uri.parse("package:"+c.getPackageName());
                Intent intent=null;
                switch(step){
                    case "notifications":
                        if(Build.VERSION.SDK_INT>=26){
                            intent=new Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS);
                            intent.putExtra(Settings.EXTRA_APP_PACKAGE,c.getPackageName());
                        }else intent=new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS,app);
                        break;
                    case "sound":
                        AudioManager audio=c.getSystemService(AudioManager.class);
                        if(audio!=null&&audio.getStreamVolume(AudioManager.STREAM_ALARM)<=0){
                            intent=new Intent(Settings.ACTION_SOUND_SETTINGS);
                        }else if(Build.VERSION.SDK_INT>=26){
                            intent=new Intent(Settings.ACTION_CHANNEL_NOTIFICATION_SETTINGS);
                            intent.putExtra(Settings.EXTRA_APP_PACKAGE,c.getPackageName());
                            intent.putExtra(Settings.EXTRA_CHANNEL_ID,CaptainAlerts.OFFERS);
                        }else intent=new Intent(Settings.ACTION_SOUND_SETTINGS);
                        break;
                    case "overlay":
                        CaptainOfferPopup.preferences(c).edit().putBoolean("overlay",true).apply();
                        if(!Settings.canDrawOverlays(c))intent=new Intent(Settings.ACTION_MANAGE_OVERLAY_PERMISSION,app);
                        break;
                    case "lockscreen":
                        CaptainOfferPopup.preferences(c).edit().putBoolean("lockscreen",true).apply();
                        if(Build.VERSION.SDK_INT>=34&&!CaptainOfferPopup.fullScreenAllowed(c))
                            intent=new Intent(Settings.ACTION_MANAGE_APP_USE_FULL_SCREEN_INTENT,app);
                        break;
                    default:
                        call.reject("Unknown ride alert setting.");return;
                }
                if(intent!=null){
                    String explanation;
                    switch(step){
                        case "notifications": explanation="Allow ride notifications to go Online.";break;
                        case "sound": explanation="Enable ride alert sound and vibration.";break;
                        case "overlay": explanation="Allow display over apps for incoming ride popups.";break;
                        default: explanation="Allow full-screen alerts for lock-screen ride popups.";break;
                    }
                    Toast.makeText(c,explanation,Toast.LENGTH_LONG).show();
                    getActivity().startActivity(intent);
                }
                JSObject result=new JSObject();
                result.put("opened",intent!=null);
                call.resolve(result);
            }catch(Exception error){call.reject("Open Android settings to review this permission.");}
        });
    }

    @PluginMethod
    public void showRideAlertWarning(PluginCall call){
        String step=call.getString("step","");
        String label;
        switch(step){
            case "notifications": label="Ride notifications";break;
            case "sound": label="Ride buzzer or vibration";break;
            case "overlay": label="Popup over other apps";break;
            case "lockscreen": label="Lock screen popup";break;
            default: call.reject("Unknown ride alert setting.");return;
        }
        getActivity().runOnUiThread(()->{
            Toast.makeText(getContext(),label+" needs attention. Check MoveRoute Captain in Android settings.",Toast.LENGTH_LONG).show();
            call.resolve();
        });
    }

    @PluginMethod
    public void stopTracking(PluginCall call) {
        getContext().stopService(new Intent(getContext(),CaptainTrackingService.class));
        call.resolve();
    }

    @PluginMethod
    public void openAlertSettings(PluginCall call) {
        try {
            CaptainAlerts.createChannels(getContext());
            Intent intent;
            if(Build.VERSION.SDK_INT>=26){
                intent=new Intent(Settings.ACTION_CHANNEL_NOTIFICATION_SETTINGS);
                intent.putExtra(Settings.EXTRA_APP_PACKAGE,getContext().getPackageName());
                intent.putExtra(Settings.EXTRA_CHANNEL_ID,CaptainAlerts.OFFERS);
            }else{
                intent=new Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS);
                intent.putExtra(Settings.EXTRA_APP_PACKAGE,getContext().getPackageName());
            }
            getActivity().startActivity(intent);
            call.resolve();
        }catch(Exception error){call.reject("Open Android notification settings.");}
    }

    @PluginMethod
    public void openPopupSettings(PluginCall call){
        getActivity().runOnUiThread(()->{
            try{
                android.content.SharedPreferences prefs=CaptainOfferPopup.preferences(getContext());
                new android.app.AlertDialog.Builder(getActivity())
                    .setTitle("Ride popup settings")
                    .setItems(new String[]{
                        "Over other apps · "+(CaptainOfferPopup.overlayAllowed(getContext())?"ON":"OFF"),
                        "Lock screen · "+(CaptainOfferPopup.fullScreenAllowed(getContext())?"ON":"OFF"),
                        "Turn off ride popups"
                    },(dialog,which)->{
                        try{
                            android.net.Uri app=android.net.Uri.parse("package:"+getContext().getPackageName());
                            if(which==0){
                                prefs.edit().putBoolean("overlay",true).apply();
                                if(!Settings.canDrawOverlays(getContext()))getActivity().startActivity(new Intent(Settings.ACTION_MANAGE_OVERLAY_PERMISSION,app));
                            }else if(which==1){
                                prefs.edit().putBoolean("lockscreen",true).apply();
                                if(Build.VERSION.SDK_INT>=34&&!CaptainOfferPopup.fullScreenAllowed(getContext()))
                                    getActivity().startActivity(new Intent(Settings.ACTION_MANAGE_APP_USE_FULL_SCREEN_INTENT,app));
                            }else{
                                prefs.edit().putBoolean("overlay",false).putBoolean("lockscreen",false).apply();
                                CaptainOfferPopup.dismiss();
                            }
                        }catch(Exception error){android.widget.Toast.makeText(getContext(),"Open Android app settings to allow ride popups.",android.widget.Toast.LENGTH_LONG).show();}
                    }).setNegativeButton("Close",null).show();
                call.resolve();
            }catch(Exception error){call.reject("Could not open ride popup settings.");}
        });
    }

    @PluginMethod
    public void ringOffer(PluginCall call) {
        getActivity().runOnUiThread(()->{
            try {
                if(buzzer!=null&&buzzer.isPlaying()){call.resolve();return;}
                releaseBuzzer();
                // Alarm audio follows the alarm volume; never change device sound settings.
                buzzer=MediaPlayer.create(getContext(),R.raw.ride_buzzer,CaptainAlerts.alarmAudio(),
                    android.media.AudioManager.AUDIO_SESSION_ID_GENERATE);
                if(buzzer!=null){
                    buzzer.setOnCompletionListener(player->releaseBuzzer());
                    buzzer.setOnErrorListener((player,what,extra)->{releaseBuzzer();return true;});
                    buzzer.start();
                }
                call.resolve();
            }catch(Exception error){releaseBuzzer();call.reject("Ride buzzer unavailable.");}
        });
    }

    @PluginMethod
    public void stopOffer(PluginCall call) {
        getActivity().runOnUiThread(()->{releaseBuzzer();call.resolve();});
    }

    private void releaseBuzzer(){
        if(buzzer!=null){buzzer.release();buzzer=null;}
    }

    @Override
    protected void handleOnPause(){
        releaseBuzzer();
        super.handleOnPause();
    }
}
