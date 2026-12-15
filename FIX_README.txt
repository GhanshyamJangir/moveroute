MoveRoute Captain ride pickup code + buzzer + email update

Only updated files:
  public/lib/rides.js
  lib/ride-api.js

Changes:
- Wrong pickup code now shows a visible, persistent in-form error.
- Pickup-code field remains usable while entering the 6 digits; 5-second polling no longer replaces the focused field.
- Wrong code clears only the code input (not ride state) and lets Captain retry. Backend retains wrong-attempt limit.
- Sound alerts repeat every ~12 seconds for outstanding offers while Captain panel is active and sound is enabled.
- Existing offer, accept, completed and cancelled email notifications are retained.
- A Captain who cancels an accepted ride also receives confirmation, even if that ride is reassigned.

IMPORTANT LIMITATION:
Browsers cannot force audible alerts through Android Silent/DND, closed app, disabled tab or no sound permission. Android-native implementation and user-granted notification settings are required; even native apps cannot promise overriding Silent/DND on all devices.

Deployment:
Expand-Archive -LiteralPath "$env:USERPROFILE\Downloads\MoveRoute_Captain_Code_Sound_Email_Fix.zip" -DestinationPath . -Force
git add public/lib/rides.js lib/ride-api.js
git commit -m "Improve ride pickup code errors alerts and Captain emails"
git push origin main

No database migration required.

Email delivery requires Gmail configuration and verified actual delivery. Remember Vercel Ready does not guarantee email delivery.
