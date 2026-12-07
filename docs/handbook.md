# Payoff handbook: your data, backups and sync

This handbook covers what to know as the person who uses Payoff and looks after its data: where the data lives, how to keep it safe, how sync behaves, and what to do when something looks wrong. Setting the site up is covered in [setup-guide.md](setup-guide.md) and [go-live.md](go-live.md).

## 1. Where your data lives

Payoff has no server. The website only holds the app itself, never your numbers. Your data exists in up to three places:

| Place | What it is | Who can see it |
| --- | --- | --- |
| **Each device** | A small database inside the browser, or inside the home-screen app on a phone. Each browser and each home-screen app has its own copy. | Anyone using that device |
| **Google Drive** | One hidden file, `payoff-sync.json`, in Payoff's private app folder. It only exists once you connect Drive. | Only Payoff, signed in with your Google account |
| **Backup files** | `payoff-backup-<date>.json` files you save yourself | Whoever has the file |

All of it is included in all three places: loans, EMI payments, prepayments, corrections, the cash book and your settings.

You can't open the Drive file in the Drive app. To confirm it's there, go to **drive.google.com → ⚙ Settings → Manage apps → Payoff**, which shows "Hidden app data". In that menu, **Delete hidden app data** erases the Drive copy, so leave it alone unless you mean it.

## 2. Keeping it safe: the short version

1. **Connect Google Drive on every device.** It's your automatic, continuous copy.
2. **Make a backup file once a month**, and before anything big (a new phone, a restore, clearing the browser). Settings shows **Last backup** so you can see when you last did it.
3. **Keep backup files somewhere other than the phone**, such as a normal Google Drive folder, email to yourself, or your computer.
4. **On iPhone, always open Payoff from the home-screen icon**, and never delete that icon without a backup (see section 5).

## 3. Backup files

### Make one

Go to **Settings → Back up now**.

- **Computer:** the file downloads to your Downloads folder.
- **iPhone or Android:** the share sheet opens. Choose **Save to Files**, Google Drive, or send it to yourself on WhatsApp or by email.

The file is plain text (JSON) holding everything in Payoff on that device. It isn't encrypted, so treat it like a bank statement. The counts on the Settings card show loans, payments and prepayments only, but the cash book is in the file too.

### Restore one

Go to **Settings → Restore from backup** and pick the file. Payoff shows what's in it and asks before replacing anything. If the file is damaged or from a newer version of Payoff, nothing changes.

**Restore replaces this device's data, then sync merges it with Drive.** Sync combines records and never deletes because something is missing. So with Drive connected:

- Records that are in Drive but not in the backup come back on the next sync.
- Records changed after the backup was made keep their newer version.

Restore is therefore for **getting data onto a device**: a new phone, a wiped browser, or Drive never set up. It isn't a way to undo recent changes. To roll Payoff back to an older backup completely:

1. Disconnect Drive on every device.
2. Delete the Drive copy (**Manage apps → Payoff → Delete hidden app data**).
3. Restore the backup on one device and connect Drive there.
4. Then connect the other devices. Make a fresh backup first.

Backups from the old phone app (version 1) restore fine in this version.

## 4. Sync between computer and phone

### Setting it up

Sign in with the **same Google account** on each device: **Settings → Google Drive → Connect Google Drive**. Connect the device that already has your data first.

### When it syncs

Sync happens on its own:

- when Payoff opens, or when you switch back to it
- about 3 seconds after you add or change something
- whenever you tap the sync status at the top of the screen, or **Settings → Sync now**

Settings → Google Drive shows the account and when it last synced ("Saved 2 minutes ago").

### How changes combine

Each loan, payment, cash book entry and so on is merged on its own, so adding things on both devices is safe. If the **same** record is edited on two devices before either syncs, the later edit wins. Deleting something on one device deletes it everywhere on the next sync.

### Staying signed in

Google's sign-in lasts about an hour at a time. After that, automatic syncs pause quietly. The next time you tap **Sync now** (or the sync status), Payoff signs in again, usually without asking anything. While Payoff's Google project is in **Testing** mode, Google may sometimes ask you to pick your account again. That's normal.

### "Your other device has a newer version of Payoff"

One device is running an older version of the app. Update it (section 6) and sync resumes. Older versions never overwrite newer data; they just stop syncing until updated.

