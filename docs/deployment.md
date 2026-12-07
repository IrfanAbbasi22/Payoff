# Credentials and deployment

Payoff is a static website. A GitHub Actions workflow builds it and publishes it to GitHub Pages at `https://<owner>.github.io/<repo>/`. There's no server, so the only credential is the Google client ID for Drive sync, and that isn't secret.

In this guide, `<owner>` is the GitHub account that owns the repository and `<repo>` is its name. For this repository they are `IrfanAbbasi22` and `Payoff`, so the site is <https://irfanabbasi22.github.io/Payoff/>.

For a click-by-click walkthrough that also covers running Payoff locally and installing it on a phone, see [setup-guide.md](setup-guide.md).

## Credentials

| What | Used for | Secret? | Where it goes |
| --- | --- | --- | --- |
| GitHub account with **admin** access to the repository | Turning on Pages and adding the repository variable | Your normal GitHub login. Nothing is stored. | None |
| Google OAuth **client ID** (type: Web application) | Signing in to Google for Drive sync | No: it's built into the page, so anyone can see it | GitHub: the Actions **variable** `GOOGLE_WEB_CLIENT_ID`. On your computer: `NEXT_PUBLIC_GOOGLE_CLIENT_ID` in `.env.local` |

### What you don't need

- **No client secret, API key or service account.** Sign-in runs entirely in the browser through Google Identity Services. If Google shows you a client secret, ignore it.
- **No GitHub token or repository secrets.** The deploy workflow uses the token GitHub gives every workflow run automatically.
- **No database or server credentials.** Each person's data lives in their own browser and in one file, `payoff-sync.json`, in a hidden app folder in their own Google Drive. Payoff can't see any other Drive files.

### Without a client ID

Payoff still builds, deploys and works fully on each device. Settings says "Google Drive isn't set up for this copy of Payoff", so there's no sync. Backups to a file still work. You can add the client ID later and redeploy.

## 1. Create the Google client ID

