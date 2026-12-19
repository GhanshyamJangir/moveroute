package in.moveroute.captain;

import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.media.AudioManager;
import android.net.Uri;
import android.os.Build;
import android.service.notification.StatusBarNotification;
import androidx.core.app.NotificationCompat;
import androidx.core.app.NotificationManagerCompat;

// Local high-priority alert for an authenticated, still-valid assigned ride.
final class CaptainOfferAlert {
    static final String TAG="moveroute-ride-offer";
    private static final int ID=0;
    private CaptainOfferAlert(){}

    static boolean permitted(Context c){
        if(!NotificationManagerCompat.from(c).areNotificationsEnabled())return false;
        if(Build.VERSION.SDK_INT>=26){
            NotificationManager manager=c.getSystemService(NotificationManager.class);
            android.app.NotificationChannel channel=manager.getNotificationChannel(CaptainAlerts.OFFERS);
            if(channel==null||channel.getImportance()==NotificationManager.IMPORTANCE_NONE)return false;
        }
        return true;
    }

    static boolean alreadyShowing(Context c){
        NotificationManager manager=c.getSystemService(NotificationManager.class);
        if(manager==null)return false;
        for(StatusBarNotification item:manager.getActiveNotifications()){
            if(TAG.equals(item.getTag()))return true;
        }
        return false;
    }

    static boolean show(Context c,long remainingMs){return show(c,remainingMs,null);}
    static boolean show(Context c,long remainingMs,CaptainOffer offer){
        if(remainingMs<=0||!permitted(c))return false;
        try{
            Intent open=new Intent(c,MainActivity.class)
                .addFlags(Intent.FLAG_ACTIVITY_CLEAR_TOP|Intent.FLAG_ACTIVITY_SINGLE_TOP);
            if(offer!=null){
                open=new Intent(c,CaptainOfferActivity.class).putExtra("rideId",offer.id).putExtra("userOpened",true)
                    .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK|Intent.FLAG_ACTIVITY_CLEAR_TOP|Intent.FLAG_ACTIVITY_SINGLE_TOP);
            }
            PendingIntent tap=PendingIntent.getActivity(c,41001,open,
                PendingIntent.FLAG_UPDATE_CURRENT|PendingIntent.FLAG_IMMUTABLE);
            NotificationCompat.Builder builder=new NotificationCompat.Builder(c,CaptainAlerts.OFFERS)
                .setSmallIcon(android.R.drawable.ic_dialog_info)
                .setContentTitle("New MoveRoute ride")
                .setContentText(offer==null?"Tap to open your ride request.":"Tap to Accept or Decline.")
                .setContentIntent(tap)
                .setPriority(NotificationCompat.PRIORITY_HIGH)
                .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
                .setCategory(NotificationCompat.CATEGORY_EVENT)
                .setAutoCancel(true)
                .setTimeoutAfter(Math.min(remainingMs,180000L))
                .setVibrate(new long[]{0,300,150,300,150,400});
            if(offer!=null){
                builder.addAction(android.R.drawable.ic_menu_view,"Accept / Decline",tap);
                if(CaptainOfferPopup.fullScreenAllowed(c)){
                    Intent full=new Intent(c,CaptainOfferActivity.class).putExtra("rideId",offer.id)
                        .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK|Intent.FLAG_ACTIVITY_CLEAR_TOP|Intent.FLAG_ACTIVITY_SINGLE_TOP);
                    PendingIntent fullScreen=PendingIntent.getActivity(c,41002,full,PendingIntent.FLAG_UPDATE_CURRENT|PendingIntent.FLAG_IMMUTABLE);
                    builder.setFullScreenIntent(fullScreen,true);
                }
                builder.setOnlyAlertOnce(!CaptainOfferPopup.fullScreenAllowed(c));
            }
            if(Build.VERSION.SDK_INT<26){
                builder.setSound(Uri.parse("android.resource://"+c.getPackageName()+"/raw/ride_buzzer"),
                    AudioManager.STREAM_ALARM);
            }
            NotificationManager manager=c.getSystemService(NotificationManager.class);
            if(manager==null)return false;
            manager.notify(TAG,ID,builder.build());
            return true;
        }catch(SecurityException error){return false;}
    }

    static void clear(Context c){
        NotificationManager manager=c.getSystemService(NotificationManager.class);
        if(manager==null)return;
        for(StatusBarNotification item:manager.getActiveNotifications()){
            if(TAG.equals(item.getTag()))manager.cancel(item.getTag(),item.getId());
        }
    }
}
