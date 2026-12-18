// Run after `npx cap add android` / `cap sync`: copies our native files into the generated Android project
// and adds the permissions and the service to its manifest. Safe to run again.
import { cpSync, readFileSync, writeFileSync, existsSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const app = join(dirname(fileURLToPath(import.meta.url)), '..');
const pkgDir = join(app, 'android/app/src/main/java/com/jaladedev/lagostycoon');
const manifest = join(app, 'android/app/src/main/AndroidManifest.xml');
if (!existsSync(manifest)) throw new Error('android/ not found: run `npm run add` first');

mkdirSync(pkgDir, { recursive: true });
for (const f of ['LagosHostPlugin.kt', 'HostService.kt', 'MainActivity.java']) cpSync(join(app, 'native', f), join(pkgDir, f));

let xml = readFileSync(manifest, 'utf8');
const perms = ['INTERNET', 'ACCESS_NETWORK_STATE', 'ACCESS_WIFI_STATE', 'WAKE_LOCK', 'FOREGROUND_SERVICE', 'FOREGROUND_SERVICE_SPECIAL_USE', 'POST_NOTIFICATIONS', 'CAMERA'];
for (const p of perms) {
  const line = `<uses-permission android:name="android.permission.${p}" />`;
  if (!xml.includes(`android.permission.${p}"`)) xml = xml.replace('</manifest>', `    ${line}\n</manifest>`);
}
// The camera is for scanning a join QR code; the app works without one.
if (!xml.includes('android.hardware.camera')) xml = xml.replace('</manifest>', '    <uses-feature android:name="android.hardware.camera" android:required="false" />\n</manifest>');
if (!xml.includes('usesCleartextTraffic')) xml = xml.replace('<application', '<application android:usesCleartextTraffic="true"');
if (!xml.includes('.HostService')) {
  xml = xml.replace('</application>', `    <service android:name=".HostService" android:exported="false" android:foregroundServiceType="specialUse">
            <property android:name="android.app.PROPERTY_SPECIAL_USE_FGS_SUBTYPE" android:value="Hosts a local board game server for nearby players" />
        </service>
    </application>`);
}
// AdMob wants the app's id in the manifest or the app crashes at start. Google's sample id is used until ADMOB_APP_ID is set (test ads only).
const adId = process.env.ADMOB_APP_ID || 'ca-app-pub-3940256099942544~3347511713';
if (!xml.includes('com.google.android.gms.ads.APPLICATION_ID')) {
  xml = xml.replace('</application>', `    <meta-data android:name="com.google.android.gms.ads.APPLICATION_ID" android:value="${adId}" />\n    </application>`);
}
writeFileSync(manifest, xml);
console.log('native files and manifest updated');
