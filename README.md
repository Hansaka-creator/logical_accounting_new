# Logical Accounting – new site (Parts 1–2b)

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

## Part 2b – Quiz history, missed quizzes, and marking

- `/history` lists the student's submitted daily quizzes and links to each result.
- `/missed-quizzes` lists past published quiz dates with no attempt. Students can request access and see whether it is pending, approved, or declined.
- An approved missed quiz is untimed. Its access remains open until the student submits; the saved timer used for regular daily quizzes is unchanged.
- Written and structured written answers are sent to Gemini from the server only. Sinhala, English, Singlish, and mixed-language responses are supported.
- Gemini decisions with confidence below 90% stay unmarked for teacher review. API failures retry three times and then remain flagged for review.

### One-time database step

Run `scripts/part2b-upgrade.sql` once in the TiDB SQL Editor with `la_staging` selected. It prepares the queue and stores AI confidence and review state. Do not run it again after it succeeds.

### Vercel settings

Add these environment variables to the test deployment, then redeploy:

| Name | Value |
|---|---|
| `GEMINI_API_KEY` | Your Gemini API key, entered directly in Vercel |
| `GEMINI_MODEL` | Optional; defaults to `gemini-3.5-flash-lite` |
| `MARK_JOB_SECRET` | A random secret of at least 32 characters |

The quiz submission triggers one marking job in the background. For pending jobs or retries, a scheduler can call `/api/jobs/daily-mark` with `POST` and `Authorization: Bearer <MARK_JOB_SECRET>`. The endpoint processes one attempt per call, requeues jobs left processing after an interrupted run, and does not expose the Gemini key.

Missed-quiz requests are recorded in `quiz_attempt_requests`. The new admin request-approval screen is part of the later admin phase; until then, approvals in the test database need to be applied manually. The existing live PHP admin continues to use the production database and cannot approve requests stored in `la_staging`.

For a staging-only grant, first find the request row in `quiz_attempt_requests`, then run this in the SQL Editor after replacing the ID:

```sql
UPDATE quiz_attempt_requests
SET status = 'granted', grant_until = DATE_ADD(NOW(), INTERVAL 10 YEAR), responded_at = NOW()
WHERE id = 123 AND status = 'pending';
```

The new site treats that grant as open until a quiz attempt is submitted, even though the legacy schema stores a `grant_until` date.

The user-facing result page shows when a written answer needs teacher review. The admin review screen and manual mark entry are still part of the later admin phase.
