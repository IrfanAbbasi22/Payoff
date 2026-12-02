# Payoff setup guide: computer, GitHub Pages and iPhone

This guide gets Payoff running in three places:

1. **On your computer**, for testing, at `http://localhost:8081`.
2. **Live on the internet**, at `https://irfanabbasi22.github.io/Payoff/`, through GitHub Pages.
3. **On your iPhone's home screen**, as an app icon that opens the live site full screen.

Google Drive sync keeps the computer and the iPhone in step. Everything here is free.

| Part | Time | Needed for |
| --- | --- | --- |
| A. Run on your computer | 10 min | Testing before going live |
| B. Google Cloud setup | 10 min | Google Drive sync |
| C. Go live on GitHub Pages | 5 min | Using it anywhere, including the iPhone |
| D. Add to iPhone home screen | 2 min | The iPhone app |
| E. Connect sync | 1 min | Same data on every device |

You can do A on its own. B is only needed for sync, so you can go live (C) without it and add sync later.

---

## A. Run on your computer (Windows)

### A1. Install the tools (one time)

1. **Node.js 22 or newer.**
   - Download the **LTS** installer from <https://nodejs.org> and run it with the default options.
   - Payoff needs Node **22.13 or newer**. Node 18 or 20 is too old, and the page will stay blank.
   - Open a **new** PowerShell window and check the version with `node -v`. It should print `v22.x.x` or higher.
2. **Git.** Install it from <https://git-scm.com/download/win> with the default options.

### A2. Get the code and start it

In PowerShell:

```powershell
cd $HOME\Documents
git clone https://github.com/IrfanAbbasi22/Payoff.git
cd Payoff
npm install
npm run web
```

If you already cloned it earlier, get the latest version instead:

```powershell
cd $HOME\Documents\Payoff
git pull
npm install
npm run web
```

### A3. Wait for the bundle, then open it

`npm run web` starts a local server and opens your browser.

1. Watch the PowerShell window. The **first** start can take a minute while it builds the app.
2. When it's ready, PowerShell shows a line like `Web Bundled 8712ms ... (1465 modules)`.
3. Open **<http://localhost:8081>**. While the app starts, the page shows "Loading Payoff…". After that you should see the welcome screen with **Add your first loan**.

While the server is running, changes you pull from GitHub reload automatically. To stop it, press `Ctrl+C` in PowerShell.

### A4. If the page stays blank or stuck on "Loading Payoff…"

Work down this list. Most blank pages are caused by the first two.

1. **The app is still building.** Wait for the `Web Bundled` line in PowerShell, then reload the page with `Ctrl+Shift+R`.
2. **Node is too old.** Run `node -v`. If it's below 22.13, install the current LTS from nodejs.org. Then close PowerShell, open a new one, and in the Payoff folder run `Remove-Item -Recurse -Force node_modules` and then `npm install`.
3. **PowerShell shows a red error.** It names the file and line. Copy it and send it to me.
4. **The browser console shows an error.** Press `F12`, click the **Console** tab, and reload. Send me a screenshot of any red lines.
5. **A browser extension is interfering.** Developer extensions (React DevTools, Redux, LocatorJS and similar) can break pages. Open <http://localhost:8081> in an **Incognito** window (`Ctrl+Shift+N`). If it works there, disable the extensions for localhost.
6. **Old cached build.** Stop the server with `Ctrl+C`, then run `npx expo start --web --clear`.
7. **"Payoff is already open in another tab".** Only one tab can hold the data at a time. Close the other tab, then reload this one.

### A5. Optional: try it on your iPhone before going live

The phone and computer must be on the same Wi-Fi.

1. Find the computer's address by running `ipconfig` in PowerShell. Look for **IPv4 Address**, for example `192.168.1.5`.
2. In Safari on the iPhone, open `http://192.168.1.5:8081`, using your own address.
3. If Windows asks whether to allow Node.js on private networks, click **Allow**.

This copy keeps its own data, separate from the live site. Google sign-in doesn't work on this address, so use it only to look around.

### A6. Optional: test Google sign-in locally

This needs part B done first.

1. In the Payoff folder, create a file called `.env.local` with one line:

   ```
   EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID=1234-abc.apps.googleusercontent.com
   ```

   Use your own client ID from step B5. The file is git-ignored, so it won't be committed.
2. Restart `npm run web`. **Settings → Sync → Connect Google Drive** now works on `http://localhost:8081`.

---

## B. Google Cloud setup (for Drive sync)

Use the Google account whose Drive should hold the sync file.

### B1. Create the project
1. Go to <https://console.cloud.google.com/>.
2. Click the project picker at the top left, then **New project**.
3. Name it `Payoff`, click **Create**, and wait a few seconds.
4. Select **Payoff** in the project picker. Check that the top bar shows **Payoff** before you continue.

### B2. Turn on the Drive API
1. Open the menu (☰) and go to **APIs & Services → Library**.
2. Search for **Google Drive API**, open it, and click **Enable**.

### B3. Set up the sign-in screen
1. Open the menu (☰) and go to **APIs & Services → OAuth consent screen**. Newer consoles call this **Google Auth Platform**. Click **Get started**.
2. Fill in the form:
   - **App name:** `Payoff`.
   - **User support email:** your Gmail. Click **Next**.
   - **Audience:** **External**. Click **Next**.
   - **Contact information:** your Gmail. Click **Next**.
   - Tick the agreement, then click **Continue** and **Create**.

