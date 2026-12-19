package in.moveroute.captain;

import android.app.Activity;
import android.app.KeyguardManager;
import android.content.Intent;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.view.Gravity;
import android.view.WindowManager;
import android.widget.FrameLayout;

// System launches this non-exported activity only through the ride notification
// (full-screen intent when allowed, or the Captain tapping the notification).
public class CaptainOfferActivity extends Activity {
    static volatile boolean visible;
    private final Handler handler=new Handler(Looper.getMainLooper());
    private String rideId;
    private CaptainOfferPanel panel;
    private boolean unlockPending;
    @Override public void onCreate(Bundle state){
        super.onCreate(state);
        if(Build.VERSION.SDK_INT>=27){setShowWhenLocked(true);setTurnScreenOn(true);}
        else getWindow().addFlags(WindowManager.LayoutParams.FLAG_SHOW_WHEN_LOCKED|WindowManager.LayoutParams.FLAG_TURN_SCREEN_ON);
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_SECURE|WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        load(getIntent());
    }
    @Override protected void onNewIntent(Intent intent){super.onNewIntent(intent);setIntent(intent);load(intent);}
    private void load(Intent intent){
        handler.removeCallbacks(tick);
        rideId=intent.getStringExtra("rideId");
        CaptainOffer offer=CaptainOfferSession.get(rideId);
        if(offer==null){
            if(intent.getBooleanExtra("userOpened",false)){
                // An explicit notification tap can still open the main app
                // if Android reclaimed the process or the offer expired.
                startActivity(new Intent(this,MainActivity.class)
                    .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK|Intent.FLAG_ACTIVITY_CLEAR_TOP|Intent.FLAG_ACTIVITY_SINGLE_TOP));
            }
            finish();return;
        }
        FrameLayout root=new FrameLayout(this);root.setBackgroundColor(0xffe7ede9);
        panel=new CaptainOfferPanel(this,offer,this::choose,()->{CaptainOfferPopup.hideForRide(rideId);finish();});
        panel.render(offer,CaptainOfferPopup.locked(this));
        int margin=Math.round(12*getResources().getDisplayMetrics().density);
        int height=Math.min(Math.round(530*getResources().getDisplayMetrics().density),
            getResources().getDisplayMetrics().heightPixels-margin*4);
        FrameLayout.LayoutParams params=new FrameLayout.LayoutParams(-1,height,Gravity.CENTER);
        params.setMargins(margin,margin,margin,margin);root.addView(panel,params);
        setContentView(root);
        handler.post(tick);
    }
    private final Runnable tick=new Runnable(){
        @Override public void run(){
            CaptainOffer offer=CaptainOfferSession.get(rideId);
            if(offer==null||!CaptainTrackingService.running){finish();return;}
            panel.render(offer,CaptainOfferPopup.locked(CaptainOfferActivity.this));
            handler.postDelayed(this,350);
        }
    };
    private void choose(String action){
        if(CaptainOfferSession.get(rideId)==null){finish();return;}
        if(unlockPending)return;
        if(CaptainOfferPopup.locked(this)){
            if(Build.VERSION.SDK_INT>=26){
                KeyguardManager keyguard=getSystemService(KeyguardManager.class);
                final String requestedId=rideId;
                if(keyguard==null)return;
                unlockPending=true;
                keyguard.requestDismissKeyguard(this,new KeyguardManager.KeyguardDismissCallback(){
                    @Override public void onDismissCancelled(){unlockPending=false;}
                    @Override public void onDismissError(){unlockPending=false;}
                    @Override public void onDismissSucceeded(){
                        unlockPending=false;
                        if(requestedId.equals(rideId)&&!isFinishing()&&CaptainOfferSession.get(requestedId)!=null)
                            CaptainOfferSession.submit(CaptainOfferActivity.this,requestedId,action);
                    }
                });
            }else android.widget.Toast.makeText(this,"Unlock the phone to respond.",android.widget.Toast.LENGTH_SHORT).show();
        }else CaptainOfferSession.submit(this,rideId,action);
    }
    @Override public void onBackPressed(){CaptainOfferPopup.hideForRide(rideId);finish();}
    @Override protected void onResume(){super.onResume();visible=true;CaptainOfferPopup.dismiss();}
    @Override protected void onPause(){visible=false;super.onPause();}
    @Override protected void onDestroy(){handler.removeCallbacks(tick);super.onDestroy();}
}
