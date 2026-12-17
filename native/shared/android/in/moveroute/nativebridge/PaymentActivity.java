package in.moveroute.nativebridge;

import android.os.Bundle;
import com.getcapacitor.BridgeActivity;
import com.getcapacitor.PluginHandle;
import com.razorpay.PaymentData;
import com.razorpay.PaymentResultWithDataListener;

public class PaymentActivity extends BridgeActivity implements PaymentResultWithDataListener {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(MoveRoutePayment.class);
        super.onCreate(savedInstanceState);
    }

    private MoveRoutePayment payment() {
        PluginHandle plugin = getBridge() == null ? null : getBridge().getPlugin("MoveRoutePayment");
        return plugin == null ? null : (MoveRoutePayment) plugin.getInstance();
    }

    @Override
    public void onPaymentSuccess(String paymentId, PaymentData paymentData) {
        MoveRoutePayment provider = payment();
        if (provider != null) provider.success(paymentId, paymentData);
    }

    @Override
    public void onPaymentError(int code, String response, PaymentData paymentData) {
        MoveRoutePayment provider = payment();
        if (provider != null) provider.failure(code);
    }
}