### B4. Allow only the private app folder
1. In the left menu, click **Data access**, then **Add or remove scopes**.
2. In the filter box, find and tick both:
   - `.../auth/drive.appdata` ("See, create, and delete its own configuration data in your Google Drive")
   - `.../auth/userinfo.email`
3. Click **Update**, then **Save** at the bottom of the page.

`drive.appdata` is a hidden folder only Payoff can see. Payoff can't read or list any of your other Drive files.

### B5. Add yourself as a test user
1. In the left menu, click **Audience**.
2. Under **Test users**, click **Add users** and enter your Gmail address. Click **Save**.

Leave the app in **Testing** mode. Only the test users you list can sign in, which is what you want for a personal app. You don't need Google's verification.

### B6. Create the web sign-in client
1. In the left menu, click **Clients**, then **Create client**. On older consoles: **Credentials → Create credentials → OAuth client ID**.
2. **Application type:** **Web application**. **Name:** `Payoff web`.
3. Under **Authorized JavaScript origins**, click **Add URI** twice and add:
   - `https://irfanabbasi22.github.io`, with no `/Payoff` and no trailing slash.
   - `http://localhost:8081`
4. Leave **Authorized redirect URIs** empty, and click **Create**.
5. Copy the **Client ID**. It looks like `1234-abc.apps.googleusercontent.com`. You need it in step C1.

The client ID isn't a secret, because it ships inside the web page. You don't need the client secret, so leave it alone.

For the iPhone home-screen app, this web client is all you need. The Android and iOS clients in [sync-setup.md](sync-setup.md) are only for installed phone builds.

---

## C. Go live on GitHub Pages

Open <https://github.com/IrfanAbbasi22/Payoff> and click **Settings**, the repo's own settings tab.

### C1. Add the client ID
1. In the left menu, go to **Secrets and variables → Actions**.
2. Open the **Variables** tab (not Secrets) and click **New repository variable**.
3. **Name:** `GOOGLE_WEB_CLIENT_ID`. **Value:** the client ID from B6. Click **Add variable**.

You can skip this and add it later. The site works without it, but Settings will say sync isn't set up.

### C2. Turn on Pages
1. In the left menu, click **Pages**.
2. Under **Build and deployment → Source**, choose **GitHub Actions**. There is nothing to save.

### C3. Deploy
1. Open the **Actions** tab at the top of the repo.
2. In the left list, click **Deploy web app**, then **Run workflow → Run workflow** on the `main` branch.
3. Wait about 3 minutes for both jobs, **build** and **deploy**, to turn green.
4. Open **<https://irfanabbasi22.github.io/Payoff/>**.

From now on, every merge to `main` redeploys automatically. If you add or change `GOOGLE_WEB_CLIENT_ID` later, run the workflow again by hand (step C3), because the ID is built into the page.

**If the deploy fails:**
- **"Get Pages site failed" or "Not Found":** Pages isn't on yet. Do C2, then re-run the workflow.
- **"Branch main is not allowed to deploy to github-pages":** go to **Settings → Environments → github-pages** and add `main` under deployment branches.

---

## D. Add it to your iPhone home screen

1. Open **Safari** on the iPhone. It has to be Safari, not Chrome.
2. Go to **https://irfanabbasi22.github.io/Payoff/**.
3. Tap the **Share** button (the square with an up arrow), scroll down, and tap **Add to Home Screen**.
4. Leave the name as **Payoff** and tap **Add**.

Payoff now has its own icon and opens full screen without Safari's address bar. It works offline once it has loaded.

The home-screen app keeps its **own** data, separate from Safari. Always open Payoff from the icon. Connecting sync (part E) is what brings your computer's loans onto the phone.

What's different from an installed app: there are **no EMI reminder notifications**. Everything else is the same.

---

## E. Connect sync

Do this on each device, starting with the one that already has your loans.

1. Open Payoff and go to **Settings → Sync → Connect Google Drive**.
2. Sign in with the Google account you added as a test user in B5.
3. Google warns "Google hasn't verified this app". That's expected for your own Testing-mode project. Click **Continue**.
4. Allow access to Payoff's own app data.

After the first connect, Payoff merges what's on the device with what's in Drive. Nothing is overwritten. It then syncs:
- when the app opens or comes back to the front,
- a few seconds after each change,
- when you tap **Sync now**.

On the web, Google sign-in lasts about an hour. After that, automatic sync pauses until you tap **Sync now**, which signs in again with one tap.

Full sync details: [sync-setup.md → How sync behaves](sync-setup.md#how-sync-behaves).

---

## Quick reference

| I want to… | Do this |
| --- | --- |
| Start it locally | `cd $HOME\Documents\Payoff`, then `npm run web`, then open <http://localhost:8081> |
| Get the latest code | `git pull`, then `npm install` |
| Redeploy the live site | Merge to `main`, or **Actions → Deploy web app → Run workflow** |
| Back up by hand | **Settings → Back up now** saves a JSON file |
| Move to a new phone or browser | Connect sync there, or use **Restore from backup** |
