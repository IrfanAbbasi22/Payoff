# Payoff setup guide: computer, GitHub Pages and your phone

This guide gets Payoff running in three places:

1. **On your computer**, for testing, at `http://localhost:3000`.
2. **Live on the internet**, at `https://irfanabbasi22.github.io/Payoff/`, through GitHub Pages.
3. **On your phone's home screen** (iPhone or Android), as an app icon that opens full screen and works offline.

Google Drive sync keeps the computer and the phone in step. Everything here is free.

| Part | Time | Needed for |
| --- | --- | --- |
| A. Run on your computer | 10 min | Testing before going live |
| B. Google Cloud setup | 10 min | Google Drive sync |
| C. Go live on GitHub Pages | 5 min | Using it anywhere, including your phone |
| D. Add to your home screen | 2 min | The phone (or desktop) app |
| E. Connect sync | 1 min | Same data on every device |

You can do A on its own. B is only needed for sync, so you can go live (C) without it and add sync later.

---

## A. Run on your computer (Windows)

### A1. Install the tools (one time)

1. **Node.js 22.13 or newer.**
   - Download the **LTS** installer from <https://nodejs.org> and run it with the default options.
   - Open a **new** PowerShell window and check the version with `node -v`. It should print `v22.13.0` or higher (`v24.x.x` is fine).
2. **Git.** Install it from <https://git-scm.com/download/win> with the default options.

### A2. Get the code and start it

In PowerShell:

```powershell
cd $HOME\Documents
git clone https://github.com/IrfanAbbasi22/Payoff.git
cd Payoff
npm install
npm run dev
```

If you already cloned it earlier, get the latest version instead. The app moved from Expo to Next.js, so clear the old packages once:

```powershell
cd $HOME\Documents\Payoff
git pull
Remove-Item -Recurse -Force node_modules
npm install
npm run dev
```

### A3. Open it

1. Wait for PowerShell to print `Ready` and a `Local: http://localhost:3000` line.
2. Open **<http://localhost:3000>**. The first page takes a few seconds to compile. You should see the welcome screen with **Add your first loan**.

While the server is running, code changes reload automatically. To stop it, press `Ctrl+C` in PowerShell.

`npm run dev` is for development: it doesn't install offline support, so the browser won't offer to install it from here. To try the finished app on your computer, build it and preview it:

```powershell
npm run build
npm run preview
```

Then open <http://localhost:3000>. This is exactly what GitHub Pages serves, including **Install** and offline use.

### A4. If something goes wrong

1. **PowerShell shows a red error.** It names the file and line. Copy it and send it to me.
2. **The browser console shows an error.** Press `F12`, click the **Console** tab, and reload. Send me a screenshot of any red lines.
3. **"Port 3000 is in use"** or **"You can access the existing server at…"**. Payoff is already running in another PowerShell window. Use the address it prints, or close that window first.
4. **"Payoff is already open in another tab or window".** Only one tab can hold the data at a time. Close the other tab, then reload this one.
5. **A browser extension is interfering.** Developer extensions (React DevTools, Redux, LocatorJS and similar) can break pages. Open the page in an **Incognito** window (`Ctrl+Shift+N`). If it works there, disable the extensions for localhost.
6. **Stale build.** Stop the server with `Ctrl+C`, run `Remove-Item -Recurse -Force .next`, then `npm run dev` again.

### A5. Optional: look at it on your phone before going live

The phone and computer must be on the same Wi-Fi.

1. Run `npm run build`, then `npm run preview -- --lan`.
2. PowerShell prints an **On your network** address, for example `http://192.168.1.5:3000/`. Open it in your phone's browser.
3. If Windows asks whether to allow Node.js on private networks, click **Allow**.

This copy keeps its own data, separate from the live site. Phones only allow Google sign-in, installing and offline use on `https://` sites and `localhost`, so use this address just to look around. The live site (part C) has all of them.

### A6. Optional: test Google sign-in locally

This needs part B done first.

1. In the Payoff folder, create a file called `.env.local` with one line:

   ```
   NEXT_PUBLIC_GOOGLE_CLIENT_ID=1234-abc.apps.googleusercontent.com
   ```

   Use your own client ID from step B6. The file is git-ignored, so it won't be committed. If you have an older `.env.local` with `EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID`, rename that line.
2. Stop and restart `npm run dev`. **Settings → Google Drive → Connect Google Drive** now works on `http://localhost:3000`.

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
   - `http://localhost:3000`
4. Leave **Authorized redirect URIs** empty, and click **Create**.
5. Copy the **Client ID**. It looks like `1234-abc.apps.googleusercontent.com`. You need it in step C1.

The client ID isn't a secret, because it ships inside the web page. You don't need the client secret, so leave it alone.

**Already made this client for the old version?** Open it and add `http://localhost:3000` to the origins. The old `http://localhost:8081` entry can go. Any Android or iOS clients you made for the old phone builds are no longer used.

