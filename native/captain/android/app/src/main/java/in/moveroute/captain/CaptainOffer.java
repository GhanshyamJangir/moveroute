package in.moveroute.captain;

import android.os.SystemClock;
import org.json.JSONObject;

// Only in-memory data from the authenticated server's current offer.
final class CaptainOffer {
    final String id,vehicle,pickup,landmark,drop,session;
    final double distance;
    final long fare,earnings,deadline;
    final boolean prepaid;
    volatile String pickupDistance="Calculating…";
    private CaptainOffer(JSONObject data,long remaining,String session){
        this.id=data.optString("id");
        this.vehicle=data.optString("vehicleType");
        this.pickup=data.optString("pickup");
        this.landmark=data.isNull("landmark")?"":data.optString("landmark");
        this.drop=data.optString("drop");
        this.distance=data.optDouble("distanceKm",Double.NaN);
        this.fare=data.optLong("farePaise",-1);
        this.earnings=data.optLong("earningsPaise",-1);
        this.prepaid=data.optBoolean("prepaid");
        this.deadline=SystemClock.elapsedRealtime()+remaining;
        this.session=session;
    }
    static CaptainOffer parse(JSONObject data,String id,long remaining,String session){
        if(data==null||remaining<=0||!id.equals(data.optString("id")))return null;
        CaptainOffer offer=new CaptainOffer(data,remaining,session);
        return offer.fare<0||offer.earnings<0||(Double.isNaN(offer.distance)||Double.isInfinite(offer.distance))
            ||offer.distance<0||offer.pickup.isEmpty()||offer.drop.isEmpty()?null:offer;
    }
    long remaining(){return Math.max(0,deadline-SystemClock.elapsedRealtime());}
    String vehicleLabel(){return "bike".equals(vehicle)?"Bike":"auto".equals(vehicle)?"Auto":"cab".equals(vehicle)?"Cab":"ride";}
}
