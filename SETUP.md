# Putting the tracker online

About 20 minutes, all free. You need a Google account. Do the steps in order.

## 1. Create the Firebase project

1. Go to <https://console.firebase.google.com> and choose **Create a project**. Call it something like `pharmacy-tracker`. Google Analytics isn't needed.
2. On the project page, click the **Web** icon (`</>`) to add a web app. Give it a name, leave Firebase Hosting unticked, and click **Register app**.
3. Copy the `firebaseConfig` values it shows into `src/config.ts`.

## 2. Turn on logins

1. **Build → Authentication → Get started**.
2. Under **Sign-in method**, enable **Email/Password**, then **Google** (pick your email as the support email).
3. Under **Settings → Authorized domains**, add `kasarx.co.uk` and `www.kasarx.co.uk` (keep `kwamzmaxing.github.io` until the move is finished).
4. Under **Templates → Password reset**, set the sender name (for example "KASA.Rx") and put your own email as the **Reply-to** address, so replies to reset emails reach you.

## 3. Create the database

1. **Build → Firestore Database → Create database**. Choose **Production mode** and the location `europe-west2 (London)`.
2. Open the **Rules** tab, replace everything with the contents of `firestore.rules` from this repository, and click **Publish**.

## 4. Let people connect Gmail and Calendar

Use the same project in Google Cloud: <https://console.cloud.google.com> (choose your Firebase project at the top).

1. **APIs & Services → Library**: enable **Gmail API**, **Google Calendar API** and **Google Sheets API**.
2. **Google Auth Platform → Branding** (or **OAuth consent screen**): app name "KASA.Rx", your email as support and developer contact, and the site address `https://kwamzmaxing.github.io/pharmacy-service-tracker/` as the home page (`https://kasarx.co.uk/` once the move is finished).
3. **Data access → Add or remove scopes**: add `.../auth/gmail.send`, `.../auth/calendar.events` and `.../auth/drive.file`.
4. **Audience**: leave it in **Testing** for now and add the Gmail addresses of the people who will use it as **Test users** (up to 100).
5. **Clients → Create client → Web application**. Under **Authorized JavaScript origins** add `https://kasarx.co.uk` and `https://www.kasarx.co.uk` (keep `https://kwamzmaxing.github.io` until the move is finished). Copy the **Client ID** into `googleClientId` in `src/config.ts`.

While the app is in Testing, Google shows people a "Google hasn't verified this app" screen; they click **Continue**. To remove it and allow more than 100 people, choose **Publish app** and complete Google's verification (it asks for a privacy policy page and can take a few weeks).

## 5. Publish the site

1. In this GitHub repository, open **Settings → Pages** and set **Source** to **GitHub Actions**.
2. Commit the filled-in `src/config.ts` to the `main` branch. The **Publish site** workflow builds and publishes the site to <https://kwamzmaxing.github.io/pharmacy-service-tracker/>.

## 6. Make yourself the admin

1. Open the site, create your account, and copy the **User ID** shown on the **Account** tab.
2. In Firebase: **Firestore Database → Start collection**. Collection ID `admins`; Document ID = your User ID; add one field (`role`, string, `admin`) and save.
3. Reload the site. You'll see the **Admin** tab. Set the name account holders see.

Admin access only works when you log in with **Continue with Google**: the database rules check how you signed in. Logging in with a password gives an ordinary account. Turn on 2-Step Verification (ideally a passkey) for that Google account.

## 7. Invite people

Send them the site link. They create an account (or use **Continue with Google**), then connect Gmail and Calendar from the **Account** tab. If they used the earlier claude.ai version, they can bring their data across with **Account → Your data → Restore from file** using a back-up from that version.

## When the database rules change

New features sometimes need an updated `firestore.rules`. Once the **Publish to kasarx.co.uk** workflow has its key (below), it publishes the rules automatically with every change to `main`. Until then: open **Firestore Database → Rules** in Firebase, replace everything with the latest `firestore.rules` from this repository, and click **Publish**.

## Good to know

- **Maps and distances**: the journey calculator uses free open services: postcodes.io for UK postcodes, OpenStreetMap for place names, OSRM for driving routes and OpenStreetMap map tiles. They need no set-up. If the route service is busy, the tracker falls back to a clearly marked estimate. For heavy use, switch to a paid routing service with your own key.

