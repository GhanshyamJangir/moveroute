# MoveRoute Captain Android native wrapper

This Capacitor Android wrapper loads the deployed HTTPS MoveRoute captain app.

Requirements: Node.js, Android Studio, Android SDK, Java 17+.

```powershell
cd native/captain
npm install
npx cap add android
npx cap sync android
npx cap open android
```

Build a signed release in Android Studio only after configuring signing keys, policies, icons, release version and real-device QA.

The `@capacitor/geolocation` and `@capacitor/push-notifications` Android plugins are included as native dependencies. The current website uses browser geolocation while the app is in the foreground; it does NOT yet start an Android background location foreground service or register/send FCM push notifications. Those require Java/Kotlin service code, Firebase credentials, user permission UX, battery-optimization testing and a backend push token/delivery service. Keep location permission foreground-only until background tracking is implemented and tested.

This config uses a remote HTTPS app URL, so the installed APK needs an internet connection. Google Play policy compliance and native WebView behavior require review before release.
