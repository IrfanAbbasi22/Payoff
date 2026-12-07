# Going live

This is the checklist for putting Payoff 2 (the web app with running loans and the cash book) live at **<https://irfanabbasi22.github.io/Payoff/>**. For the full detail behind each step, see [deployment.md](deployment.md). Installing on a phone is in [setup-guide.md](setup-guide.md).

## Where things stand (checked 7 December 2026)

| | Status |
| --- | --- |
| Repository | Public, so GitHub Pages works on the free plan. |
| Deploy workflow | Builds fine, but every publish fails with *"Failed to create deployment (404)… Ensure GitHub Pages has been enabled"*. **Pages is switched off.** |
| `main` branch | Still has the old Expo app (version 1.0.0). |
| `nextjs-pwa` branch | Has the web app, running loans and the cash book (version 2.0.0). It is 3 commits ahead of `main` and merges cleanly (fast-forward). |
| Google client ID | Can't be checked without signing in to GitHub. The old app read the same Actions variable, `GOOGLE_WEB_CLIENT_ID`, so if you set it up before, it is probably still there. There's no `.env.local` on this computer. |

## Steps

### 1. Turn on GitHub Pages (2 minutes)

Open [Settings → Pages](https://github.com/IrfanAbbasi22/Payoff/settings/pages). Under **Build and deployment**, set **Source** to **GitHub Actions**. This step alone fixes the failing deploys.

### 2. Check the Google sign-in (5 to 15 minutes)

Without it the app still works, but Drive sync is off.

1. Open [Settings → Secrets and variables → Actions → Variables](https://github.com/IrfanAbbasi22/Payoff/settings/variables/actions).
   - **If `GOOGLE_WEB_CLIENT_ID` is listed:** keep it. It belongs to the Google Cloud project the old app used, so the web app reads the same Drive sync file and your existing loans come across.
   - **If it's missing:** create a client ID as in [deployment.md §1](deployment.md#1-create-the-google-client-id). If the old phone app ever synced, create it **in the same Google Cloud project**, because the hidden Drive folder belongs to the project, not to the client. Then add the variable (as a variable, not a secret).
2. In the [Google Cloud console](https://console.cloud.google.com/), open that project's web client and check:
   - **Authorized JavaScript origins** includes `https://irfanabbasi22.github.io`, exactly as written, with no `/Payoff` and no trailing slash. Add `http://localhost:3000` too if you test locally.
   - **Google Auth Platform → Audience → Test users** includes every Gmail address that will sign in.

### 3. Keep a copy of your current data (2 minutes)

Before switching, make a backup from the old app if you still use it: **Settings → Back up now**. It's your safety net. The new app can restore an old backup if anything doesn't come across through Drive.

### 4. Put the new app on `main`

Either:

- **Pull request (recommended):** open [compare main…nextjs-pwa](https://github.com/IrfanAbbasi22/Payoff/compare/main...nextjs-pwa), create the pull request, wait for **CI** to pass (typecheck, lint, tests, build), then merge. Or:
- **Command line:** `git checkout main`, `git merge --ff-only nextjs-pwa`, `git push origin main`.

Merging pushes to `main`, which starts **Deploy web app** automatically.

### 5. Watch the deploy (about 3 minutes)

Open the [Actions tab](https://github.com/IrfanAbbasi22/Payoff/actions), then **Deploy web app**. Both the **build** and **deploy** jobs should turn green.

If you added or changed `GOOGLE_WEB_CLIENT_ID` after this run started, run the workflow again by hand: **Run workflow → main**.

### 6. Check the live site

Open <https://irfanabbasi22.github.io/Payoff/> and check:

- [ ] The site opens, and **Settings → About** shows version **2.0.0**.
- [ ] **Settings → Google Drive** shows **Connect Google Drive**, and connecting works with your account.
- [ ] After the first sync, your loans are there. If they aren't, use **Settings → Restore from backup** with the file from step 3.
- [ ] **Cash book** opens, and you can create Paradise Boutique and add an entry.
- [ ] Your Navi loan, re-added as **Already running**, shows 9 EMIs of ₹3,640 and a last EMI of ₹2,475 on 4 Sep 2027.

### 7. Install it on your phone

- **iPhone (Safari):** open the site, tap **Share**, then **Add to Home Screen**.
- **Android (Chrome):** open the site, then tap **Install** (or **⋮ → Add to Home screen**).

After the first visit it opens offline. When a new version is deployed, it shows a **Reload** banner.

### 8. Retire the old app

Once the web app has synced, it saves the Drive file in its newer format. From then on the old phone app says the other device has a newer version and stops syncing. That's expected. Delete the old app once you've confirmed everything is in the web app.

## After going live

- **Shipping changes:** work on a branch, open a pull request into `main`, and merge once CI is green. It deploys by itself.
- **Rolling back:** this release adds database changes (running loans, cash book). Once a phone has opened it, an older version refuses to sync with the newer data, so fix forward instead of reverting. See [deployment.md → Rolling back](deployment.md#rolling-back).
- **Workflow warnings:** GitHub warns that the Actions in the workflows use Node.js 20. They still run, so this can be fixed later by moving to newer action versions.
