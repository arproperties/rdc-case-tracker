# Portal sync (phase 2, design only)

How Claude in Chrome keeps the tracker in step with the RDC portal (app.rdc.gov.ae).
The portal has no API and needs a staff login, so Claude reads it page by page in your own Chrome, where you are already logged in.

Nothing is written to the tracker until you approve the change list (step 4).

## Before you start

- Log in to app.rdc.gov.ae in Chrome yourself. Claude never types or stores the portal password.
- Log in to the tracker in the same Chrome as an **admin**.
- Note the date of the last scan. It shows in the tracker's header ("last portal scan …").

## Step 1: List every case

1. Open **Search Case**.
2. Put **Party Name** = `ain al reem` and search.
3. Read **every result page**, not only the first. Keep going until there is no next page.
4. For each row, record:
   - case number, normalised to `NN/NNNNN/YYYY`. Drop any suffix such as `-Residential`, but keep it to set the category.
   - case type, exactly as shown
   - parties, the raw text, saved as `parties_on_portal`
   - submitted date and activated date
   - status, in the portal's exact words: Active, Pending, On Hold, PendingForPayment, Draft, Closed, Cancel, Rejected, Deleted
5. Count the rows and compare with the portal's total. If they differ, stop and report it. Don't carry on with a partial list.

## Step 2: Open what is new or changed

Compare the list with the tracker, which you can read at `GET /api/load` while logged in.

A case needs opening when any of these is true:
- it isn't in the tracker yet
- its status changed
- its activated date changed
- it is open (Active, Pending, On Hold, PendingForPayment or Draft) and was last scanned more than 7 days ago

For each of these, click **View** and read:

- **Related case lines.** Save each one as a portal-related line on the case (`related_cases`, source `portal`).
  - Set the "follows" link only when the related line clearly names the earlier case. For example, an enforcement whose related line is the first-instance case it enforces.
  - When it is unclear, don't set the link. Put it in the change list as "link to confirm".
  - Never guess a link from the party name, the unit or the dates. This is the rule from the brief: a case shows as linked only when the portal or a user confirmed it.
- **Case Activity.** Read every line, with its date and text. Replace the case's portal activity with this list. Don't touch our own updates.

**New cases:**
- If the party already has a dispute in the tracker, and the related lines point to a case in it, add the new case to that dispute.
- Otherwise, propose a **new dispute**, titled with the other party's name.

## Step 3: Get the judgment for closed cases

Do this for **First Instance** and **Appeal** cases that are **Closed** and have no judgment in the tracker yet.

1. On the case, open the **Case Services Menu**, then **Verdict**.
2. Pick the **final verdict** and click **View**.
3. The verdict text is in a `textarea` as URL-encoded HTML. Decode it with `decodeURIComponent`, then strip the HTML tags. Keep the line breaks.
4. Take the text after **"حكمت اللجنة"**. That is the decision. Save it as `text_ar`.
5. Find the property line, **رقم العقار** or **اسم المبنى**. Use it for the case's unit, written as `<unit no>, <building>`.
6. Record the verdict number and the verdict date as `verdict_no` and `date`.
7. Write a short English summary of the decision (`summary_en`), plus one line for the story (`short`, e.g. "won: eviction and rent until eviction").
   - Set the result to Won, Lost, Settled or No settlement, from Ain Al Reem's side.
   - When the result is unclear, leave it empty and say so in the change list.
   - The Arabic text is the binding one. The English is a summary, not a translation.

## Step 4: Show the change list, then write

Before writing anything, show one list grouped by dispute. Each change shows:

| Field | Example |
|---|---|
| Case | 04/12345/2026 |
| What changes | status Active → Closed |
| Source | portal search, 28 Dec 2026 |

The kinds of change:
- **New case.** Its dispute, existing or new, and every field.
- **Changed field.** Old value → new value.
- **New court activity.** The count, plus the newest line.
- **New judgment.** Kind, date, result, and the one-line summary.
- **Link set.** "04/12345/2026 follows 02/54321/2026 (portal related line)".
- **Link to confirm.** Shown but not applied, until you pick one in the tracker yourself.
- **On the tracker but not on the portal.** Never deleted automatically. Shown for you to check.

After you say yes, which can be to some items only:
- Write the approved changes in one go, through a future admin-only endpoint such as `POST /api/sync/apply`. It would run in a single transaction, with the same checks as the edit form.
- Set `lastScan` (and `judgmentsScan` if step 3 ran) to today in `settings`.
- Report what was written and anything that failed.

## Rules

- Copy the portal's words for type and status exactly. Don't translate them.
- Never overwrite our own updates, flags, notes or the saifsys tick.
- Never delete a case because it is missing from the search. Report it.
- If the portal shows an error, a captcha or a logout, stop and tell the user. Don't retry in a loop.
- Read only. Claude never files, pays, uploads or changes anything on the portal.
