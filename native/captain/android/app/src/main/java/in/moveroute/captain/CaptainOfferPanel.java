package in.moveroute.captain;

import android.content.Context;
import android.graphics.Color;
import android.graphics.Typeface;
import android.graphics.drawable.GradientDrawable;
import android.view.Gravity;
import android.view.View;
import android.widget.Button;
import android.widget.LinearLayout;
import android.widget.ScrollView;
import android.widget.TextView;
import java.util.Locale;

// Shared popup layout for the lock-screen activity and over-app window.
final class CaptainOfferPanel extends LinearLayout {
    interface Response {void choose(String action);}
    private static final int INK=0xff142c40,GREEN=0xff075d43,MUTED=0xff526570,RED=0xffb42318;
    private final String id;
    private final TextView title,earnings,fare,clock,pickupDistance,tripDistance,from,to,error;
    private final Button accept,decline;
    CaptainOfferPanel(Context context,CaptainOffer offer,Response response,Runnable close){
        super(context);
        id=offer.id;
        setOrientation(VERTICAL);setPadding(dp(16),dp(14),dp(16),dp(12));
        setBackground(shape(Color.WHITE,20));
        setElevation(dp(12));
        LinearLayout top=new LinearLayout(context);top.setGravity(Gravity.CENTER_VERTICAL);
        title=label(19,INK,true);top.addView(title,new LayoutParams(0,-2,1));
        clock=label(18,GREEN,true);top.addView(clock);
        TextView x=label(23,MUTED,true);x.setText(" × ");x.setGravity(Gravity.CENTER);x.setContentDescription("Close popup");x.setOnClickListener(v->close.run());
        top.addView(x,new LayoutParams(dp(44),dp(44)));addView(top);
        earnings=label(32,GREEN,true);addView(earnings);
        addView(small("Estimated earnings"));
        fare=label(14,MUTED,false);fare.setPadding(0,dp(4),0,dp(8));addView(fare);
        LinearLayout details=new LinearLayout(context);details.setOrientation(VERTICAL);
        LinearLayout dist=new LinearLayout(context);dist.setBackground(shape(0xffedf4f0,12));dist.setPadding(dp(10),dp(10),dp(10),dp(10));
        LinearLayout left=new LinearLayout(context);left.setOrientation(VERTICAL);left.addView(small("You → Pickup"));pickupDistance=label(16,INK,true);left.addView(pickupDistance);dist.addView(left,new LayoutParams(0,-2,1));
        LinearLayout right=new LinearLayout(context);right.setOrientation(VERTICAL);right.addView(small("Pickup → Drop"));tripDistance=label(16,INK,true);right.addView(tripDistance);dist.addView(right,new LayoutParams(0,-2,1));
        details.addView(dist);
        from=address(details,"From");to=address(details,"To");
        ScrollView scroll=new ScrollView(context);scroll.setFillViewport(false);scroll.addView(details);
        addView(scroll,new LayoutParams(-1,0,1));
        LinearLayout actions=new LinearLayout(context);
        decline=button("Decline",INK,0xffedf1f3);accept=button("Swipe to accept",Color.WHITE,GREEN);
        accept.setTextSize(14);
        accept.setContentDescription("Accept ride");
        accept.setOnTouchListener(new android.view.View.OnTouchListener(){
            private float start;
            private int pointer=-1;
            @Override public boolean onTouch(android.view.View view,android.view.MotionEvent event){
                if(!view.isEnabled())return true;
                int action=event.getActionMasked();
                if(action==android.view.MotionEvent.ACTION_DOWN){
                    start=event.getX();
                    pointer=start<=view.getWidth()*.45f?event.getPointerId(0):-1;
                    return true;
                }
                if(action==android.view.MotionEvent.ACTION_CANCEL||event.getPointerCount()!=1){
                    pointer=-1;
                    view.setAlpha(1f);
                    return true;
                }
                if(event.getPointerId(0)!=pointer)return true;
                float progress=(event.getX()-start)/Math.max(1,view.getWidth());
                if(action==android.view.MotionEvent.ACTION_MOVE){
                    view.setAlpha(.7f+Math.min(.3f,Math.max(0f,progress*.5f)));
                }
                if(action==android.view.MotionEvent.ACTION_UP){
                    pointer=-1;
                    view.setAlpha(1f);
                    if(progress>=.55f&&event.getY()>=0&&event.getY()<=view.getHeight())view.performClick();
                }
                return true;
            }
        });
        LayoutParams a=new LayoutParams(0,dp(50),1);a.setMargins(0,dp(10),dp(6),0);
        LayoutParams b=new LayoutParams(0,dp(50),1);b.setMargins(dp(6),dp(10),0,0);
        actions.addView(decline,a);actions.addView(accept,b);
        decline.setOnClickListener(v->response.choose("decline"));accept.setOnClickListener(v->response.choose("accept"));addView(actions);
        error=label(13,RED,false);error.setVisibility(GONE);addView(error);
    }
    String id(){return id;}
    private TextView address(LinearLayout parent,String name){
        TextView label=small(name);label.setPadding(0,dp(12),0,dp(3));parent.addView(label);
        TextView value=label(15,INK,true);parent.addView(value);return value;
    }
    private int dp(float n){return Math.round(n*getResources().getDisplayMetrics().density);}
    private GradientDrawable shape(int color,int radius){GradientDrawable bg=new GradientDrawable();bg.setColor(color);bg.setCornerRadius(dp(radius));return bg;}
    private TextView label(int size,int color,boolean bold){
        TextView text=new TextView(getContext());text.setTextSize(size);text.setTextColor(color);
        if(bold)text.setTypeface(Typeface.DEFAULT,Typeface.BOLD);return text;
    }
    private TextView small(String value){TextView text=label(13,MUTED,false);text.setText(value);return text;}
    private Button button(String title,int textColor,int bg){
        Button button=new Button(getContext());button.setText(title);button.setTextSize(16);button.setAllCaps(false);
        button.setTextColor(textColor);button.setTypeface(Typeface.DEFAULT,Typeface.BOLD);button.setBackground(shape(bg,12));return button;
    }
    static String money(long paise){return String.format(Locale.US,paise%100==0?"₹%.0f":"₹%.2f",paise/100.0);}
    void render(CaptainOffer offer){
        title.setText("New "+offer.vehicleLabel()+" request");
        earnings.setText(money(offer.earnings));
        fare.setText((offer.prepaid?"Customer prepaid · ":"Customer fare · ")+money(offer.fare));
        long secs=(offer.remaining()+999)/1000;
        clock.setText(String.format(Locale.US,"%d:%02d",secs/60,secs%60));
        pickupDistance.setText(offer.pickupDistance);
        tripDistance.setText(String.format(Locale.US,"%.1f km",offer.distance));
        // Show the assigned ride's addresses in both opted-in popup presentations.
        // The secure unlock requirement for ride actions is unchanged.
        from.setText(offer.pickup+(offer.landmark.isEmpty()?"":"\n"+offer.landmark));
        to.setText(offer.drop);
        accept.setEnabled(!CaptainOfferSession.busy&&secs>0);
        decline.setEnabled(!CaptainOfferSession.busy&&secs>0);
        String message=CaptainOfferSession.busy?"Responding…":CaptainOfferSession.error();
        error.setText(message);error.setVisibility(message.isEmpty()?GONE:VISIBLE);
    }
}