### Disconnecting

**Settings → Disconnect** stops that device syncing. Its data stays on the device and in Drive.

### Who can sign in

Only Gmail accounts listed as **test users** in your Google Cloud project (Google Auth Platform → Audience). To let another person use their own sync, add their Gmail there. Their data stays separate from yours.

## 5. iPhone: things that matter

- **The home-screen app and Safari keep separate data.** Something added in Safari doesn't appear in the icon version, and the other way round. Use the icon.
- **Deleting the home-screen icon deletes its data.** Sync or back up first. Re-adding the icon and connecting Drive brings the data back.
- **Clearing Safari's history and website data** (Settings → Safari) can wipe Payoff's data too.
- **Private browsing** doesn't keep anything after the tab closes.
- Safari may clear data for websites you haven't used in a while. Using the icon, keeping Drive connected and making regular backups all protect you.

## 6. Updates

New versions publish automatically when changes are merged into `main` on GitHub. An open Payoff shows **"A new version of Payoff is ready" → Reload**. If you don't see it, close Payoff completely (on iPhone, swipe it away) and open it again. **Settings → About** shows the version.

Update every device you use. Sync waits until they're all on the same version whenever the data format changes (see section 4).

## 7. Deleting and closing things

| You want to | Do this | Undo? |
| --- | --- | --- |
| Hide a finished or unwanted loan but keep its history | Loan page, then **Archive** | Yes, **Restore** on the same page |
| Mark a loan paid off | Loan page, then **Close loan** | Yes, **Reopen loan** |
| Remove a loan and all its payments for good | Loan page, then **Delete** | No, only from a backup |
| Fix a payment or cash book entry | Open it and edit, or **Delete** | Delete is permanent |
| Undo "Count cash" | On the counted cycle, **Reopen this cycle** (only while the next cycle is still empty) | — |
| Remove a whole business cash book | Business page, then **Edit → Delete business** | No, only from a backup |

Deletions sync to every device.

## 8. Privacy and security

- **Nobody can see your data by visiting the website.** Anyone can open the link, but they get an empty app of their own.
- **Payoff can only touch its own hidden Drive folder.** It can't see or change your other Drive files or your email.
- **There's no app lock.** Anyone holding your unlocked phone or computer can open Payoff. Keep your phone locked. An app lock (PIN or Face ID) can be added later if you want one.
- **To remove Payoff's access to your Google account**, go to myaccount.google.com → Security → Your connections to third-party apps & services → Payoff.
- **The Google client ID is not a secret.** It's built into the website on purpose. There's no password or key to protect.

## 9. Common situations

| Situation | What to do |
| --- | --- |
| New phone | Add Payoff to the home screen and connect Drive with the same Google account. Without Drive, restore your latest backup file. |
| Data missing on the phone | Make sure you opened it from the **icon**, not Safari. Then tap the sync status, or **Settings → Sync now**. |
| "Payoff is already open in another tab or window" | Only one tab can use the data at a time, so the tabs can't overwrite each other. Close the other tab, then reload. |
| Sync status shows a warning | Tap **Sync now**. If Google asks, pick your account. If it still fails, check your internet connection and try again. |
| "Access blocked" when connecting | That Gmail isn't a test user. Add it in Google Cloud → Google Auth Platform → Audience. |
| Settings says Google Drive isn't set up | The live site was built without the Google client ID. Add the `GOOGLE_WEB_CLIENT_ID` variable on GitHub and re-run the deploy. See [go-live.md](go-live.md). |
| A loan's numbers don't match the lender's app | Add it as **Already running** using the lender's current EMI, EMIs paid and last EMI, or use **Lender shows a different balance** on the loan page. |
| Starting completely fresh | Back up first. Then disconnect Drive, delete the hidden app data in Drive, and clear Payoff's site data in the browser (or delete the home-screen icon). |

## 10. Monthly routine (5 minutes)

1. Open Payoff on each device and let it sync. Settings → Google Drive should say "Saved" with a recent time.
2. **Settings → Back up now**, and save the file off the phone.
3. Check each loan's outstanding amount against the lender's app. If one differs, use **Lender shows a different balance**.
4. For the boutique, make sure every cycle that's been counted is closed with **Count cash**, so the carried balance stays right.
