# Logical Accounting – new site (Part 1)

Part 1 = log in, create account, forgot password (6-digit email code), reset password, and a basic student dashboard.
It reads and writes the **same tables as your current PHP site**, so passwords, accounts and rules stay the same.

## Put it online (test site)

1. **GitHub** – open your empty repo `logical-accounting-new` > "uploading an existing file" > drag in *everything inside this folder*
   (the files themselves, not the folder). Commit.
2. **Vercel** – Add New > Project > pick the repo > Framework should say **Next.js** > open **Environment Variables** and add:

| Name | Value |
|---|---|
| `DB_HOST` | from TiDB > Connect (gateway01....tidbcloud.com) |
| `DB_PORT` | `4000` |
| `DB_USER` | from TiDB (looks like `abc123.root`) |
| `DB_PASSWORD` | your TiDB password |
| `DB_NAME` | `la_staging` |
| `DB_SSL` | `true` |
| `SESSION_SECRET` | any long random text (see below) |
| `SITE_URL` | your Vercel address, e.g. `https://logical-accounting-new.vercel.app` |
| `MAIL_ENABLED` | `false` (see "Email" below) |
| `LEGACY_SITE_URL` | `https://logicalaccounting.online` (question images are still loaded from your old site) |

3. Click **Deploy**.

Make a `SESSION_SECRET` by running this in a terminal and copying the result:
`node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"`

## Email

`MAIL_ENABLED=false` means the test site sends **no emails** (same as your old staging site). Log in, create account and
reset-password pages all work, but the "send code" step says it could not send the email.

To test the email code step, add these in Vercel and set `MAIL_ENABLED` to `true`, then redeploy. Use **your own** email address when testing:

`SMTP_HOST` `SMTP_PORT` (465) `SMTP_SECURE` (true) `SMTP_USER` `SMTP_PASS` `MAIL_FROM_NAME` `MAIL_FROM_EMAIL` `MAIL_REPLY_TO`
(use the same values as your old `config/mail.php`).

## Notes
- Functions run in Singapore (`vercel.json`) so they are close to the TiDB database and to Sri Lanka.
- `robots` is set to "noindex" so Google does not list the test site.

## Part 2a – Daily quiz

- `/quiz` (take today's quiz), `/quiz/submit`, `/result`, and a real dashboard.
- Handles all four question types: multiple choice, numeric, written, structured.
- Written answers show "Waiting for marking" until the marking queue is built (Part 2b).
- To try it, run `scripts/seed-sample-quiz.sql` in the TiDB SQL Editor. It adds one sample quiz for today.
