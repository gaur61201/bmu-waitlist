# Apps Script: signup endpoint

`Code.gs` receives signups from the site and writes them to a private Google Sheet.
It is bound to the sheet, so it contains no sheet ID.

## First setup

1. Create a new Google Sheet. Keep it private (don't share it).
2. In the sheet: **Extensions → Apps Script**.
3. Delete the starter code in `Code.gs` and paste in the whole of this folder's `Code.gs`. Save.
4. **Deploy → New deployment**. Click the gear next to "Select type" and choose **Web app**.
   - Description: anything, for example `v1`
   - Execute as: **Me**
   - Who has access: **Anyone**
5. Click **Deploy** and approve the permissions. Google asks for three:
   - this spreadsheet only (`@OnlyCurrentDoc`)
   - send email as you (the signup notification)
   - see your email address (to know where to send it)

   On a personal Gmail account Google may show "Google hasn't verified this app".
   That's expected for your own script: **Advanced → Go to (project name)**.
6. Copy the **Web app URL** (it ends in `/exec`). That URL goes in `SHEET_ENDPOINT` in `src/config.ts`.
7. Check it: open the URL in a browser. You should see `{"ok":true,"service":"bmu-waitlist"}`.

"Anyone" means anyone can *send* to the web app. The sheet itself stays private.

The first signup creates a tab called **Signups** with a header row.

## Changing the code later

Saving the code is not enough: the `/exec` URL keeps running the deployed version.

**Deploy → Manage deployments → pencil icon → Version: New version → Deploy.**
This keeps the same URL.

## Good to know

- Each new row emails you (subject `<SITE_NAME> signup: Founder · Name`). Free Gmail accounts can send about
  100 emails a day. If that runs out the row is still saved; only the email is skipped.
- Same email + same role twice: no new row (the visitor still sees success).
- More than 60 valid submits in a minute: the site shows its error message ("busy"). Requests that fail
  the checks (bad data, honeypot, too fast) are not counted, so junk can't lock real visitors out.
- Honeypot filled or form sent in under 3 seconds: the visitor sees success; nothing is saved.
- Cells that start with `=`, `+`, `-` or `@` get a hidden leading apostrophe, so they're never run as formulas.
  WhatsApp numbers always get one, so Sheets keeps them as text.
- `validate()` must match `src/lib/validate.ts`. `npm run test:unit` checks both against the same cases.