---

## C. Go live on GitHub Pages

Open <https://github.com/IrfanAbbasi22/Payoff> and click **Settings**, the repo's own settings tab.

### C1. Add the client ID
1. In the left menu, go to **Secrets and variables → Actions**.
2. Open the **Variables** tab (not Secrets) and click **New repository variable**.
3. **Name:** `GOOGLE_WEB_CLIENT_ID`. **Value:** the client ID from B6. Click **Add variable**.

You can skip this and add it later. The site works without it, but Settings will say Google Drive isn't set up.

### C2. Turn on Pages
1. In the left menu, click **Pages**.
2. Under **Build and deployment → Source**, choose **GitHub Actions**. There is nothing to save.

### C3. Deploy
1. Open the **Actions** tab at the top of the repo.
2. In the left list, click **Deploy web app**, then **Run workflow → Run workflow** on the `main` branch.
3. Wait about 3 minutes for both jobs, **build** and **deploy**, to turn green.
4. Open **<https://irfanabbasi22.github.io/Payoff/>**.

From now on, every merge to `main` redeploys automatically. Open copies of Payoff notice the new version and show a **Reload** banner. If you add or change `GOOGLE_WEB_CLIENT_ID` later, run the workflow again by hand (step C3), because the ID is built into the page.

**If the deploy fails:**
- **"Get Pages site failed" or "Not Found":** Pages isn't on yet. Do C2, then re-run the workflow.
- **"Branch main is not allowed to deploy to github-pages":** go to **Settings → Environments → github-pages** and add `main` under deployment branches.

---

## D. Add it to your home screen

### iPhone
1. Open **Safari** on the iPhone. It has to be Safari.
2. Go to **https://irfanabbasi22.github.io/Payoff/**.
3. Tap the **Share** button (the square with an up arrow), scroll down, and tap **Add to Home Screen**.
4. Leave the name as **Payoff** and tap **Add**.

The home-screen app keeps its **own** data, separate from Safari. Always open Payoff from the icon. Connecting sync (part E) is what brings your computer's loans onto the phone.

### Android
1. Open **Chrome** and go to **https://irfanabbasi22.github.io/Payoff/**.
2. Tap **Install** when Chrome offers it, or go to **Settings → Install app → Install Payoff** inside Payoff. You can also use Chrome's menu (⋮) → **Add to Home screen**.

### Computer (Chrome or Edge)
Click the install icon at the right end of the address bar, or **Settings → Install app → Install Payoff** inside Payoff. Payoff then opens in its own window from the Start menu.

Once installed, Payoff opens full screen without the browser's address bar and works offline after the first load.

What's different from the old phone app: there are **no EMI reminder notifications**. The calendar and dashboard still show what's due.

---

## E. Connect sync

Do this on each device, starting with the one that already has your loans.

1. Open Payoff and go to **Settings → Google Drive → Connect Google Drive**.
2. Sign in with the Google account you added as a test user in B5.
3. Google warns "Google hasn't verified this app". That's expected for your own Testing-mode project. Click **Continue**.
4. Allow access to Payoff's own app data.

### How sync behaves

- **When it runs:** when Payoff opens, when you come back to it, a few seconds after every change, and when you tap the sync status at the top of the Dashboard, Loans, Calendar or Payments page (or **Sync now** in Settings).
- **Merging:** each device keeps its own full copy. The first connect merges what's on the device with what's in Drive; nothing is overwritten.
- **Conflicts:** if the same record is edited on two devices before they sync, the later edit wins. New payments, prepayments and loans from both sides are always kept. Deletes carry over to the other device.
- **Duplicates:** if both devices recorded a payment with the same transaction reference, the first one recorded is kept.
- **Not synced:** settings like the theme and number formats stay per device.
- **Sign-in:** Google sign-in on the web lasts about an hour. After that, automatic syncs pause and the status shows **Tap to sync** (or **Not saved · Sync** if there are changes waiting). One tap signs in again. Changes made meanwhile are kept on the device and sent at the next sync.
- **Offline:** everything works offline. Changes are saved on the device and sent to Drive when you're back online.
- **Updates:** if another device has a newer version of Payoff, this one asks you to update before syncing. Reload Payoff, or tap **Reload** on the update banner.

---

## Quick reference

| I want to… | Do this |
| --- | --- |
| Start it locally | `cd $HOME\Documents\Payoff`, then `npm run dev`, then open <http://localhost:3000> |
| Try the finished build locally | `npm run build`, then `npm run preview` |
| Get the latest code | `git pull`, then `npm install` |
| Redeploy the live site | Merge to `main`, or **Actions → Deploy web app → Run workflow** |
| Back up by hand | **Settings → Back up now** saves a JSON file |
| Move to a new phone or browser | Connect sync there, or use **Restore from backup** |
