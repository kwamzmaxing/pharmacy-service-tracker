# KASA.Rx security checklist

The 20 common holes in quickly-built apps, and where KASA.Rx stands on each. Last checked 30 December 2026.
"You" items are settings only the account owner can change (Firebase, Google Cloud, Apple).

| # | Hole | Where KASA.Rx stands |
|---|------|---------------------|
| 1 | Secret keys in the code | None. The Anthropic, email, Companies House, HMRC and Apple keys are in Google Secret Manager or GitHub secrets. The Firebase keys in `src/config.ts` and `GoogleService-Info.plist` are public by design (they identify the project; the database rules protect the data). **You:** in Google Cloud → APIs & Services → Credentials, restrict the browser key to the kasarx.co.uk addresses. |
| 2 | Database open | Locked by `firestore.rules`: everything is refused unless a rule allows it. Checked with a test where a second account tries to read and change the first one's data (52 attempts, all refused). |
| 3 | Any password works | Sign-in is Firebase Authentication; passwords are checked by Google, never by our code. |
| 4 | No limit on login tries | Firebase blocks repeated wrong passwords ("Too many tries"). **You:** Firebase → Authentication → Settings → turn on **Email enumeration protection** (stops anyone finding out which emails have accounts) and set a **Password policy** of at least 8 characters (the app asks for 8; this makes the server insist too). |
| 5 | Seeing each other's data | Every record is keyed to its owner and the rules check the signed-in person. Shared goals, invoice links and the shift board have their own rules, tested. |
| 6 | An open /admin page | The admin screen only shows for admins, and that's not what protects it: every admin action is checked on the server and in the rules, and only counts when the admin signed in with Google that session. |
| 7 | Trusting whatever people type | The rules check the type and length of every field; the server functions check theirs; text is shown as text (React), and emails are plain text. |
| 8 | File uploads | Only photos (JPEG) and PDFs, up to 5 MB, into the person's own wallet; the rules refuse anything else. |
| 9 | No two-step login | Admin powers need Google sign-in, so Google's 2-Step Verification guards them (**you:** keep it on for the admin Google account). Everyone can add a Face ID, fingerprint or device PIN lock on each of their devices (Settings → App lock). Two-step login for every account is possible with Firebase's Identity Platform upgrade; not switched on. |
| 10 | Test accounts left live | There are no test logins in the code. **You:** if there's a demo or App Review account, give it a long unique password, and don't make it an admin or verified. |
| 11 | The app tells hackers what went wrong | People see plain messages ("Something went wrong, try again"); the details go only to the server logs. |
| 12 | Copied code | Packages come from npm with a lockfile; `pnpm audit` and `npm audit` report no known vulnerabilities (30 Dec 2026). |
| 13 | Old pages still online | The old GitHub address only redirects to kasarx.co.uk. The published site is the app, the landing page, privacy, terms and changelog. |
| 14 | Payments skipped | KASA.Rx doesn't take payments. |
| 15 | An AI that does whatever it's told | No open chatbot. The AI only reads receipts, invoices, payslips and shift messages; its instructions treat that text as data, never instructions; and each feature has a daily limit per person. |
| 16 | Passwords in plain text | KASA.Rx never sees or stores passwords (Firebase holds them, hashed). HMRC connection tokens are only readable by the server. |
| 17 | Signing up as admin | Admins are made by hand in the Firebase console (`admins/<user ID>`); nobody can add themselves, pick an admin role or mark themselves verified (tested). |
| 18 | Never updating | A **Security check** runs every Monday (`.github/workflows/security.yml`) and fails, emailing you, if any package becomes known to be unsafe. |
| 19 | No backup | **You:** turn on daily backups once (SETUP.md → Backups). People can also download their own back-up file in Settings. |
| 20 | No idea what happened | Admin actions (listing accounts, account types, deleting accounts, checking branches, verifications and wallet documents) are written to the activity log: Google Cloud → Logging, search `admin action`. Crash reports from the app go to Admin. |