- **Cost**: Firebase's free plan covers 50,000 reads and 20,000 writes a day, far more than this tracker needs.
- **Privacy**: each person's tracker can only be read by them. The admin sees names, emails, log-in dates, feedback and emails sent through them, never anyone's invoices or passwords.
- **Password resets** are sent by Firebase from `noreply@<your-project>.firebaseapp.com`, with your reply-to address. You can also send a reset link to anyone from the Admin tab.

## Working on the code

```bash
pnpm install
pnpm dev              # the site, using src/config.ts
pnpm emulators        # local Firebase for testing (needs Java)
VITE_USE_EMULATOR=1 pnpm dev   # the site against the local Firebase
```

## Backups

Firestore can back up the whole database on a schedule. Backups are billed by Google Cloud (small for a database this size) and need billing on the project. In the Google Cloud console, open **Cloud Shell** (the `>_` icon) and run:

```bash
gcloud firestore backups schedules create --project=service-tracker-invoice --database='(default)' --recurrence=daily --retention=14d
```

That keeps a daily backup for 14 days. To check it: `gcloud firestore backups schedules list --project=service-tracker-invoice --database='(default)'`. To restore, see Google's "Restore data from a backup" guide for Firestore.

## Crash reports

When something breaks in someone's browser, a short report (error, page, browser, user ID; never tracker data) is saved to the `errors` collection and shown on the Admin tab under **Crash reports**. Clear them once fixed. The rules in `firestore.rules` allow only the admin to read them.

## Tests and rates

`pnpm test` checks the tax, National Insurance, mileage, Making Tax Digital and invoice maths against HMRC's worked examples. The publish workflow runs them before every release. Each April and December a GitHub issue reminds you to check the rates against GOV.UK; update the code, the tests and `RATES_CHECKED` in `src/lib/model.ts` together.


## Publishing to kasarx.co.uk (Firebase Hosting)

The site moves from GitHub Pages to Firebase Hosting on your own domain. GitHub keeps the code; Firebase serves the website from the same Google project as the database.

1. **A key for GitHub to publish with.** In the Google Cloud console for `service-tracker-invoice`: **IAM & Admin → Service accounts → Create service account**, name it `github-publish`, and give it the role **Firebase Admin**. Open it, then **Keys → Add key → Create new key → JSON**. A file downloads.
2. **Give it to GitHub.** In this repository on GitHub: **Settings → Secrets and variables → Actions → New repository secret**. Name: `FIREBASE_SERVICE_ACCOUNT`. Value: paste the whole contents of the downloaded file. Save, then **delete the downloaded file** from your computer.
3. **Publish.** **Actions → Publish to kasarx.co.uk → Run workflow**. When it finishes, the site is on Firebase at `https://service-tracker-invoice.web.app` (and it publishes `firestore.rules` too).
4. **Connect the domain.** Firebase console → **Hosting → Add custom domain**: add `kasarx.co.uk`, then `www.kasarx.co.uk` set to redirect to `kasarx.co.uk`. Firebase shows the DNS records to add (a TXT record to prove ownership and A records). Add exactly those at your domain registrar. The secure certificate is set up automatically; it can take up to a day or so.
5. **Let sign-in work there.** Firebase → **Authentication → Settings → Authorized domains**: add `kasarx.co.uk` and `www.kasarx.co.uk`. Google Cloud → **Google Auth Platform → Clients** → your web client → **Authorized JavaScript origins**: add `https://kasarx.co.uk` and `https://www.kasarx.co.uk`.
6. **Check it.** Open `https://kasarx.co.uk`, log in with email and with Google, and connect Gmail.
7. **The GitHub address is retired** (done 30 November 2026): it only redirects to kasarx.co.uk, and the old installed app clears itself. To publish the full app there again, set the repository variable `MOVED_TO_DOMAIN` to `false` and run **Publish site (GitHub address)**. A few weeks after the move, remove `kwamzmaxing.github.io` from the Firebase authorised domains and the Google client's JavaScript origins.

People's accounts and records are in the database, so nothing is lost by moving. They log in again on the new address, reinstall the app from it, and set the app lock up again (a passkey belongs to the address it was made on).

