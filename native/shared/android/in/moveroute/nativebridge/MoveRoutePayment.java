package in.moveroute.nativebridge;

import android.net.Uri;
import androidx.webkit.WebViewFeature;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.razorpay.Checkout;
import com.razorpay.PaymentData;
import org.json.JSONObject;

@CapacitorPlugin(name = "MoveRoutePayment")
public class MoveRoutePayment extends Plugin {
    private PluginCall pending;

    @PluginMethod
    public void open(PluginCall call) {
        getActivity().runOnUiThread(() -> {
            if (!WebViewFeature.isFeatureSupported(WebViewFeature.WEB_MESSAGE_LISTENER)) {
                call.reject("Update Android System WebView to open secure in-app payments.");
                return;
            }
            String url = getBridge().getWebView().getUrl();
            Uri page = Uri.parse(url == null ? "" : url);
            if (!"https".equals(page.getScheme()) || !"moveroute.vercel.app".equals(page.getEncodedAuthority())) {
                call.reject("MoveRoute checkout is available on the MoveRoute app site.");
                return;
            }
            if (pending != null) {
                call.reject("A payment is already open.");
                return;
            }
            String key = call.getString("key", "");
            String order = call.getString("order_id", "");
            Integer amount = call.getInt("amount");
            if (!key.matches("rzp_(test|live)_[A-Za-z0-9]+") || !order.matches("order_[A-Za-z0-9]+")
                || amount == null || amount < 100 || amount > 100000000) {
                call.reject("Invalid payment order.");
                return;
            }
            pending = call;
            try {
                JSONObject options = new JSONObject(call.getData().toString());
                options.remove("key");
                options.put("currency", "INR");
                Checkout checkout = new Checkout();
                checkout.setKeyID(key);
                checkout.open(getActivity(), options);
            } catch (Exception exception) {
                pending = null;
                call.reject("Could not open UPI checkout.");
            }
        });
    }

    public void success(String paymentId, PaymentData paymentData) {
        PluginCall call = pending;
        pending = null;
        if (call == null) return;
        if (paymentData == null) {
            call.resolve(new JSObject().put("pending", true));
            return;
        }
        JSObject result = new JSObject();
        result.put("razorpay_payment_id", paymentId);
        result.put("razorpay_order_id", paymentData.getOrderId());
        result.put("razorpay_signature", paymentData.getSignature());
        call.resolve(result);
    }

    public void failure(int code) {
        PluginCall call = pending;
        pending = null;
        if (call == null) return;
        JSObject result = new JSObject();
        result.put(code == Checkout.PAYMENT_CANCELED ? "cancelled" : "failed", true);
        call.resolve(result);
    }
}
