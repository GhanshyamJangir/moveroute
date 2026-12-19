package in.moveroute.captain;

import android.Manifest;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.media.MediaPlayer;
import android.os.Build;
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
        try {
            // The service uses the same signed-in WebView session, never JS-supplied credentials.
            ContextCompat.startForegroundService(getContext(),new Intent(getContext(),CaptainTrackingService.class));
            call.resolve();
        } catch(Exception error) { call.reject("Background location could not start."); }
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
