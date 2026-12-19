# COUNT Play Store release

The Android app ID is `com.opyostudio.count`. It targets Android API 36 and supports API 24 and up. It declares INTERNET, RECORD_AUDIO and MODIFY_AUDIO_SETTINGS. Joining voice requests microphone access. The microphone is optional.

Voice is available in Chat during private server-hosted matches. Audio travels through the server in 40 ms frames at 16 kHz mono, about 32 KB/s per speaker per listener before overhead. Budget for fan-out. Use HTTPS/WSS. Audio is neither recorded nor end-to-end encrypted. Include live voice processing in the Data safety review. Test permission refusal, speaker echo, interruptions and backgrounding on physical phones. The browser smoke test uses synthetic microphones.

The play-store folder includes five browser captures at phone dimensions, the listing icon, a larger master and the feature graphic. To regenerate, serve the built client with the game server on loopback port 2599, then run `node scripts/store.mjs` from apps/client with Chrome installed.

## 1. Cloudflare

Live at https://count-opyostudio-game.rohitkumargond129.workers.dev. This build uses one Durable Object with SQLite for statistics and reports. Matches are in memory and may end on restart or redeploy. Monitor request volume, duration and voice traffic before opening to a large audience. Avoid deployments during active matches.

From the repository root, build with `VITE_CF=1 npm run build -w @count/client` before running `wrangler deploy`. Test with `node apps/client/scripts/check-edge.mjs https://count-opyostudio-game.rohitkumargond129.workers.dev`.

## 2. Rebuild Android

Keep an encrypted backup of the existing count.p12 and password in ~/.android/count-upload. Do not regenerate the key. Increment versionCode for subsequent uploads. From apps/client run

```bash
JAVA_HOME="/Applications/Android Studio.app/Contents/jbr/Contents/Home" VITE_SERVER_URL=https://count-opyostudio-game.rohitkumargond129.workers.dev node scripts/upload-key.mjs bundle
```

Use android/app/build/outputs/bundle/release/app-release.aab for Play. The signed APK in android/app/build/outputs/apk/release is for direct testing.

## 3. Play Console checklist

- Upload the generated `feature-graphic-1024x500.png`, `icon-512.png`, and phone screenshots in COUNT-Play-Store.zip. Confirm visual parity on Android.
- Use the hosted `/privacy` URL in the Privacy Policy field and complete Data safety using the actual deployed configuration.
- Declare online player chat as user-generated content and document the app’s mute/report controls; review reported content in the Durable Object’s `reports` table. Set up operator access, review procedures and abuse enforcement before public launch. Confirm the published support contact and review the privacy policy.
- Complete Content rating, App access, ads declaration (none), and target audience based on the audience you choose. Do not mark the app as child-directed without a separate child-safety review.
- Use Play App Signing, test the signed bundle on physical phones, then start with an internal testing track.