## Sign in with Apple

Needs a paid Apple Developer Program membership. The button stays hidden until you turn it on (Admin → Admin settings).

1. **App ID.** [developer.apple.com/account](https://developer.apple.com/account) → **Certificates, Identifiers & Profiles → Identifiers → +** → **App IDs** → **App**. Description `KASA Rx` (letters, numbers and spaces only), Bundle ID (Explicit) `uk.co.kasarx.web`. Under Capabilities tick **Sign In with Apple**. Continue → Register.
2. **Services ID** (the website). **Identifiers → +** → **Services IDs**. Description `KASA Rx web sign in`, Identifier `uk.co.kasarx.signin`. Register, then open it, tick **Sign In with Apple** → **Configure**: Primary App ID `uk.co.kasarx.web`; Domains and Subdomains `service-tracker-invoice.firebaseapp.com`; Return URLs `https://service-tracker-invoice.firebaseapp.com/__/auth/handler`. Next → Done → Continue → **Save**.
3. **Key.** **Keys → +**. Name `KASA Rx Sign in with Apple`, tick **Sign in with Apple** → Configure → Primary App ID `uk.co.kasarx.web` → Save → Continue → Register. **Download** the `.p8` file (Apple only lets you download it once) and note the **Key ID**. Keep the file private; never commit it.
4. **Team ID.** Shown under your name, top right of the developer site (or Membership details).
5. **Firebase.** Authentication → Sign-in method → **Add new provider → Apple** → Enable. Services ID `uk.co.kasarx.signin`. Under OAuth code flow: Apple Team ID, Key ID, and the private key (open the `.p8` in a text editor and paste all of it). Save.
6. **Turn it on.** In KASA.Rx: Admin → Admin settings → **Show “Continue with Apple”**.

If an Apple ID's email matches an existing account, the person is asked to log in the usual way once and Apple is added to that account. People who hide their email can add Apple in Settings → Logged in → **Add Sign in with Apple**.

## Logins finishing on kasarx.co.uk

On kasarx.co.uk the Google and Apple logins finish at `https://kasarx.co.uk/__/auth/handler` (served by Firebase Hosting), so privacy-focused browsers don't block them. That address must be allowed:

- **Google Cloud → Google Auth Platform → Clients → "Web client (auto created by Google Service)"**: add `https://kasarx.co.uk` under Authorized JavaScript origins and `https://kasarx.co.uk/__/auth/handler` under Authorized redirect URIs. Save.
- **Apple → Identifiers → Services IDs → uk.co.kasarx.signin → Sign In with Apple → Configure**: add the domain `kasarx.co.uk` and the return URL `https://kasarx.co.uk/__/auth/handler` (keep the firebaseapp.com ones). Save.

## iPhone app (TestFlight)

The iPhone app is the same KASA.Rx, packaged with Capacitor (`capacitor.config.ts`, `ios/`). GitHub builds it on Apple's machines and uploads it to TestFlight (`.github/workflows/ios.yml`); no Mac needed. Google and Apple sign-in use the iPhone's own sign-in screens. Gmail and Calendar connections aren't in the app yet (they use Google's web sign-in): people use kasarx.co.uk for those.

**One-time setup**

