# Desktop app and Google Drive sync: one-time setup

You do this once. It takes about 20 minutes. Everything here is free.

1. Create a Google Cloud project with three sign-in clients (web, Android, and optionally iOS).
2. Publish the web app on GitHub Pages.
3. Build the phone app (Expo Go can't do Google sign-in).

## 1. Google Cloud project (about 10 minutes)

1. Go to <https://console.cloud.google.com/> and sign in with the Google account whose Drive you want to use.
2. Create the project:
   - Click the project picker at the top, then **New project**.
   - Name it `Payoff` and click **Create**, then select it.
3. Turn on the Drive API:
   - Go to **APIs & Services → Library**.
   - Search for **Google Drive API** and click **Enable**.
4. Set up the consent screen:
   - Go to **APIs & Services → OAuth consent screen** (on newer consoles it's called **Google Auth Platform**). Click **Get started**.
   - App name: `Payoff`. Support email: yours. Audience: **External**. Contact email: yours. Accept and click **Create**.
   - Under **Data access → Add or remove scopes**, add `.../auth/drive.appdata` and `.../auth/userinfo.email`. Save.
   - Under **Audience → Test users**, add your own Gmail address. While the app is in "Testing", only test users can sign in, which is what you want for a personal app.
5. Create the **web** client, used by the desktop browser:
   - Go to **Clients** (or **Credentials → Create credentials → OAuth client ID**).
   - Type: **Web application**. Name: `Payoff web`.
   - Under **Authorized JavaScript origins**, add:
     - `https://irfanabbasi22.github.io`
     - `http://localhost:8081` (for local testing)
   - Click **Create** and copy the **Client ID**. It looks like `1234-abc.apps.googleusercontent.com`.
6. Create the **Android** client, used by the phone app:
   - Create another client. Type: **Android**.
   - Package name: `com.irfanabbasi.payoff`.
   - SHA-1: run `npx eas-cli credentials -p android` in the project folder, then choose the preview or production profile and **Keystore**. If no keystore exists yet, do step 3 first; EAS creates one during the first build.
   - Click **Create**. Android has no client ID to copy; it is matched by package name and SHA-1.
7. Create the **iOS** client (only if you'll use an iPhone):
   - Type: **iOS**. Bundle ID: `com.irfanabbasi.payoff`.
   - Copy its Client ID.

Payoff only asks for `drive.appdata`. That is a hidden folder only this project can see. Payoff cannot read or list any of your other Drive files.

## 2. Publish the web app (about 3 minutes)

In the GitHub repo:

1. Add the client ID as a variable:
   - Go to **Settings → Secrets and variables → Actions → Variables → New repository variable**.
   - Name: `GOOGLE_WEB_CLIENT_ID`. Value: the web client ID from step 1.5.
   - It is not secret. Client IDs are public and ship inside the page.
2. Turn on Pages: go to **Settings → Pages → Build and deployment → Source: GitHub Actions**.
3. Start the first deploy:
   - Go to **Actions → Deploy web app → Run workflow**.
   - After this, every merge to `main` redeploys automatically.

The app is then live at **https://irfanabbasi22.github.io/Payoff/**.

- To install it as an app in Chrome or Edge, use the install icon in the address bar, or **⋮ → Cast, save and share → Install page as app**.
- To connect sync, open **Settings → Sync → Connect Google Drive** and sign in.
- Data is stored in that browser. It stays put across restarts, but clearing site data for the page deletes it (sync brings it back).
- Open Payoff in one tab at a time. A second tab asks you to close the first.

## 3. Phone app with sync (about 15 minutes, mostly waiting)

Expo Go doesn't include Google Sign-In, so sync needs a real install. For Android this produces an APK you install directly; no Play Store needed.

```bash
npm install -g eas-cli
eas login                       # free Expo account
eas init                        # links the project (first time only)

# Give the phone build your client IDs (same web client ID as above):
eas env:create --name EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID --value <web client id> --environment preview --visibility plaintext
# iPhone only:
eas env:create --name EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID --value <ios client id> --environment preview --visibility plaintext

eas build -p android --profile preview
```

1. When the build finishes, open the link on your phone and install the APK. Allow "install unknown apps" if Android asks.
2. If you didn't have the SHA-1 earlier, run `eas credentials -p android` now, copy the SHA-1, and finish step 1.6.
3. In the app, go to **Settings → Sync → Connect Google Drive**.

For iPhone, `eas build -p ios --profile preview` needs an Apple Developer account ($99/year) to install outside the App Store.

**Moving from Expo Go:** data in Expo Go stays in Expo Go. Before switching, do **Settings → Back up now** in Expo Go, then **Restore from backup** in the installed app (or just connect sync on the computer first and re-enter on the phone).

## How sync behaves

- **When it runs:** when the app opens, when you come back to it, a few seconds after every change, and when you tap **Sync now**.
- **Merging:** each device keeps its own full copy. The first connect merges what's on the device with what's in Drive; nothing is overwritten.
- **Conflicts:** if the same record is edited on two devices before they sync, the later edit wins. New payments, prepayments and loans from both sides are always kept. Deletes carry over to the other device.
- **Duplicates:** if both devices recorded a payment with the same transaction reference, the first one recorded is kept.
- **Not synced:** settings like theme and reminders stay per device. Reminders only fire on the phone.
- **Browser sign-in:** it lasts about an hour per session. After that, automatic syncs pause until you tap **Sync now**, which signs in again with one click.
- **Updates:** if one device has a newer app version, the older one asks you to update before syncing.
