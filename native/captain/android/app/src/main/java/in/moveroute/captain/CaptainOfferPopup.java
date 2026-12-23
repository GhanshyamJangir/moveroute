package in.moveroute.captain;

import android.app.KeyguardManager;
import android.app.NotificationManager;
import android.content.Context;
import android.content.SharedPreferences;
import android.graphics.PixelFormat;
import android.os.Build;
import android.os.Handler;
import android.os.Looper;
import android.os.PowerManager;
import android.provider.Settings;
import android.view.Gravity;
import android.view.WindowManager;

// Popup defaults on; Android permission and explicit opt-out still apply. Never bypass the secure lock screen.
final class CaptainOfferPopup {
    private static final Handler MAIN=new Handler(Looper.getMainLooper());
    private static CaptainOfferPanel panel;
    private static WindowManager window;
    private static Context app;
    private static String dismissedId;
    private static boolean ticking;
    private CaptainOfferPopup(){}
    static SharedPreferences preferences(Context c){return c.getSharedPreferences("ride_popup_settings",Context.MODE_PRIVATE);}
    static boolean overlayAllowed(Context c){return preferences(c).getBoolean("overlay",true)&&Settings.canDrawOverlays(c);}
    static boolean fullScreenAllowed(Context c){
        if(!preferences(c).getBoolean("lockscreen",true))return false;
        NotificationManager manager=c.getSystemService(NotificationManager.class);
        return Build.VERSION.SDK_INT<34||(manager!=null&&manager.canUseFullScreenIntent());
    }
    static boolean locked(Context c){
        KeyguardManager manager=c.getSystemService(KeyguardManager.class);
        return manager!=null&&manager.isKeyguardLocked();
    }
    static void refresh(Context c){
        app=c.getApplicationContext();
        MAIN.post(()->{if(!ticking){ticking=true;tick.run();}});
    }
    private static final Runnable tick=new Runnable(){
        @Override public void run(){
            CaptainOffer offer=CaptainOfferSession.current;
            if(offer==null||CaptainOfferSession.get(offer.id)==null||!CaptainTrackingService.running){
                dismiss();ticking=false;return;
            }
            PowerManager power=app.getSystemService(PowerManager.class);
            boolean show=overlayAllowed(app)&&power!=null&&power.isInteractive()&&!locked(app)
                &&!MainActivity.foreground&&!CaptainOfferActivity.visible&&!offer.id.equals(dismissedId);
            if(show){
                if(panel!=null&&!offer.id.equals(panel.id()))dismiss();
                if(panel==null)display(offer);
                if(panel!=null)panel.render(offer);
            }else dismiss();
            MAIN.postDelayed(this,500);
        }
    };
    private static void display(CaptainOffer offer){
        try{
            window=app.getSystemService(WindowManager.class);
            if(window==null)return;
            float density=app.getResources().getDisplayMetrics().density;
            android.graphics.Point size=new android.graphics.Point();
            window.getDefaultDisplay().getSize(size);
            int width=Math.min((int)(440*density),size.x-(int)(24*density));
            int height=Math.min((int)(530*density),size.y-(int)(70*density));
            panel=new CaptainOfferPanel(app,offer,action->CaptainOfferSession.submit(app,offer.id,action),()->{
                dismissedId=offer.id;dismiss();
            });
            panel.render(offer);
            WindowManager.LayoutParams params=new WindowManager.LayoutParams(width,height,
                Build.VERSION.SDK_INT>=26?WindowManager.LayoutParams.TYPE_APPLICATION_OVERLAY:WindowManager.LayoutParams.TYPE_PHONE,
                WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE|WindowManager.LayoutParams.FLAG_SECURE,
                PixelFormat.TRANSLUCENT);
            params.gravity=Gravity.CENTER;
            window.addView(panel,params);
        }catch(RuntimeException ignored){dismiss();}
    }
    static void hideForRide(String id){dismissedId=id;dismiss();}
    static void dismiss(){
        if(Looper.myLooper()!=Looper.getMainLooper()){MAIN.post(CaptainOfferPopup::dismiss);return;}
        if(panel!=null&&window!=null){try{window.removeViewImmediate(panel);}catch(RuntimeException ignored){}}
        panel=null;window=null;
    }
}