1. **App Store Connect → Apps → + → New App.** Platform iOS; Name `KASA.Rx` (if it's taken, try `KASA.Rx Locum`); Primary language English (UK); Bundle ID `uk.co.kasarx.web`; SKU `kasarx-ios`; Full access. Create.
2. **API key for GitHub.** App Store Connect → **Users and Access → Integrations → App Store Connect API → Team Keys → Generate API Key**. Name `GitHub builds`, Access **Admin** (needed to create the signing certificate). Download the `.p8` (once only) and note the **Key ID**; the **Issuer ID** is at the top of that page.
3. **GitHub secrets** (repository → Settings → Secrets and variables → Actions → New repository secret): `ASC_KEY_ID` (Key ID), `ASC_ISSUER_ID` (Issuer ID), `ASC_KEY_P8` (the whole `.p8` file, including the BEGIN/END lines). Then delete the downloaded `.p8`.
4. **Firebase → Project settings → Your apps → Add app → iOS.** Bundle ID `uk.co.kasarx.web`, nickname `KASA.Rx iPhone`. Register, download `GoogleService-Info.plist` and add it to the repository as `ios/App/App/GoogleService-Info.plist` (its values identify the project; they aren't secrets, and they're inside every copy of the app anyway). Skip the remaining Firebase steps.
5. **Firebase → Authentication → Settings → Authorized domains**: check `localhost` is listed (the app runs from it).

**Each beta build**

- GitHub → **Actions → iPhone app (TestFlight) → Run workflow**. About 15–25 minutes, then Apple processes it (usually 5–30 minutes).
- **App Store Connect → your app → TestFlight**: add yourself (and up to 100 people with App Store Connect access) to an **Internal Testing** group; they install it with Apple's **TestFlight** app. Testers outside your team go in an **External Testing** group, which Apple reviews first (Beta App Review).

### Widgets, Apple Watch and Apple Health

The iPhone app includes Home Screen and Lock Screen widgets (`ios/App/KasaWidget`), an Apple Watch app (`ios/App/KasaWatch`) and Apple Health reading (`ios/App/App/KasaNativePlugin.swift`; web side `src/lib/apple.ts`). The widgets read today's plan from an App Group the app writes to; the watch gets it over WatchConnectivity. Ticks made on either are applied the next time the app opens.

Apple's cloud signing won't create these by itself (the build stops with "Automatic signing cannot register bundle identifier"), so set them up once in **developer.apple.com → Account → Certificates, Identifiers & Profiles → Identifiers**:

1. **App Groups → +** : `group.uk.co.kasarx.web` (description `KASA.Rx`).
2. **App IDs → `uk.co.kasarx.web`**: tick **App Groups** (Configure → choose `group.uk.co.kasarx.web`) and **HealthKit**. Save.
3. **Identifiers → + → App IDs → App**: description `KASA.Rx widgets`, Bundle ID (Explicit) `uk.co.kasarx.web.widget`, tick **App Groups**. Continue, Register. Then open it, App Groups → Configure → tick `group.uk.co.kasarx.web` → Save.
4. **Identifiers → + → App IDs → App**: description `KASA.Rx Apple Watch`, Bundle ID (Explicit) `uk.co.kasarx.web.watchkitapp`, no capabilities. Continue, Register.

Then run the workflow again. To check a build without uploading it, untick **Upload to TestFlight** when running it.

Before an App Store release (not needed for TestFlight internal testers): **App Store Connect → your app → App Privacy** should list **Health & Fitness** data (used for app functionality, linked to the person), because the figures someone links to a habit are saved with their account.

## Reading receipts with AI (Claude)

The “Read receipt” button sends a receipt photo to a small server function (`functions/`, Google Cloud, London),
which asks Claude (Anthropic) for the amount, date, shop and category. Your Anthropic key stays in Google Secret
Manager; it is never in the app. Each person can read up to 30 receipts a day. Roughly 1–2p per receipt on your
Anthropic account (Claude Opus 5.5 at $4 / $20 per million input / output tokens; a receipt photo is a few thousand tokens).

1. **Anthropic key:** sign up at platform.claude.com, add billing, then **API keys → Create key** (name it `kasarx-receipts`).
   Set a monthly spend limit under **Limits** so costs can't run away.
2. **GitHub secret:** repository **Settings → Secrets and variables → Actions → New repository secret**:
   name `ANTHROPIC_API_KEY`, value the key. (Never paste the key anywhere else.)
3. **Permissions for the publishing account:** Google Cloud console → **IAM & Admin → IAM**, find the service account
   used for `FIREBASE_SERVICE_ACCOUNT` (…@service-tracker-invoice.iam.gserviceaccount.com), **Edit** and add these roles:
   Cloud Functions Admin, Cloud Run Admin, Service Account User, Secret Manager Admin, Cloud Build Editor,
   Artifact Registry Administrator, Service Usage Admin.
4. **Publish:** after the code is merged, GitHub → **Actions → Publish receipt reader → Run workflow**
   (it also runs by itself whenever `functions/` changes).
5. **Switch it on:** KASA.Rx → Admin → turn on **Show “Read receipt” (AI)**.

If a read fails, Google Cloud console → **Logging** (or Firebase → Functions → Logs) shows the reason.
