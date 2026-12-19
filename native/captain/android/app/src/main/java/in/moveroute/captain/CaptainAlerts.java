package in.moveroute.captain;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.content.Context;
import android.media.AudioAttributes;
import android.net.Uri;
import android.os.Build;

final class CaptainAlerts {
    static final String OFFERS = "moveroute-ride-offers-v2";
    static final String TRACKING = "moveroute-captain-location-v2";

    static AudioAttributes alarmAudio() {
        return new AudioAttributes.Builder()
            .setUsage(AudioAttributes.USAGE_ALARM)
            .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION).build();
    }

    static void createChannels(Context context) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return;
        NotificationManager manager = context.getSystemService(NotificationManager.class);
        if (manager == null) return;
        NotificationChannel offers = new NotificationChannel(OFFERS, "Incoming ride buzzer",
            NotificationManager.IMPORTANCE_HIGH);
        offers.setDescription("Incoming ride requests while Captain is online");
        offers.setLockscreenVisibility(Notification.VISIBILITY_PUBLIC);
        offers.enableVibration(true);
        offers.setVibrationPattern(new long[] {0, 300, 150, 300, 150, 400});
        offers.setSound(Uri.parse("android.resource://" + context.getPackageName() + "/raw/ride_buzzer"), alarmAudio());
        manager.createNotificationChannel(offers);

        NotificationChannel tracking = new NotificationChannel(TRACKING, "Online location sharing",
            NotificationManager.IMPORTANCE_LOW);
        tracking.setDescription("MoveRoute shares your location until you go offline.");
        tracking.setSound(null, null);
        tracking.enableVibration(false);
        manager.createNotificationChannel(tracking);
    }
}
