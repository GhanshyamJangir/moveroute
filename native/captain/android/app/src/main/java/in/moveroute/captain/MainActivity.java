package in.moveroute.captain;

import android.os.Bundle;
import android.view.WindowManager;
import in.moveroute.nativebridge.PaymentActivity;

public class MainActivity extends PaymentActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(MoveRouteCaptain.class);
        super.onCreate(savedInstanceState);
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        CaptainAlerts.createChannels(this);
    }
}
