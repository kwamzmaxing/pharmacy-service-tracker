// The KASA.Rx iPhone app: the same web app, packaged with Capacitor. Built and uploaded to TestFlight by
// .github/workflows/ios.yml. Google and Apple sign-in use the iPhone's own sign-in screens (the plugin
// below), then hand the result to the Firebase web SDK, so accounts are the same as on kasarx.co.uk.
import type { CapacitorConfig } from "@capacitor/cli"

const config: CapacitorConfig = {
  appId: "uk.co.kasarx.web",
  appName: "KASA.Rx",
  webDir: "dist",
  ios: { contentInset: "never", backgroundColor: "#171721", scheme: "KASA.Rx", allowsLinkPreview: false },
  plugins: {
    FirebaseAuthentication: { skipNativeAuth: true, providers: ["google.com", "apple.com"] },
    // App notifications still show (banner, badge, sound) while the app is open
    FirebaseMessaging: { presentationOptions: ["alert", "badge", "sound"] },
  },
}
export default config