Use the Google account that should own the project. In the [Google Cloud console](https://console.cloud.google.com/):

1. **Create a project**, for example `Payoff`, and select it.
2. **Turn on the API.** Go to **APIs & Services → Library**, search for **Google Drive API** and click **Enable**.
3. **Set up the sign-in screen.** Go to **Google Auth Platform** (older consoles call it **OAuth consent screen**) and click **Get started**. Enter the app name, a support email and contact email, and choose **External** as the audience.
4. **Add the scopes.** Under **Data access**, add only these two. They are the only permissions Payoff asks for:
   - `https://www.googleapis.com/auth/drive.appdata`: Payoff's own hidden folder in Drive
   - `https://www.googleapis.com/auth/userinfo.email`: to show which account is connected
5. **Add test users.** Under **Audience**, leave the publishing status as **Testing** and add the Gmail address of every person who will sync. You can add up to 100. Other accounts are blocked from signing in.
6. **Create the client.** Under **Clients**, click **Create client** and choose **Web application**. Under **Authorized JavaScript origins**, add:
   - `https://<owner>.github.io`, in lowercase, with no `/<repo>` path and no trailing slash
   - `http://localhost:3000`, for local testing

   Leave **Authorized redirect URIs** empty. Click **Create**, then copy the client ID. It looks like `1234-abc.apps.googleusercontent.com`.

While the app is in Testing mode, Google shows "Google hasn't verified this app" when someone signs in. That's expected; click **Continue**. Changes to the origins can take a few minutes to take effect.

## 2. Set up the GitHub repository

On GitHub, open the repository's **Settings** tab.

1. **Turn on Pages.** Go to **Pages**. Under **Build and deployment**, set **Source** to **GitHub Actions**.
2. **Add the client ID.** Go to **Secrets and variables → Actions**, open the **Variables** tab and click **New repository variable**:
   - **Name:** `GOOGLE_WEB_CLIENT_ID`
   - **Value:** the client ID from step 1

   It must be a variable, not a secret. The workflow only reads `vars.GOOGLE_WEB_CLIENT_ID`, so a secret with that name is ignored.

**Private repositories:** GitHub Pages for a private repository needs a paid plan (GitHub Pro, Team or Enterprise). On GitHub Free, the repository must be public. On Pro and Team the published site is public either way. That's fine, because the site contains no data: each visitor's loans stay in their own browser, and only your test users can sign in to sync.

## 3. Deploy

The workflow is [`.github/workflows/pages.yml`](../.github/workflows/pages.yml), named **Deploy web app** on GitHub. It runs on every push to `main`, and you can also start it by hand. It:

1. installs the packages with `npm ci`
2. builds the site with `npm run build`, setting
   - `PAYOFF_BASE_PATH=/<repo>`, so every URL starts with `/<repo>/`
   - `NEXT_PUBLIC_GOOGLE_CLIENT_ID` from the `GOOGLE_WEB_CLIENT_ID` variable
3. adds `.nojekyll`, so GitHub serves the `_next` folder
4. publishes `out/` to GitHub Pages

### First deploy

1. Open the **Actions** tab and click **Deploy web app** in the list on the left.
2. Click **Run workflow**, choose `main`, and click **Run workflow**.
3. Wait about three minutes for the **build** and **deploy** jobs to turn green.
4. Open `https://<owner>.github.io/<repo>/`.

### Shipping a change

1. Work on a branch, push it, and open a pull request into `main`.
2. The **CI** workflow ([`ci.yml`](../.github/workflows/ci.yml)) checks the pull request. It runs typecheck, lint and the tests (again on sql.js), then a build.
3. Merge the pull request. The deploy runs automatically. Copies of Payoff that are already open show a **Reload** banner when the new version arrives.

To check the GitHub Pages build on your computer first, build and preview it with the same base path (PowerShell):

```powershell
$env:PAYOFF_BASE_PATH = '/Payoff'
npm run build
npm run preview    # http://localhost:3000/Payoff/
Remove-Item Env:PAYOFF_BASE_PATH
```

### When to run the deploy by hand

- **After adding or changing `GOOGLE_WEB_CLIENT_ID`.** The ID is built into the page, so the live site only picks it up from a new build.
- **After renaming the repository.** The site moves to the new `/<repo>/` path. The Google origin doesn't change, because it doesn't include the path.

## 4. Check the live site

- The site opens at `https://<owner>.github.io/<repo>/`, and **Settings → About** shows the version from `package.json`.
- **Settings → Google Drive** shows **Connect Google Drive**. If it says Google Drive isn't set up, see Troubleshooting.
- Connecting works with a test-user account.
- The browser offers **Install**. After the first visit, the site loads offline.

## Rolling back

Revert the change on `main` (`git revert <commit>` in a pull request) and merge. That redeploys the previous code.

Take care if the change added a database migration in `src/lib/db/migrations.ts`. Devices that already opened the newer version have synced newer data, and an older Payoff refuses to sync with newer data. In that case, fix forward instead of rolling back.

## Other hosting setups

| Setup | What to change |
| --- | --- |
| Repository named `<owner>.github.io`, so the site is at the domain root | In `pages.yml`, set `PAYOFF_BASE_PATH: ''` |
| Custom domain | Add the domain under **Settings → Pages → Custom domain**, set `PAYOFF_BASE_PATH: ''` in `pages.yml`, and add `https://your-domain` to the Google client's **Authorized JavaScript origins**. A `CNAME` file isn't needed with Actions deploys. |
| A fork | The fork's owner repeats steps 1 to 3 with their own Google project, client ID and test users. Their origin is `https://<their-account>.github.io`. |
| Another static host (Netlify, Vercel, Cloudflare Pages) | Build command `npm run build`, output folder `out`. Set `NEXT_PUBLIC_GOOGLE_CLIENT_ID` in the host's environment variables, leave `PAYOFF_BASE_PATH` empty when serving from the domain root, and add the site's origin to the Google client. |

## Troubleshooting

| Problem | Fix |
| --- | --- |
| Deploy fails with "Get Pages site failed" or "Not Found" | Pages isn't on. Set **Settings → Pages → Source** to **GitHub Actions**, then run the workflow again. |
| "Branch main is not allowed to deploy to github-pages" | Go to **Settings → Environments → github-pages** and add `main` under deployment branches. |
| Settings says "Google Drive isn't set up" | The `GOOGLE_WEB_CLIENT_ID` variable is missing, misspelled, saved as a secret, or was added after the last build. Fix it, then run the deploy by hand. |
| Google shows `origin_mismatch` or `redirect_uri_mismatch` | The site's origin isn't in the client's **Authorized JavaScript origins**. Add `https://<owner>.github.io` exactly, with no path, then wait a few minutes. |
| "Access blocked: … has not completed the Google verification process" | That Google account isn't a test user. Add it under **Google Auth Platform → Audience → Test users**. |
| "Google sign-in was blocked" in Payoff | The browser blocked the pop-up. Allow pop-ups for the site and tap **Connect** again. |
| Blank page, or 404s for files under `/_next/` | The base path doesn't match where the site is served, for example `/Payoff` on a custom domain. Fix `PAYOFF_BASE_PATH` in `pages.yml`. |
| The live site still shows the old version | Tap **Reload** on the update banner, or close every Payoff tab and window and open it again. |
