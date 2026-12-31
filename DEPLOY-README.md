# Update 20261231e — Meetings search: finds codes like VNMG160404 (fix)

## Why "VNMG160404" showed nothing
- The search page talks to the **API on the server**. The new "all the words" search lives in the API (`api/controllers/MeetingController.php`).
- If only the `crm` folder was uploaded, the server still used the **old search**. The old search looked only at the customer name and contact person, so a product code written in the summary was never found.
- **To fix it: upload the `api` folder too.** At minimum, upload `api/controllers/MeetingController.php`.

## What changed in this update
- **Safer search on every MySQL server.** Each field is now checked on its own. Some servers refuse a combined check when their tables were created with different text settings (collations), and this avoids that.
- **Part of a code is enough.** `VNMG160404` finds summaries containing `VNMG160404MT-XC615`.
- **The page tells you when the server is not updated.** If the server still has the old search, a yellow note appears: "The server still has the old search… upload the api folder".
- **Both tab numbers follow the search.** All Meetings and Follow-ups each show how many results match. Before, Follow-ups kept showing the full number (e.g. 314).
- **Clearer empty message.** When nothing matches a search, the page says every word must be in the meeting, and suggests trying fewer words or part of a code.

## Files
- `api/controllers/MeetingController.php` — **must be uploaded**
- `crm/meetings/index.html`
- All pages are re-stamped `?v=20261231e`.

## Deploy
Upload **both** `api` and `crm`. Then search `VNMG160404` on Meetings & follow-ups: the insert-trial meetings should appear, with no yellow note.

# Update 20261231d — Meetings & follow-ups: search by all the words

## What changed (plain English)
- **Before:** the search box on **Meetings & follow-ups** only looked at the customer name and contact person, and only for the exact text typed.
- **Now:** type any words in any order. A meeting is shown only when **every word** is found somewhere in it. The search looks in:
  - **Customer details:** customer name, contact person, phone, e-mail, place / address, industry
  - **What was written:** notes, summary, action items, customer requirements, competitor info, opportunities, trial feedback
  - **The meeting itself:** type and status (e.g. "follow up pending")
  - **People:** the engineer who logged it and the person it is assigned to
- **Examples:**
  - `taegutec sandvik coimbatore` finds the Coimbatore meeting where Taegutec and Sandvik were discussed.
  - `priya taegutec` finds Priya's meetings that mention Taegutec.
- Capitals and word order don't matter.
- Put words in quotes to find them together: `"end mill"`.
- It works on both the **All Meetings** and **Follow-ups** tabs, together with the other filters.
- The search box is wider and its hint says what you can search.

## Files
- `api/controllers/MeetingController.php`: new `searchWhere()`; the `/api/meetings` search uses it
- `crm/meetings/index.html`: search hint and width
- All pages are re-stamped `?v=20261231d`.

## Deploy
Upload the `api` and `crm` folders. There are no database changes.

# Update 20261231c — company logo under "Thanks & Regards" in Gmail

## What was wrong
- Inside the CRM the logo showed under the regards. But the text copied for Gmail carried the logo as a picture embedded in the copied text (a `data:` picture).
- **Gmail throws those pictures away when you paste.** So the mail in Gmail had the regards but no logo.

## What changed (plain English)
- **Open in Gmail** (and **⧉ Copy mail with logo**) now copies the logo as a normal picture from our API server:
  - `https://api.apjtech.in/api/quote-mail/logo/tms.png`
  - `https://api.apjtech.in/api/quote-mail/logo/apj.png` for APJ
- Gmail keeps that picture, so the **TMS / APJ logo now appears under Thanks & Regards** after you press Ctrl+V in the new Gmail mail.
- **Outlook.com / Microsoft 365 Outlook (web)** still get the logo embedded in the copied text, because Outlook keeps that kind of picture.
- **Outlook app (.eml)** is unchanged and already had the logo built in.
- The logo address is public, because Gmail must be able to fetch it. It serves **only** the two logo pictures (`tms.png`, `apj.png`); any other name gets "Not found".

## How to use it
1. Open an approved mail and press **Open in Gmail**.
2. Gmail opens a new mail with To and Subject filled in.
3. Click in the empty message box and press **Ctrl + V**.
4. The text and the logo appear. Attach the downloaded files, then press Send.

## Files
- `api/index.php`: new route `GET /api/quote-mail/logo/{tms|apj}.png`
- `api/controllers/QuoteMailController.php`: `mailLogo()` serves `api/assets/mail-logo-*.png`
- `crm/quote-mail.js`: Gmail and "Copy mail with logo" use the web picture; Outlook web keeps the embedded one
- All pages are re-stamped `?v=20261231c`.

## Deploy
Upload the `api` and `crm` folders. Make sure `api/assets/mail-logo-tms.png` and `mail-logo-apj.png` are on the server (they are in the zip).

# Update 20261231b — Quotations page in the CRM look

## What changed (plain English)
- **The Quotations page now looks like the rest of the CRM.** It has the same white top bar, light cards, CRM blue buttons and Inter font as Orders and the other pages.
- **Top bar.** It now holds Back, the "Quotations" title, Dashboard, Template, Upload Excel and Report. On the right is a neat APJ | TMS switch and Take a break. On laptop screens the switch shows the short names (APJ / TMS) so everything fits on one line.
- **TMS header.** The logo and title "Quotations" are on the left. One row of buttons sits underneath: **New quotation** (blue), Completed quotations, Load from PDF, Backup, Restore. These replace the five large differently-coloured buttons.
- **APJ is no longer a dark screen.** It uses the same light look as TMS, with teal kept as APJ's colour. Its header is no longer a second sticky bar, and the duplicate "← Back" button is gone.
- **Form cards.** Section titles and field labels are now in normal sentence case instead of SHOUTING CAPITALS. Inputs are white, and the line-items table header is light like other CRM tables.
- **Saved / completed quotation lists.** The rainbow of buttons (blue, purple, green, teal, red) is replaced by plain outlined buttons. **E-mail** is the one blue button, and Delete is shown in red text.
- **Mail-approval strip.** When more than 3 mails are waiting, the strip starts folded ("Show ▾") so it doesn't push the form down the page.
- **Phone.** The buttons fill the width in tidy rows, APJ's buttons show their names again, and nothing scrolls sideways.

## What did NOT change
- **The quotation document and the PDF are exactly the same.** A test compares every element of the quotation document with and without the new styles (96 elements for TMS, 94 for APJ), and they are identical.
- Every button still does the same job.

## Files
- **New:** `crm/quote-theme.css` (all the new page styling)
- **Changed:**
  - `crm/quotations/index.html` (top bar and TMS header markup, links the new stylesheet)
  - `crm/crm-global.js` (no second Back button; Report goes in the Quotations top bar)
  - `crm/quote-mail.js` (a long approval list starts folded)
- All pages are re-stamped `?v=20261231b`.

## Deploy
Upload the `crm` folder as usual. There are no database or API changes.

# Update — 31 Dec: quotation mail — logo inside the mail, photos & files, quotation preview

**Upload:** `api/` and `crm/`, then press **Ctrl+Shift+R** once. A new table (`QuoteMailFile`) and one new column (`QuoteMail.extraFiles`) are added by themselves; added files are kept in `api/uploads/quote-mail/`.

## 1. TMS / APJ logo in the mail the customer receives
- **Why it was missing:** Gmail / Outlook in the browser cannot take a picture from a link, so the logo only came in if it was pasted. The copied logo was also a *web link*, which Outlook blocks until the customer clicks "show pictures".
- **Now:**
  - **Open in Gmail / Outlook.com / Microsoft 365 Outlook:** the mail text *with the logo* is copied first and the new mail opens with an **empty message box**. A note says *"click in the empty message box and press Ctrl+V"*. The text and the logo are pasted in.
  - The logo picture is copied **inside the mail** (not as a link), so the customer sees it straight away.
  - If the browser does not allow copying, the plain text is filled in as before.
- **📧 Open in Outlook (laptop app)** is unchanged and already carries the logo (and all attachments) with no paste needed. On an Outlook computer it is the easiest way.

## 2. Photos & files in the mail
- Under **Attachments** there is a new **📷 Add photos / files** button. You can also **paste a screenshot** (Ctrl+V) or **drag files** onto it.
- Allowed: photos (JPG, PNG, WebP, GIF, HEIC), PDF, Word, Excel, CSV, PowerPoint, text, ZIP and drawings (DWG, DXF, STEP, IGES). Up to 10 MB each, 20 MB for the whole mail. Each file shows a thumbnail and can be removed (✕).
- They go to the approver with the mail. After approval they are in the attachment list (download each one), in **Open in Outlook (laptop app)**, and in the phone app's mail.

## 3. Quotation preview in the mail window
- The mail window (new mail and the approved "send" step) shows **👁 Quotation preview**: the pages of the quotation PDF that goes with the mail, right there. **⛶ Full screen** opens it large.

# Update — 29 Dec (8): "My attendance" shows your own attendance (admins too)

**Upload:** `api/` and `crm/`, then press **Ctrl+Shift+R** once. No database changes.

- **Bug fixed:** for a Super Admin / Admin / Manager, the **My attendance calendar** showed the attendance of the **first person in the employee list**, not their own. That person's present days and missing punch-outs looked like yours. It now always shows the signed-in person's own days: your punch-ins, punch-outs, leave and today.
- Nothing else changes: **All employees** still shows everyone, and sales staff always saw their own.

# Update — 29 Dec (7): order item search shows the quotation no. and customer

**Upload:** `api/` and `crm/`, then press **Ctrl+Shift+R** once. No database changes.

- Orders → New order → typing a product: each suggestion now has a line with **the quotation it was last quoted in**, for example *"📄 TMS/2025/0412-OLD · Aero Components Ltd · ₹1,600 − 10% = ₹1,440 · 5 Sept 2025"*. This works before a customer is chosen too: the latest quotation of that item to any customer is shown.
- Once the customer is chosen, **their own** latest quotation is shown instead, in green, and its price is used when you pick the item. An item never quoted says *"Not in any quotation yet"*. When an item is in several quotations, the list says how many.
- On a computer the suggestion list is wider, so this line fits on one row.

# Update — 29 Dec (6): prices in the order item search, attendance calendar shows missing punch-outs

**Upload:** `api/` and `crm/`, then press **Ctrl+Shift+R** once. No database changes.

## 1. Attendance calendar
- **Past days with a punch-in but no punch-out** now show **"⚠ no punch-out"** (before, only the in-time was shown, so the day looked complete). The month's totals show **"No punch-out N"**. The hours total is labelled **"Hours (punched-out days)"**, because a day without punch-out has no hours. In the all-employees calendar these days have an amber line.
- **Days before the joining date** say **"Before joining"** (they were blank). If that day is wrong for someone, correct the person's *date of joining* on the Users page.

## 2. Orders → New order → item search shows prices
- As you type a product (for example "WNM"), each suggestion now shows its price:
  - **green "₹1,440 · TMS/2025/0412-OLD"**: the price quoted to this customer, with the quotation no.;
  - otherwise **"List ₹320"** (the product's list price) or *"No price yet"*.
- Once the customer is chosen, items that are **only in that customer's quotations** (not in Products) are listed too, under *"From <customer>'s quotations"*.
- Before a customer is chosen, the list says *"Choose the customer first to see the prices quoted to them"*.
- Picking a suggestion fills the item, code and price (the quoted price, or the list price when there is no quotation). The price can still be changed.

# Update — 29 Dec (5): order value follows the quoted prices

**Upload:** `crm/` (or the whole zip), then press **Ctrl+Shift+R** once. No database changes.

- New order: when the item prices are filled from the customer's quotations, **Order value** is now filled in too (it stayed empty before; it only followed prices typed by hand). A value you typed yourself is never changed.

# Update — 29 Dec (4): order items — quoted price shown like the quotation page

**Upload:** `crm/` (or the whole zip), then press **Ctrl+Shift+R** once. No database changes.

- **New / edit order:** each item has the same **"📄 Quoted before"** dropdown as the quotation page. It shows quotation no. · date · ₹list − discount% = ₹net, then *"✓ same as TMS/2025/0412-OLD"* or *"new price (last quoted ₹1,440)"*. An item with no price says *"Enter the price."* and its price box turns red when you press Create / Save.
- **Saved order (opened from the list):** under every item it now shows what it was quoted at, for example *"📄 Quoted ₹1,440 (₹1,600 − 10%) in TMS/2025/0412-OLD · 5 Sept 2025 — order price ₹1,500, ₹60 more than quoted"* (or *"✓ same price"*, or *"Not quoted to this customer before"*). Price differences are easy to spot without opening Edit.

# Update — 29 Dec (3): quotation items — prices quoted before, price required

**Upload:** `api/` and `crm/`, then press **Ctrl+Shift+R** once. No database changes.

## Quotations — each item shows what it was quoted at before (TMS and APJ)
- Under every item row there is now a **"📄 Quoted before"** dropdown. It lists each earlier quotation of that item code **to this customer**: quotation no. · date · list price − discount = net price. The quotation you are editing is left out.
- **Empty price → filled by itself** with the latest quotation's list price and discount.
- **Pick another quotation** from the dropdown to use its price and discount.
- **The price stays editable.** The line then says *"new price (last quoted ₹1,600 − 10%)"*; when it matches, it says *"✓ same as TMS/2025/0412-OLD"*.
- An item never quoted to this customer says *"Not quoted to this customer before"*.
- **Price is required for every item:** Save stops with "Enter the price for every item — missing for item 2 (…)" and the empty price box is marked red. The server refuses it too. Empty spare lines are ignored.
- Phones:
  - the product suggestion list no longer runs off the side of the screen;
  - the Total MOQ / Grand Total boxes wrap instead of being cut off;
  - the "Quoted before" line sits at the end of each item.

# Update — 29 Dec (2): trial analysis template with dropdowns, order prices from quotations, attendance on phones

**Upload:** `api/` and `crm/`, then press **Ctrl+Shift+R** once. One new column (`CustomerOrderItem.quotationNo`) is added by itself the first time the Orders page opens.

## 1. Existing situation data analysis — Excel template with dropdowns
- New **⬇ Template** button gives a blank Excel to fill in on a computer or phone:
  - **Customer, component & machine:** one field per row. Dropdowns for work material, machining area, type of machine, tool shank / taper, coolant type, time unit and customer concern.
  - **Tools:** one row per tool (up to 8). Dropdowns for **type of operation**, **application** (the list follows the operation chosen, from your cutting-data library), work material, holding and hole type. Other columns are tool spec, competitor, diameter, depth / width / length of cut, shank, cycle time, tool life, RPM, Vf, Vc, fn, fz and so on.
- **⬆ Upload template** (on the saved-analyses list) opens the filled file as a new analysis.
- **⬆ Fill from template** (inside an open analysis, and in the CRM's *New trial request* form) fills that sheet. The trial number stays the same.
- If a row can't be read (for example an operation that isn't in the list), it is skipped and a message says which row. A file that isn't the template gets a clear message.
- **The error:** I could not make the analysis page show an error. Opening, saving, Excel, PDF, the cutting-data library import and raising a trial all worked in testing. If it still shows, please send a screenshot of the message.

## 2. Orders — price for every item, taken from the customer's quotation
- When you pick the customer and an item, the order form finds that item in **the customer's quotations**. A **"📄 Quoted"** dropdown lists each one: quotation no. · date · net price (list price − discount).
- The price box is filled from the **latest quotation** by itself. Pick another quotation to use its price.
- **The price can be changed.** It then shows *"price changed from the quoted ₹1,440"* so it is easy to spot.
- An item never quoted to this customer shows *"Not in any quotation to this customer — type the price"*.
- **Price is now required for every item**, on new orders and when editing an order. It is checked on the screen ("Item 2 (…): enter the price") and on the server. Old orders loaded from Excel (history) are not affected.
- Each saved line keeps **which quotation its price came from**, shown on the order as "@ ₹1,500 · quotation TMS/2026/0012-RK".

## 3. Attendance on phones
- In **All employees → Mark attendance**, each person is now a card on a phone. The **Mark present / Mark absent / Leave…** buttons are under the name; before, they were off the right edge of the screen.

# Update — 29 Dec: punch in / out fixes, Sathish's attendance, quotation number, cleaners' wages, bug sweep

**Upload:** `api/` and `crm/`, then press **Ctrl+Shift+R** once. No database changes. The Android app does not need a new APK.

## 1. Office cleaners — days not marked are not paid
- **Monthly wage** = month's wage ÷ days in the month × (days present + ½ for each half day), the same as daily wage. Days that are not marked are not paid. To pay Sundays / holidays, mark them Present.
- New **✓ All present** button next to the date. It marks everyone not yet marked for that day as Present in one tap; people already marked are left as they are.

## 2. Attendance page — Sathish's (and others') attendance not showing
- **Engineer-wise totals** and the **month calendar** used to show only active staff, and never a Super Admin. Anyone who was a Super Admin, made inactive, or marked deleted disappeared, even with punches that month. They now show **everyone who punched in that month**, plus all active staff.
- **Mark attendance (day list)** also shows anyone who punched that day, even if made inactive later.
- **Attendance history for one person** now works for the Super Admin too (before, only Admin).

## 3. Punch in / punch out "sometimes not working" — causes found and fixed
- **Sales staff got "📍 Your location is off" when punching in**, mostly right after opening the page. The punch had a GPS location, but a second background location check had not got a reading yet. Punch in / out send and check their own GPS, so that second check no longer blocks them.
- **Marked absent, then came to work:** punch-in was refused with "Already checked in today". It now works and fills in that day.
- **Punch out after midnight** (working or travelling late): it said "No check-in found for today". Until 6 am you can now punch out of yesterday's day (it asks why so late, like after 7:30 pm).
- **Capture button did nothing** if pressed before the camera had started. It now waits for the camera. If the camera can't open, a **"📁 Choose / take photo"** button appears (phones block opening the picker automatically).
- **Punch out did nothing** when the phone or browser blocked pop-up questions. "Punch out now?" is now an in-page box, and a second tap while it checks is ignored.
- **Weak or no internet** used to show "Failed to fetch". It now says "No internet connection — check your mobile data / Wi-Fi and press the button again", and the photo is kept.
- **Double tap or slow-network retry** could make two punch-ins. Now only one is saved, and the second shows "You are already punched in today (at 9:12 AM)" instead of an error.
- Location: when the phone's GPS is slow, a location the page got in the last 3 minutes is used instead of failing.

## 4. Quotations
- **Create Quotation** clears the form and now shows the **next quotation number** (it was left blank).
- **Pressing Save again** after saving (for example after fixing a typo) used to fail with "Quotation number … is already in use". It now updates the same quotation.
- **Convert to TMS / APJ** (loading a quotation as a copy) could crash when a price or quantity was a number. Fixed.

## 5. Whole-project bug sweep
- Every PHP and JavaScript file checked for errors: all clean.
- Every API route checked against its code. 3 broken routes (`/api/tracking/unread`, `/read`, `/read-all`) pointed at code that never existed and crashed with a server error. Nothing used them; they are removed.
- 217 read-only API addresses called as Admin and as a Sales user: no crashes.
- All 55 pages opened as Admin and as a Sales user, on a computer and on a phone: no script errors, no failed API calls, no sideways scrolling on phones.

# Update — 23 Dec (3): Office cleaners month table on phones

**Upload:** `crm/` only (or the whole zip), then press **Ctrl+Shift+R** once. No database changes.

- On a phone, the "Office cleaners & helpers" month table now opens showing **Name · Earned · Paid · Balance** together. Swipe left for the Pay / Edit buttons, or right for the days. On a computer it still opens on today and the wages.

# Update — 23 Dec (2): Office cleaners in Attendance with daily / monthly wages, stationery inside Stock

**Upload:** `api/` and `crm/`, then press **Ctrl+Shift+R** once. Three new tables (`OfficeHelper`, `OfficeHelperDay`, `OfficeHelperPay`) are made by themselves the first time the Attendance page opens.

## 1. Office cleaners & helpers (Attendance page)
- A new **"Office cleaners & helpers"** box on the Attendance page, for people who work in the office but don't log in (cleaner, office boy, security…). Only Super admin, Admin, Manager and Accounts see it.
- **＋ Add person:** name, phone, work, **Daily wage** or **Monthly wage**, the amount, and the joining date (today unless you change it).
- **Mark attendance:** pick the date (today to start with) and press **Present**, **½ Half** or **Absent** for each person. Press the same button again to clear it. Future days can't be marked.
- **Month table:** each day of the month shows P / ½ / A. Tap a day to change it (blank → P → ½ → A → blank). It also shows Present, Half and Absent counts, the wage, **Earned**, **Paid** and **Balance**, with a total row. Pick another month at the top.
- **How wages are worked out** (hover over Earned, or open Pay, to see the sum):
  - Daily wage = wage × (days present + ½ for each half day).
  - Monthly wage = month's wage ÷ days in the month × days paid. Days paid = days so far from the joining date, minus absent days and ½ for each half day.
- **₹ Pay:** the amount fills in with the balance. Choose Salary or Advance, the date and a note. Payments are listed and can be removed. The balance updates.
- **⬇ Excel:** downloads the month (each day, counts, earned, paid, balance) as a file Excel opens.
- ✎ edits a person. Untick "Still working here" when someone leaves, to keep their history. 🗑 removes them completely.

## 2. Office stationery inside the Stock page
- The Stock page has a new tab, **🖊 Office stationery**, next to All items / Brand-wise / Code & description. It is the same list as the Office stationery page, with − and +, Add item, history, and low / out tiles. The page remembers the tab you were on.
- The Office stationery menu item still works too.

# Update — 23 Dec: Office stationery page (stock with + and −)

**Upload:** `api/` and `crm/`, then press **Ctrl+Shift+R** once. The two new tables (`StationeryItem`, `StationeryMove`) are made by themselves the first time the page opens.

## Office stationery
- New menu item **Operations → Office stationery** (page `/stationery/`), shown on every page's side menu.
- Each item (pen, A4 paper, toner, files, tea / coffee…) shows its stock in big numbers with a red **−** and a green **+** button.
  - **−** = you took something. Type how many (quick buttons 1, 2, 5, 10…) and, if you like, what for. Stock can't go below 0, and − is greyed out when nothing is left.
  - **+** = new stock came in. You can note the bill no. / shop.
- **Add item** sets the name, category, unit (Nos / box / ream / pkt), opening stock and a "keep at least" number.
- Tiles at the top show **All items**, **Low — order soon** (at or below the "keep at least" number) and **Out of stock**; press a tile to see only those. There's also a search box and a category filter.
- **History** shows every + and −: when, how many, how many were left, who did it and the note. The "Latest stock changes" table under the list shows the newest 300 changes from all items.

## Who can do what
- Admin, Super admin, Manager and Accounts: add, edit and delete items, and both **+** and **−**.
- Everyone else (sales, engineers…): can see the stock and press **−** when they take something; no + and no Add.

# Update — 22 Dec: Back buttons and phones, quotation mail "Regards from", Call / Visit rules in Meetings

**Upload:** `api/` and `crm/`, then press **Ctrl+Shift+R** once. No database changes.

## 1. Back button on every page, and phones
- **Quotations:** a clear **← Back** button at the top left (goes to the page you came from, else the Dashboard).
  - On a phone the dark top bar now wraps onto two lines: ← Back · Dashboard · Template · Upload Excel, then the TMS / APJ buttons. Before, it ran off the screen and the back link could not be seen.
- **Payroll** (all 5 pages) and the **Trial sheet** now have ← Back too. The **Dashboard** shows it when you came from another page.
- **Phones:** no page slides sideways any more. Accounts' "Receivables by days overdue" row now shows 2 boxes per line, and wide cards scroll inside themselves. All 54 pages were checked at phone width.

## 2. Quotations page
- **The orange "⚠ Choose TMS or APJ before saving" bar is gone.** The form that is open counts as chosen, and the bar now says "✓ This quotation is for TMS — Tulips Machining Solutions · press APJ to change". Save no longer stops to ask.
- **E-mail → "Regards from"** (TMS and APJ): pick the person who signs the mail.
  - Their name, designation, mobile and e-mail go under **Thanks & Regards**, and their e-mail is added to **CC** (your own e-mail stays in CC).
  - Their e-mail and mobile come from the **Users** page.
- **Signature preview with the logo:** under the text box you now see the signature as it will look — Thanks & Regards … and the **TMS / APJ logo** under it.
- **Gmail / Outlook in the browser:** the logo is put on the clipboard automatically when you press those buttons. In the mail press Ctrl+A then Ctrl+V. The Outlook laptop app has the logo by itself.

## 3. Meetings & follow-ups — Call and Visit
- **Call:** the box becomes **📞 Call discussion** and must be filled in ("who you spoke to and what was discussed"). A call can be logged from anywhere.
- **Visit** (and Trial support, Quotation / Technical discussion, Joint / Live visit) for sales engineers:
  - **Only near the customer.** The form shows live "✅ You are 0.6 km from … you can save" or "❌ You are 9.3 km from … — a visit can be saved only within 1 km". **Save stays off** until you are close enough. The server checks it too.
  - **Changing** a meeting's type to Visit later is checked the same way.
- **Admins / Super Admin** choose the distance — **1, 2, 3, 4 or 5 km** (default 1 km) — in the Log a meeting form. It applies to everyone.
- A customer with no saved location yet gets the engineer's location saved as theirs on the first visit, as before.

---

# Update — 19 Dec: "Throw away" really throws away, CEO Desk price requests list, break button next to the theme button

**Upload:** `crm/`, then press **Ctrl+Shift+R** once.

## 1. "Throw away" fixed (Quotations and every other page)
- **Quotations:** pressing **Throw away** on "Your unsaved quotation is back" now empties the form at once. After a refresh it does **not** come back.
  - Before, the page saved the restored quotation again while reloading, so it kept coming back.
- **Other pages** ("What you typed before is back" bar): **Throw away** now removes everything kept for that page, including boxes not put back yet. It is cleared at once, so a refresh right after cannot bring it back.
- Typing done just before a refresh is now kept too. Before, a very quick refresh could lose it.

## 2. CEO Desk → 💰 Price requests — what it is for, and easier to use
- **What it is for:** this tab is where the CEO / Admin gets prices **from suppliers** for an engineer's price request:
  1. open the request;
  2. ask one or more suppliers (WhatsApp / e-mail, items as a table);
  3. type their prices;
  4. compare and **choose who to buy from** — the answer goes back to the engineer on the Price requests page.
- **New:** the tab now **lists the price requests** under "Price requests from the engineers": **⏳ Waiting for a price** and **✓ Answered**.
  - Each row shows the request no., customer, who asked, items waiting and when it was raised. Red means 2+ days waiting.
  - Click a row (or **Open →**) and its items open at the top — no need to type the number. Typing the number still works too.

## 3. Tea break button in the top bar on every page, next to the theme button
- On the normal pages the **☕ Take a break** button now sits **right next to the theme button (☾ / ☀)** at the top right.
- On the pages with their own top bar — **Quotations** (after the TMS / APJ buttons), **Payroll** and **Meetings** — it is now **in that top bar** at the right instead of floating at the bottom of the screen.

---

# Update — 18 Dec (eighth): "Create Quotation" starts a fresh quotation

**Upload:** `crm/`, then press **Ctrl+Shift+R** once.

- On the Quotations page, **📝 Create Quotation** (TMS) and **✦ New Quotation** (APJ) now open an **empty form**:
  - The customer, address, items, quotation no., Kind Attn, designation, enquiry ref., price request no. and subject are cleared.
  - Both dates are set to today, and there is one empty item line ready to fill.
  - The terms (GST, payment, validity, delivery) and the signatory stay as they are.
- **If something is on the form,** it asks first: "Start a new quotation?". Cancel keeps the form as it is. A quotation already saved is never changed by this.
- The "Your unsaved quotation is back" bar and its saved copy are cleared, so the old quotation does not come back.
- Saving after this always makes a new quotation with the next number.

---

# Update — 18 Dec (seventh): Fix "Could not save: Quotation not found" after uploading a quotation PDF

**Upload:** `crm/`, then press **Ctrl+Shift+R** once.

- **What went wrong:** a TMS quotation loaded with **Load From PDF** kept the record number stored inside the PDF. When that quotation was not in the CRM (made on another computer, deleted, or never saved), **Save Quotation** tried to update a quotation that does not exist and showed "Quotation not found".
- **Now, after you upload a PDF (TMS and APJ):**
  - If the quotation is in the CRM (found by its record or by its **quotation number**), Save updates that same quotation — no duplicate.
  - If it is not in the CRM, Save makes a **new** quotation.
  - If the quotation was deleted while you were editing, Save makes a new one instead of showing the error.

---

# Update — 18 Dec (sixth): Quantity in the engineer's price request view

**Upload:** `crm/`, then press **Ctrl+Shift+R** once.

- The engineer's price request table now also shows **Qty** (with the unit, e.g. "12 nos"), after Brand.
- Columns: Product · Brand · Qty · Price · Discount · Net price · Lead time · Status.

---

# Update — 18 Dec (fifth): Simple price request view for engineers

**Upload:** `crm/` (and `api/` if you did not upload the 18 Dec fourth update), then press **Ctrl+Shift+R** once.

- **Sales engineers** now see a short table for each price request: **Product · Brand · Price · Discount · Net price · Lead time · Status**.
  - **Net price** is worked out for them: price − discount %, e.g. ₹1,600 − 5% = **₹1,520**.
  - **Lead time** is the answer's lead time. If none was typed, it is the supplier's lead time, or the one they asked for.
  - **Status** shows Approved / Rejected (with the reason) / waiting, and keeps the **Ask revised price** button.
- Category, type, monthly volume, list / existing / asked price and priority are hidden from engineers. The supplier name and cost were never shown to them and still are not.
- **Withdraw request** and **⏰ Remind admin** stay as before.
- Admins, Managers and the CEO keep the full table, including the Price and Lead time columns.

---

# Update — 18 Dec (fourth): Price requests show the price and lead time

**Upload:** `api/` and `crm/`, then press **Ctrl+Shift+R** once.

- Every price request table now has two more columns, **Price** and **Lead time**, next to "Asked":
  - **Price:** the approved price in green. With a discount it also shows "− 5% = ₹1,520 net". A price waiting for approval shows grey as "proposed". Rejected items show "—".
  - **Lead time:** ⏱ the answer's lead time. If none was given, the column shows the supplier's lead time, or the one the engineer asked for, labelled so you can tell.
- **When approving without typing a lead time,** the supplier's lead time (or the one asked for) is now saved with the answer. The engineer always gets a lead time.
- **Older answers** that were approved without a lead time now show the supplier's lead time too.

---

# Update — 18 Dec (third): Quotation mails remember your text and CC, logo under the regards

**Upload:** `api/` and `crm/`, then press **Ctrl+Shift+R** once. Two new small files: `api/assets/mail-logo-tms.png` and `api/assets/mail-logo-apj.png` (the logos for the mail).

## 1. Change the text and CC once — every next mail has them (TMS and APJ separately)
- In the quotation **✉ E-mail** window (Managers, Admins and the Super Admin):
  - **💾 Remember CC for TMS (or APJ) quotation mails** — the CC addresses come in by themselves in every next mail of that company. They show as "always CC: …".
  - **💾 Save text & CC for every TMS (or APJ) quotation mail** — saves your changed text, subject and CC together.
- This customer's name, Kind Attn, quotation no. / subject, date, total and your regards are turned back into blanks automatically. Every other quotation gets its own details with your new text.
- TMS and APJ, and Quotation / Confirmation mails, each keep their own text and CC.
- Under the CC box, **"Used before"** shows the CC addresses used earlier. Click one to add it.
- Your own e-mail is still added to CC as before.

## 2. Company logo under the regards
- An **APJ** quotation mail gets the **APJ logo** under "Thanks & Regards …"; a **TMS** one gets the **TMS logo**. It is inside the mail itself, not an attachment.
- **📧 Open in Outlook (laptop app):** the logo is in the mail automatically.
- **Gmail / Outlook in the browser:** press **⧉ Copy mail with logo**, then in the mail press Ctrl+A and Ctrl+V. The text comes in with the logo. (A Gmail link cannot carry pictures, so this copy step is needed.)
- The mail window shows a small preview: "The TMS logo is added under your regards in the mail."

---

# Update — 18 Dec (second): Quote follow-up reminders, Auto PO, reading PO photos and scans

**Upload:** `api/` and `crm/`, then press **Ctrl+Shift+R** once.
- **New files:** `api/controllers/AutoPoController.php`, `crm/auto-po-app.js`, and the folder `crm/vendor/tesseract/` (the free text reader for photos, about 13 MB; it runs in the browser and needs no outside website).
- **Database:** two new tables (QuoteReminder, AutoPoLine) are added by themselves.
- **E-mail from the CRM:** uses the server's mail. If "Send e-mail" says the server cannot send, add `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER` and `SMTP_PASS` to `api/.env` (e.g. your Hostinger mailbox), or use **Open in mail app**.

## 1. Quote tracking — follow-up reminder alerts
- **Every morning (9:30)** a "📞 Quotes to follow up" alert lists quotes with no follow-up for 7 days or more. Engineers get their own quotes; Admins, Managers and the Super Admin get everyone's.
- **Change the number of days:** Admins choose the days in the Quote tracking tab and press **💾 Use for the daily alert**.
- **⏰ Remind** on any quote:
  - Pick a date (Tomorrow / 3 days / 1 week / 2 weeks, or any date) and a time, and add a note.
  - At that time a "⏰ Follow up" alert goes to the quote's engineer and to you. Clicking the alert opens the quote in Quote tracking.
  - The reminder shows on the quote: **✓** marks it done, **×** removes it.

## 2. Auto PO (Vendors → 🧾 Auto PO)
- **Found by itself:** customers' regular items that run low are added to an "items to order" list. These are key customers' regular moving items below the low-stock limit, and regular items short of what the customer usually takes.
  - Each line shows the customer, why it was added, the stock now and a suggested quantity.
  - The vendor and price are filled in from the vendor's price list, the last PO, or a vendor of that brand.
  - The check runs when the page opens (at most every 3 hours), with **🔄 Check low stock now**, and every morning. A 9:30 alert "🧾 Items to order" goes to Managers, Admins and Accounts.
- **Add your own items:** **＋ Add item** by hand, or **⬇ Template** → fill it in → **⤒ Upload Excel**. You see every row first; rows with problems are skipped.
- **Edit and delete:** change qty, price, vendor and TMS/APJ right in the row. **✎** edits everything, and **×** (or "Delete ticked") deletes.
  - An auto-found line that you delete is not suggested again for 30 days. "Deleted (auto)" can put it back.
- **Raise PO:** tick the items, set GST % and "required by", then press **Raise PO**. You get one purchase order per vendor (and per TMS/APJ), in the usual PO format, with each line showing which customer it is for.
- **Send it:** **✉ Send e-mail** sends the PO to the vendor with the PDF attached and the items as a table in the mail, and marks the PO "Sent to vendor". You can also use **Open in mail app** (downloads the PDF), **📄 PDF** or **✎ Edit PO**.
- While a raised PO is not received or cancelled, that item is not suggested again for that customer.

## 3. Orders — PO photo or scan is read and fills the items
- In a New order with type **Purchase order**, choosing a **photo (JPG / PNG) or a scanned PDF** of the customer's PO now reads the text in the picture. It fills in:
  - item code, description, qty and price for every line;
  - the PO number and the customer.
- The progress shows while it reads (the first time takes a little longer).
- PDFs with text inside are read as before. Always check the lines: a picture is never read 100% perfectly.

---

# Update — 18 Dec: Screenshot thumbnails, CEO Desk quote tracking, supplier mail as a table, order item search

**Upload:** `api/` and `crm/`, then press **Ctrl+Shift+R** once. No new files and no database changes.

## 1. Pasted screenshots show as thumbnails (every page)
- Take a screenshot and press **Ctrl+V** in any text box (task description, notes, replies…). A **thumbnail now shows right under the box** straight away.
- **Tap a thumbnail** to see it big. **×** on a thumbnail takes that screenshot out of the text.
- Several screenshots show side by side, numbered 📷 1, 📷 2…
- The link stays in the text, so after saving the picture still shows wherever the text is shown.

## 2. CEO Desk — 🎯 Quote tracking (new tab)
- Follows every quote **from the price → quotation → follow-up → order**.
- **Tiles** (click one to filter):
  - Waiting for price
  - Priced — no quotation yet (CEO Desk items)
  - Open
  - ⚠ Needs follow-up
  - PO received
  - Closed / lost
- **Each quote shows:**
  - days since it was given;
  - the last follow-up and how many days ago (red **"⚠ follow up now"** when over the limit, 7 days by default; choose 3–30);
  - the latest note;
  - the CEO Desk number it came from;
  - an order the customer placed after the quote.
- Change the follow-up status right there. **💬 Notes** opens the quotation's notes.
- Also shows the win rate, open quotes by age (0–7, 8–15, 16–30, 31–60, 60+ days), a **Person-wise** summary, filters (person, TMS/APJ, only CEO Desk quotes, dates, search) and **⬇ CSV**.
- Admins, Managers and the Super Admin see everyone's quotes; others see their own.

## 3. Supplier request message as a table
- After **Create supplier requests**, each supplier's message is now a **table**: S.No, Item code, Description, Brand, Qty, Unit, plus empty **Your price / Discount % / Delivery** columns for the supplier to fill.
- You can edit the opening lines, the closing line and the qty, and **×** leaves an item out.
- **⧉ Copy as table**: paste into Outlook / Gmail (Ctrl+V) and it arrives as a real table.
- **✉ E-mail**: opens the mail and copies the table. In the mail press **Ctrl+A, then Ctrl+V** to replace the text with the table.
- **WhatsApp**: sends the same rows as text lines.
- **⬇ Excel**: downloads the table to attach.
- **✎ Plain text**: switches back to the old editable text.

## 4. Orders — item name search made easy to find
- A **full-width "Item search" bar** now sits above the filters. As you type, it **suggests matching items** with how many orders have each.
- Pick one, or just type: you get the orders that have that item. **Each order shows the matching item lines** (code, name, qty, ✓ supplied) under the customer, plus the item totals and monthly movements.
- The normal **Search** box also shows the matching items when it finds orders by item.

---

# Update — 17 Dec: Select and delete products; assign work from Chat

**Upload:** `api/` and `crm/`, then press **Ctrl+Shift+R** once.
- One new file: `crm/products-bulk.js`.
- One new column (ChatMessage.taskId) is added by itself.

## 1. Products — select several and delete (Super Admin)
- **Tick boxes:** every product on the Products page has a tick box next to its item code. The box in the **Item code** header ticks every product on the page.
- **Bar:** ticked rows turn red. A bar shows **"N products selected"** with their codes, **🗑 Delete selected (N)** and **Clear**.
- **Delete:** lists the products and asks you to type the number to confirm.
  - Old **quotations and orders keep the item name and code** (only their link to the product is cleared).
  - **Stock items are not deleted** (do that on the Stock page).
- Only the Super Admin sees the tick boxes, as with deleting orders and stock. Each delete is in the activity log.

## 2. Chat — "＋ New…" dropdown and assigning work to the internal team
- **The dropdown** (Managers, Admins and the Super Admin) is at the top of the Chat list:
  - **💬 New message** — the "Send to" list.
  - **📋 Assign work to the team** — choose the person, write the work, details, due date and priority.
  - **📂 Work I assigned** — everything you gave out, with who, status, due date (overdue in red) and when. Tabs: Not done yet / Done / All. Click a row to open the chat with that person.
- **📋 Assign work** button at the top of every conversation, for that person.
- **What assigning does:**
  - The work goes into the person's **Tasks** queue, the same as the Tasks page, and they get the usual "New task assigned" alert.
  - A **work card** appears in the chat on both sides with its **live status** (To do → In progress → ✓ Done), priority, due date (⚠ when overdue) and an "Open Tasks" link.
- A due date in the past is refused. Sales users can still reply in chat but cannot assign work.

---

# Update — 14 Dec (tenth): Select several items on the Stock page

**Upload:** `api/` and `crm/`, then press **Ctrl+Shift+R** once. (This update also contains the other 14 Dec updates below.)

**Stock → All items**, for Admins and the Super Admin:
- **Tick boxes:** every item has a tick box next to its code. The box in the **Item** header ticks every item shown (use search / brand / place / status first to narrow it down).
- **Ticking:** ticked rows are highlighted. A bar shows **"N items selected"** with their codes. Ticks stay while you change filters ("… not in this view").
- **What you can do with the ticked items:**
  - **Set minimum stock…** — one reminder level for all of them.
  - **Set brand…** — one brand for all of them. It is refused if it would make two items the same (same brand + same name).
  - **⬇ Download (Excel)** — code, name, brand, description, hand / total / on order / free, minimum, net price.
  - **🗑 Delete (N)** — **Super Admin only**. Lists them and asks you to type the number of items to confirm; deletes them with their stock history.
  - **Clear** — untick all.
- Sales users don't see the tick boxes. Every bulk change is written in the activity log.

---

# Update — 14 Dec (ninth): Key customers' low stock on the Stock page

**Upload:** `crm/`, then press **Ctrl+Shift+R** once. (This update also contains the other 14 Dec updates below.)

- The **Stock page** now has a red **⭐ Low stock for key customers** box above the stock figures.
- **What it lists:** each regular moving item of a key customer that has less than the low-stock limit in stock (50 unless changed in Supplied master).
- **Each item shows:**
  - the item code / name / brand;
  - which **key customers** take it;
  - **stock now** ("15 left");
  - how much **they take per month**;
  - roughly **how long the stock lasts** (e.g. "2 months").
- **Buttons:**
  - **±** opens Add / adjust stock for that item.
  - **Show** filters the stock list to it.
  - **Regular moving items →** opens Supplied master.
- **In the stock list itself,** those items carry a red tag **"⭐ low for <customer>"** under the name (hover to see how much each customer takes a month).
- The box only appears while something is low. It disappears by itself once the item is restocked above the limit.
- Same list as the Dashboard card and the 9:30 "⭐ Low stock for key customers" alert.

---

# Update — 14 Dec (eighth): Key customers' low stock on the Dashboard

**Upload:** `crm/`, then press **Ctrl+Shift+R** once. (This update also contains the other 14 Dec updates below.)

- The **Dashboard** has a second card under 🚚 Pending supplies: **⭐ Low stock for key customers**.
- **The card shows:**
  - how many of your key customers' regular moving items are below the low-stock limit (50 unless changed);
  - how many regular items and key customers there are.
- **Each low item shows:** the key customer, the item (code, brand), **stock now** ("20 left"), how much the customer **usually takes per month**, and the last supplied date. Click a line to open Supplied master → 🔁 Regular moving items.
- **When there's nothing to list:**
  - Nothing low: "✓ Every regular item of your key customers has 50 or more in stock".
  - No key customers marked yet: it explains how (☆ in Supplied master → Regular moving items).
- It is the same list as the 9:30 "⭐ Low stock for key customers" alert.
- Also: the Pending supplies card now says "1 item / 1 order" instead of "1 items / 1 orders".

---

# Update — 14 Dec (seventh): Ordered / Supplied with dates, delete items, pending supplies, regular moving items, key customers, break button in the top bar

**Upload:** `api/` and `crm/`, then press **Ctrl+Shift+R** once. (This update also contains the other 14 Dec updates below.)
- One new file: `crm/dash-supply.js`.
- One new column (Customer.isKey) is added by itself.

## 1. Inside an order: select and delete items
- In the order window every item has a **tick box**. Tick one or more, then press **🗑 Delete N items** at the top of the materials list.
- Supplied quantities of deleted items go back into stock.
- The order's status follows what is left.
- Everything can't be deleted this way; to remove a whole order, delete the order.
- Allowed for the order's engineer and Managers / Admins, same as editing the order.

## 2. Ordered / Supplied with dates, pending days, Save at the top right
- **Ordered / Supplied switch** on every item:
  - **Supplied** asks for the **quantity** (change it for a partial supply) and the **date supplied**.
  - The date can't be in the future or before the order date.
- **Days on each item:**
  - "Supplied in 15 days" (order date to supply date);
  - or "Pending · 20 days since order";
  - or "2 pending · 20 days since order" for a partial supply. It turns red after 15 days.
- **Save button** at the **top right** of the materials list. It stays in view while you scroll the order window. The old Save at the bottom is still there.
- **Order list:** the Materials column shows "pending N days" for orders not fully supplied. The Delivery filter has **"Not fully supplied (pending + partly)"**.
- **Dashboard:** a **🚚 Pending supplies** card shows items not fully supplied, oldest first, with "pending N days" and "partly supplied". Click a line to open its order. Engineers see their own orders; Admins and Accounts see all.
- **Every morning (9:30):** a **🚚 Pending supplies** alert with the count, the partly-supplied count and the oldest items. It opens the not-fully-supplied orders.
- **Supplied master:** partly supplied lines now appear too, with their supplied quantity.

## 3. Regular moving items + key customers + low-stock alert
- **Supplied master → 🔁 Regular moving items:**
  - items supplied to the same customer in **3 or more different months of the last 12** (Orders page + uploaded old supplies);
  - shows months, times, quantity, per month, last supplied and stock now.
- **⭐ Key customer:** press ☆ next to a customer to mark them (Admins). Tick **"Only key customers"** to see just theirs.
- **+ Regular list** adds the item to that customer's regular items, so the existing restock reminders on the Orders page also cover it.
- **Low stock:** when a key customer's regular item has **less than 50 in stock**, it shows **LOW** and the CRM sends a **⭐ Low stock for key customers** alert every morning. The limit (50) can be changed there.

## 4. Break button moved to the top
- The ☕ **Take a break** / break-timer button now sits in the **top bar**, next to the bell, in its own space. The bar's buttons move aside for it, so it no longer covers any text or button on the page.
- On a phone it shows just the ☕ icon.

---

# Update — 14 Dec (sixth): Select several orders and delete them at once

**Upload:** `api/` and `crm/`, then press **Ctrl+Shift+R** once. (This update also contains the other 14 Dec updates below.)

- **Orders page, Super Admin:** every order now has a **tick box** next to the ▸ arrow, and the header has **tick all** (every order shown with the current filters / search).
- **Ticking:** ticked orders are highlighted in red, and a bar shows **"N orders selected"** with their numbers, **🗑 Delete selected (N)** and **Clear selection**.
- **Deleting:**
  - The CRM lists the orders and asks you to **type the number of orders** to confirm, so a wrong click can't delete them.
  - Each order is deleted exactly as the single 🗑 button does: its items and file are removed, supplied lines are put back into stock, and the delete is written in the activity log.
  - A green note lists the deleted order numbers.
- **Who can:** only the Super Admin. Admins and others see no tick boxes, as before. The single-order 🗑 button is still there.

---

# Update — 14 Dec (fifth): Bulk Excel upload of stock descriptions

**Upload:** `api/` and `crm/`, then press **Ctrl+Shift+R** once. (This update also contains the other 14 Dec updates below.)

**Stock → 📖 Code & description** has two new buttons:
- **⬇ Description template:** an Excel file of your stock items (Item code, Brand, Item name, Item group, Description).
  - It follows the filters on screen: pick a brand and/or tick "Only items without a description" to get just those.
  - Write or correct the **Description** column.
- **⬆ Upload descriptions** (Admins): choose the file, and it is **checked first**. Each row is shown with its current description, the new one from the file, and what will happen:
  - **Will change**
  - **Not in stock** (code not found)
  - **Kept** (already has one, when "Only fill items that have no description" is ticked)
  - **Repeated row** (the first row for an item wins)
  - **Blank — skipped**
  - **Same as now**
- Nothing is saved until you press **Save N descriptions**.

**Matching:**
- By item code, ignoring spaces, dashes and capitals ("APKT 1604" = "APKT-1604").
- A row with no code is matched by brand + item name.
- Only the description changes. A blank description never deletes one.

**Any sheet works**, e.g. a supplier price list, if it has a code column (Item code / Code / Part no. / SKU…) and a description column (Description / Specification / Details…). Every sheet in the file is read.

Each upload is saved in the activity log.

---

# Update — 14 Dec (fourth): Stock confirmation, descriptions, no duplicates, code & description list

**Upload:** `api/` and `crm/`, then press **Ctrl+Shift+R** once. (This update also contains the other 14 Dec updates below.)
- One new file: `api/includes/StockGuard.php`.
- One new table (StockPending) and four Stock columns (description, addedFrom, confirmedById, confirmedAt) are added by themselves.

## 1. Nothing goes into Stock by itself any more
- **What waits:** new item codes from **price requests** (when approved), **quotations**, **orders**, **purchase orders** and the **Products** page still go into Products. They no longer go into Stock.
- **Where they wait:** in a yellow **"Waiting for stock confirmation"** box at the top of the Stock page.
- **Each row shows** where the item came from (e.g. "Quotation TMS/2026/0037-AU", "Order ORD-…", "Price request PR-… · customer"), who and when, and "asked 2×" if it came up again.
- **An Admin can:**
  - **correct the item first:** code, name, brand, minimum stock;
  - write the **description** (needed);
  - then press **✓ Add to stock**.
- **"= Same as…":** the item is already in stock under another code, so it's linked and nothing new is added. When the CRM spots the match itself, the button shows the code ("= Same as APKT1604").
- **"✕ Not a stock item":** e.g. bought for one order only, with a reason. It's never asked again unless you press **↺ Ask again** on the "Not stock items" tab.
- The **Added** and **Not stock items** tabs keep the record: who decided, when, and why.
- **Goods received with "Inward from supplier"** still go into stock straight away, because the goods are physically there.

## 2. Orders page — the same confirmation
- The "new item typed in on orders — confirm the code" box now needs a **description** as well as the code check / correction.
- After confirming, the item goes into Products and waits on the Stock page.
- An Admin can tick **"Add to Stock now"** to add it straight away (still checked for duplicates).

## 3. No duplicates in Stock
- **Same code written differently** is refused everywhere: "APKT1604", "apkt-1604" and "APKT 1604" are one code. That covers + Add stock, Add item, Edit, the confirmation box, "Add to Stock now" and Excel upload (upload updates the existing item instead).
- **Same brand + same name under another code** is also refused, with a message naming the existing item.
- Duplicates already in stock from before are listed in a red **"possible duplicates"** box, with ✎ to correct one of them.
- **Edit item:** the item code can now be corrected while the item has no stock history. The description can always be edited.

## 4. Brand-wise and item-code-wise descriptions
- Every stock item has a **description**: shown under the item in All items and Brand-wise, and searchable.
- New tab **📖 Code & description:**
  - every brand with its items by item code: name, description, qty, net price, and who added / confirmed it;
  - search, brand filter, and **"Only items without a description"** to fill in the missing ones (✎).
- The **Brand-wise Excel** now has a Description column.

---

# Update — 14 Dec (third): Import company data — big backup files now upload

**Upload:** `api/` and `crm/`, then press **Ctrl+Shift+R** once. (This update also contains the other 14 Dec updates below.)

- **The problem:** importing a big backup (e.g. a 22 MB .zip) showed "Please choose a backup file (.json) to import".
  - The server only accepts files up to its PHP upload limit (often 2 MB per file / 8 MB per request).
  - With a bigger file, PHP silently drops the whole upload.
- **The fix:** **Import company data…** now sends the file in small pieces (a little under the server's limit, e.g. 1.4 MB).
  - It shows "Uploading … 45% (10.1 of 22.5 MB)". The server joins the pieces and then imports as before.
  - Records with the same ID are updated, new tables and columns are created, and uploaded photos and documents are restored. Nothing is deleted.
- **No hosting settings need changing.** Files up to 1 GB work.
- **Clearer error messages:**
  - A file bigger than the server limit sent the old way now says so instead of "choose a file".
  - A stopped upload says to start again.
- Unfinished pieces wait in `api/storage/backup-upload/` (blocked from the web) and are deleted after a day.

---

# Update — 14 Dec (second): Monthly attendance as a calendar

**Upload:** `api/` and `crm/`, then press **Ctrl+Shift+R** once. (This update also contains everything from the first 14 Dec update below.) One new file: `crm/attendance-calendar.js`.

- **Attendance → All employees** (Admins) has a new **📅 Monthly attendance** calendar:
  - one row per person and one column per day of the month (with the weekday letter), plus totals at the end: present, half days, absent, leave, not marked, hours;
  - each day is coloured and lettered: **P** present, **P✍** present marked by admin, **½** half day, **A** absent, **L** leave, **L?** leave asked (waiting), **–** not marked, **S** Sunday;
  - today is outlined in orange.
- **Using it:**
  - Hover over a day to see the in / out time and hours.
  - Click a day to open it in **Mark attendance** below, ready to mark.
  - It follows the month, year and department picked above.
  - **Find a person**, **⬇ Excel (CSV)** and **🖨 Print** (A4 landscape) are at the top.
- **Everyone** (sales staff too) sees **My attendance calendar** on the Attendance page:
  - their own month, Monday to Sunday, with the status of each day and the in–out times;
  - totals for the month;
  - **‹ ›** to move between months.
- Admins see their own calendar on the **My attendance** tab.

---

# Update — 14 Dec: Mark present / absent by hand (with admin control), item totals and monthly movements on Orders, item search

**Upload:** `api/` and `crm/`, then press **Ctrl+Shift+R** once. Three new Attendance columns (markedById, markedAt, markedReason) are added by themselves.

## 1. Attendance — mark present / absent by hand
Go to **Attendance → All employees**, then the **Mark attendance** box. Pick the day.
- **Mark present:** for someone who forgot to punch in, or whose phone or GPS wasn't working.
  - Type the in time and out time, plus the reason.
  - It is saved as a normal present day, so the monthly summary and payroll count it.
  - The row shows "Present (marked) · marked by <name> — <reason>".
- **Mark absent** (loss of pay), **Leave…** and **Half day…** work as before.
- **Edit / Undo:** change the times of a hand-marked day, or remove it. A day the employee punched in themselves cannot be changed or removed here.
- **Many at once:** tick people (or **Tick all not marked**), then **Mark ticked present** or **Mark ticked absent**, with one time and one reason for all.
- **Admin control:** the Super Admin presses **Change** on the rules line and sets:
  - **Who can mark:** Admins and Super Admin, or Super Admin only.
  - **How many days back** Admins can mark (default 31). Older days are locked for Admins; the Super Admin can always mark them.
  - **Reason needed** for present and absent (on by default).
- Sales users can never mark. A future day can't be marked present. Every mark is saved in the activity log with who did it.

## 2. Orders — item totals and monthly movements
- Type in the new **Item name / code** box on the Orders page (e.g. "APKT 1604" or "end mill 10"). Every word must match.
- The order list shows only the orders that have that item.
- A box above the list shows:
  - **Totals:** ordered, supplied, pending (per unit, e.g. 20 PCS), total value, number of orders and customers, and the current stock.
  - **Monthly movements:** for each month, the ordered qty, number of orders, order value, supplied qty, and stock in / stock out from the Stock page, plus a total row. It covers the last 12 months, or the From–To dates you pick.
  - **Items found:** each matching item with qty, supplied, pending, average rate and value.
  - **Top customers** for that item.
- The other filters (dates, engineer, TMS / APJ, brand) also apply to the totals.

## 3. Orders — search by item name
- The normal **Search** box now also finds orders by an item's name or code, as well as order no., customer and PO no.

---

# Update — 10 Dec (second): CPC graph always on page 1 of the trial comparison PDF

**Upload:** `crm/`, then press **Ctrl+Shift+R** once. (This update also contains everything from the first 10 Dec update below.)

- **The CPC graph is now always on page 1.**
  - If the table and graph fit together, the graph goes under the table.
  - Otherwise the graph goes right under the customer details, and the table carries on onto page 2.
- **Page 2:** the rest of the table (if any), the cost-reduction banner, the remarks, the cost savings summary, and the other graphs side by side.
- **Auto text size** still keeps a normal report on 2 pages.
  - If you choose 12–16 pt, or every row of the table is filled, the report can run to 3 pages.
  - The CPC graph stays on page 1 either way.

---

# Update — 10 Dec: Users + HR in one page (DAU / DEL codes, e-mail reuse, dashboard) and a bigger trial comparison PDF

**Upload:** `api/` and `crm/`, then press **Ctrl+Shift+R** once. Four new columns on User (originalEmail, originalEmployeeCode, exitCode, exitAt) are added by themselves.

## 1. Users page (Users and HR are now one page)
- **Admin → Users** now has three tabs: **📊 Dashboard**, **👥 Users** and **🗂 HR details**.
- The separate **HR** menu item is gone. Old `/hr/` links open the HR details tab.
- **+ Add user** opens the full HR form. The user is only created when **every HR detail and all 7 documents** are filled in (Aadhaar, PAN, bank passbook, photo, 10th, 12th, degree).
  - The old quick "name + e-mail + password" form is switched off.
- **Deactivate:**
  - The employee code becomes **DAU-1001**, then DAU-1002, and so on.
  - The e-mail changes to e.g. `name-dau-1001@tms.com`.
  - The person can't log in, and **their e-mail is free for a new person**.
- **Delete:**
  - The code becomes **DEL-1001** and the e-mail is freed the same way.
  - Their quotations, meetings, attendance and payroll keep their name.
  - Deleted users are listed under **Deleted (DEL)**.
- **Numbers are never reused.** Every DAU / DEL number is new. The old employee code (e.g. TMS-001) stays reserved and is never given to a new joiner.
- **Reactivate / Restore** gives back the old e-mail and old code.
  - If a new person already has that e-mail, the CRM asks you for a different e-mail.
- **Dashboard:**
  - Counts: active, deactivated, deleted, joined this year, documents missing, never logged in. Click a count to see those users.
  - A joined-and-left chart for the last 12 months.
  - Users by role, department, company and employment type.
  - Birthdays and work anniversaries in the next 30 days.
  - The list of DAU / DEL exits.

## 2. Trial comparison PDF
- The comparison screen has a new **PDF report layout** box:
  - **Text size:** Auto, or 10 / 11 / 12 / 13 / 14 / 16.
  - **Graph size:** Medium, Large or Full width.
  - **Graph position:** Left, Centre or Right.
- **Auto** picks the biggest text that keeps the report on **2 pages**. Rows left blank are no longer printed.
- **Page 1:** details, comparison table, the **CPC graph** (when there is room under the table), and the red cost-reduction banner.
- **Page 2:** cost savings summary and the graphs: the cost-per-year graph, inserts used, and the CPC graph if it did not fit on page 1. Graphs sit side by side when that makes them bigger.
- **Limits of bigger text:**
  - With a long table, Auto stays around 8–9 pt. That is still bigger than before (about 7 pt).
  - Choosing 12–16 makes the text much bigger, but a long table then runs onto a third page.

---

# Update — 8 Dec (second): Excel upload for Orders and Quotations

**Upload:** `api/` and `crm/`, then press **Ctrl+Shift+R** once. One new column (CustomerOrder.importedAt) is added by itself.

**Where:** **⬇ Template / ⬆ Upload Excel** next to the title on the **Orders** page, and in the top bar of the **Quotations** page (next to 📊 Dashboard).

**How the sheet works:** **one row per item.** Rows with the same **Order no. / Quotation no.** become one order / quotation. Leave the number blank and rows with the same customer + date + company become one, and the next number is given.

The upload is checked first — you see each order / quotation with its items and value, and any problems by row. Nothing is saved until **Save**.

1. **Orders** — order no., date, customer, TMS / APJ, customer PO no., engineer, item code, product, brand, qty, unit, rate, **supplied date**, notes.
   - **Your old order number** is kept.
   - **Supplied date:** a line with a supplied date is marked supplied on that date. An order with every line supplied is marked delivered.
   - **Supplied master:** those supplied lines also show there.
   - **Stock:** uploaded (old) orders never take anything out of stock.
   - **New item codes** wait for a Manager / Admin to confirm the code, as with typed orders.
   - **Invoices** are not created from the sheet, so old invoices don't appear as unpaid in Accounts.
2. **Quotations** — quotation no., date, customer, TMS / APJ, engineer, kind attn, subject, item code, product, brand, qty, unit, rate, disc %, delivery / lead time, item notes, payment terms, validity.
   - **Numbering:** your old number is kept. A blank number gets this year's next number with the engineer's initials.
   - **Signature:** the quotation is signed by the engineer with the right company name.
   - **Brand:** written after the description ("6 mm end mill — Zecha"), so the Quotation dashboard counts it.
3. **Safety checks:**
   - A number already in the CRM is refused, so uploading the same file twice does nothing.
   - A customer not on the Customers page is shown as a problem.
   - Engineers can upload their own; only Admins can give orders / quotations to other engineers.

---

# Update — 8 Dec: Supplied master, Quotation dashboard, CPR template + upload on top, more Excel uploads

**Upload:** `api/` and `crm/`, then press **Ctrl+Shift+R** once. Keep `api/uploads/` and `api/.env`. No new phone app needed. The new table (SupplyRecord) is created by itself.

1. **Orders → 📦 Supplied master** (new page) — what we supplied to which customer, and when.
   - **What's in it:** every item marked **supplied on the Orders page** (supplied date, qty supplied, rate, value, invoice no., order / PO no., engineer), plus **old supplies from the Excel template**.
   - **Adding old data:** **⬇ Template** → fill one row per item supplied (date, customer, item code, product, brand, qty, rate or value, invoice / DC / PO no., company, engineer) → **⬆ Upload Excel**.
     - The upload is checked first: new / problems per row. Nothing is saved until **Save**.
     - Uploading the same rows twice is refused.
     - The customer doesn't have to be in Customers already; it's linked when the name matches.
   - **Views:** **Item lines** (newest first), **Customer-wise** (value, items, last supplied — tap a customer to see everything supplied to them) and **Item-wise** (qty, customers, value).
   - **Filters:** customer, item / brand / invoice no., dates, TMS / APJ, from Orders or uploaded. **⤓ Excel** gives the same list.
   - **Who sees what:** engineers see the supplies of their own customers. Admin / Super Admin can remove a wrongly uploaded line.
2. **Quotations → 📊 Dashboard** (new page, orange button in the top bar of the Quotations page).
   - **Period:** This month / Last 3 months / This financial year / Last 12 months / All time, or any dates.
   - **Filters:** TMS / APJ, brand, customer, engineer, value from–to.
   - **Number boxes:** quotations, total value, average, customers, brands.
   - **Date-wise:** chart by month (by day for short periods). Tap a bar for that month.
   - **Brand-wise, Customer-wise, Engineer-wise, Value-wise** (under ₹50k / ₹50k–1 L / ₹1–5 L / ₹5–10 L / over ₹10 L) — tap any bar to filter by it.
   - **The quotation list:** with brands and **👁 Preview** of the PDF.
   - **Where the brand comes from:** the product list, or the "… — Brand" text in the item description.
   - **Who sees what:** engineers see their own quotations.
3. **CPR → ⬇ Excel template / ⬆ Upload Excel at the top of the page.**
   - Before, they were only on the reports tab and only for managers.
   - Engineers can upload too; their rows are put under their own name.
   - Re-uploading the same sheet updates instead of duplicating.
4. **Excel template + upload on more pages:**
   - **New this time:** **Meetings** (past visits / calls with summary and next follow-up) and **Supplied master**.
   - **Already had it:** Customers, Vendors, HR, Tasks / CEO Desk, Appointments, Petty cash, Accounts, CPR, Products, Stock, Price requests, Sales report, Outstanding days.
   - **Without an Excel upload (on purpose):** pages that hold files (catalogues, documents), settings, approvals, and records that need their own steps (trials, orders with PO files, quotations, leave, attendance).

---

# Update — 7 Dec (second): quotation "Authorised by" list readable

**Upload:** `crm/`, then press **Ctrl+Shift+R** once.

- On the dark APJ quotation, the open **Authorised by** / **Designation** list showed white text on white, so the names could not be read. It now shows light text on dark (APJ) and dark text on white (TMS).
- Every pick-list in dark mode gets the same fix.

---

# Update — 7 Dec: quotation "Authorised by" pick-list, price request supplier pick-list + net boxes + margin, approved price on Products and Stock

**Upload:** `api/` and `crm/`, then press **Ctrl+Shift+R** once. Keep `api/uploads/` and `api/.env`. No new phone app needed. New product columns are added by themselves.

1. **Quotation (TMS and APJ) → Authorised by / Designation are pick-lists.**
   - **Authorised by** lists every user. Picking a name fills in that person's **designation**, from the user's profile / organization chart.
   - **Designation** lists everyone's designations plus the usual ones (Director, Sales Manager, Sales & Application Engineer…).
   - **✎ Other — type it** on both lets you write anything.
   - Saved quotations, drafts and the PDF work as before.
2. **Price requests → Supplier is a pick-list of your Vendors.** Choose one, or **✎ Other — type the name** for a supplier not in Vendors. "Use this supplier" (from supplier quotes) still fills it.
3. **Customer net box** next to the customer price and discount: e.g. ₹2,978 − 15% = **₹2,531.30**.
   - Under it, the **margin** against the supplier net: e.g. Margin ₹595.60 (23.5%).
   - Colours: green; amber under 10%; red for a loss.
4. **Supplier net box** next to the supplier lead time: e.g. ₹2,978 − 35% = **₹1,935.70** (it was a line of small text).
5. **Approved price → Products and Stock.**
   - **On the product:** when the Super Admin approves a price, it is kept on that product — price, discount, net, lead time, customer, PR number, date, and the supplier with their net.
   - **Products page:** shows "✓ Approved ₹2,531.3 net (₹2,978 − 15%)" under each product's price. Hover for the customer, date and PR number.
   - **Stock page:** has a new **Approved price** column.
   - **New codes:** an approved item code that was not in Products yet is **added to Products** (marked Custom, price = approved price, brand and category from the request).
   - **Prices are not overwritten:** the product's own price and the stock net price stay as they are.
   - **Who sees the supplier:** sales engineers see the approved price but never the supplier.

---

# Update — 6 Dec: CEO Desk quotation → Quotations page in one step (TMS / APJ, lead time per item); Outlook opens the mail ready to edit, text unchanged

**Upload:** `api/` and `crm/`, then press **Ctrl+Shift+R** once. Keep `api/uploads/` and `api/.env`. No new phone app needed.

1. **CEO Desk → New quotation**
   - Choose **TMS or APJ** (as before).
   - Every item now has a **Lead time** box (e.g. Ex-stock, 2 weeks, 3–4 weeks — pick or type). It is also in **✎ Edit items** and shown in the item table.
   - **📄 Make TMS / APJ quotation** button on the CEO Desk item: opens the Quotations page with everything already filled in.
2. **Quotations page — type or paste the CEO Desk number** (CEO-2612-0004) in **"CEO Desk / price request no."**. It loads by itself; no button needed (pressing Enter or ⤓ Load works too).
   - **Company:** it switches to the right company, **TMS or APJ**, as chosen on the CEO Desk.
   - **Customer:** name, address and contact person are filled in.
   - **Every item:** code, product + brand, quantity, price, discount, and **lead time → Delivery**.
   - **Enquiry ref.** = the CEO Desk number. The quotation number is the right company's next number.
   - The **supplier's name is never put in the quotation** (before, the CEO Desk number sent the supplier where the brand should be).
   - Everything stays editable. Price request, Project, Tooled-up and Accessories numbers also load when typed or pasted.
3. **Quotation mail → 📧 Open in Outlook (laptop app)** — now always there (also with no attachments).
   - **What you get:** a mail file that Outlook opens as a **new mail, not a received one**. To / CC / subject / text / attachments are all there. **You can change the address and edit the text**, then press Send.
   - **The text is not changed any more.** The file now carries an HTML copy of the approved text, so Outlook shows it exactly — every line break, the spacing, 𝗯𝗼𝗹𝗱 letters. Before, it only had plain text, which Outlook "cleaned up" by removing line breaks.
   - **Tables:** a table pasted from Excel arrives in Outlook as a real table.
   - **Opening Outlook by itself:** after the first download, open the browser's download menu (⋯) and tick **"Always open files of this type"**. From then on, clicking the button opens Outlook directly.
   - **Which Outlook:** this is for the Outlook app (Microsoft 365 / Outlook 2016–2021, "classic"). The "new Outlook for Windows" may open such files read-only — use "Microsoft 365 Outlook (web)" there.

---

# Update — 5 Dec (second): paste a table from Excel into any note / description box

**Upload:** `crm/` (no server change this time), then press **Ctrl+Shift+R** once.

1. **Copy cells in Excel (or Google Sheets, or a table in Word / a web page) and paste into any note, description, remarks or mail text box, on every page.** It becomes a lined-up table:

   ```
   | Item              | Qty |    Price |
   |-------------------|----:|---------:|
   | Drill 6 mm TiAlN  |  10 | 1,200.00 |
   | End mill 10       |   5 |    2,450 |
   ```

   - **In the box:** number columns are lined up on the right. A cell with a line break in Excel stays one cell. Empty columns and rows are left out. The box grows to show the whole table, and Ctrl+Z takes the paste back.
   - **Font:** a box holding a table switches to an even-width font so the columns line up.
   - **On every other page:** wherever that note is shown later (meetings, orders, CEO Desk, …), it is shown the same way, lined up and in full, not cut to the 2-line preview.
   - **One-line boxes:** the rows are joined, e.g. "Ravi | Purchase ; Meena | Accounts".
   - **Plain text** pastes as before.
   - **Mail and PDF:** the table is plain text, so it pastes into the quotation mail as is. In a PDF it prints as plain lines.

---

# Update — 5 Dec: every form keeps what you type (drafts), Back no longer loses typing, quotation Preview, bold / italic / underline and automatic numbering in notes and in the quotation mail

**Upload:** `api/` and `crm/`, then press **Ctrl+Shift+R** once. Keep `api/uploads/` and `api/.env`. No new phone app needed (1.0.15 is current).

1. **Every form keeps what you type — drafts on all pages.**
   - **What's kept:** while you type in any form, the typing is kept on that phone / computer:
     - pop-ups like Add customer, new invoice, new task or leave request;
     - "new …" pages;
     - note and description boxes.
   - **Pressing Back by mistake** (also a refresh, closing the app or the tab): open the same form again and what you typed is back.
     - A bar says **"📝 What you typed before is back — not saved yet"**, with **Throw away**.
   - **Saving clears it.** A Save / Submit / Send click followed by the server accepting it removes the draft. A failed save keeps it.
   - **It never overwrites anything:** a box is only filled back if it still holds exactly what it held when you started typing. Opening a different record, or one changed since, is left alone.
   - **Never kept:** passwords, search and filter boxes, file pickers and the sign-in page.
   - **How long:** drafts are kept 7 days, on that device only.
   - **Quotation page:** the whole quotation — customer, every item line, terms — is kept every 2 seconds.
     - Coming back puts it back, still editing the same quotation, with **"📝 Your unsaved quotation is back … Press Save when ready"** and **Throw away**.
     - Saving clears it.
2. **Saved quotations → 👁 Preview.**
   - Opens the quotation PDF right on the page (the same PDF that goes with the mail), with Download.
   - On both the TMS and the APJ lists.
3. **Bold, italic, underline — in the quotation mail and every note / description box.**
   - Select text and press **Ctrl+B** (bold), **Ctrl+I** (italic) or **Ctrl+U** (underline). Press again to undo, or Ctrl+Z.
   - With nothing selected, the word at the cursor is changed.
   - A small **B I U 1. •** bar appears over the note box you are typing in, for the phone.
   - **How it works:** note boxes can't hold real formatting, so the letters themselves become bold / italic letters (𝗯𝗼𝗹𝗱 𝘪𝘵𝘢𝘭𝘪𝘤 u̲n̲d̲e̲r̲l̲i̲n̲e̲).
     - They stay formatted when saved, on other pages, and in the quotation mail (Gmail, Outlook, mail app).
     - They also stay formatted when pasted into WhatsApp.
     - PDFs print them as plain letters, since the PDF fonts have no such letters. Before this, they would have gone missing.
   - Ctrl+U no longer opens the page source in note boxes.
4. **Automatic numbering in every note / description box.**
   - Type **"1. first point"** and press Enter → **"2. "** is put in by itself.
   - Enter on an empty number ends the list.
   - A new point in the middle renumbers the ones below.
   - **"1)"**, **"- "** and **"• "** work the same.
   - The **1.** / **•** buttons number or bullet the selected lines.

*If bold / italic letters ever save as "?" on your server, that table is still the old 3-byte UTF-8. In phpMyAdmin run `ALTER TABLE <table> CONVERT TO CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;` for it. The CRM's own tables are utf8mb4.*

---

# Update — 4 Dec: Outstanding in days (upload from Tally / Excel / JSON), price requests show how long they have waited

**Upload:** `api/` and `crm/`, then press **Ctrl+Shift+R** once. Keep `api/uploads/` and `api/.env`. No new phone app needed (1.0.15 is current). The new table is created by itself on first use.

1. **Accounts → Outstanding days** (new tab; Accounts team, Admin, Super Admin).
   - **Upload the pending-bills list from Tally.** In Tally: Display → Statements of Accounts → Outstandings → Receivables (or Payables) → Export. The upload takes Excel (.xlsx), JSON or XML. A CSV, or any other Excel / JSON with one row per bill, works too.
   - **What it reads from each bill:** party, bill no, bill date, due date and pending amount.
     - Company-name and title lines at the top are skipped, and so are total rows.
     - Tally's "Dr / Cr" amounts and its UTF-16 JSON files are read correctly.
     - Where the party name is only on a party's first bill, it is carried down to that party's other bills.
     - Old .xls files get a message asking for .xlsx. A file without an amount column gets a clear error message.
   - **Days for every bill:** days outstanding (from the bill date) and days overdue (from the due date).
     - A bill without a due date uses the bill date + the credit days you set (30 by default).
     - The days count on to **today** by themselves until you upload a newer file.
   - **Overview:**
     - Number boxes: total outstanding, overdue (and its %), average days, over 90 days and the oldest bill.
     - A coloured bar with **0–30 / 31–60 / 61–90 / 91–180 / 180+ days** boxes. Tap a box to see only the parties with bills of that age.
   - **Customer-wise list,** oldest bill first: amount in each day column and a "217 days" marker. Tap a customer to see their bills with days outstanding and days overdue. You can search, sort, and open the customer in the CRM (↗).
   - **⤓ Excel report** (party-wise + bill-wise), **⤓ Template**, **Clear**.
   - **Customers owe us / We owe suppliers** are uploaded and kept separately.
   - **Saved for everyone:** the last upload stays on the page for all users.
   - **Old-list warning:** a list more than 7 days old shows "upload a fresh export".
   - The Outstanding tab has a link to it.
2. **Price requests — how long each one has waited for a price.**
   - Every waiting request shows **⏳ 3 h / 2 days 2 h / 9 days**, coloured by age:
     - **green** under 1 day
     - **amber** 1–3 days
     - **orange** 3–7 days
     - **red** over 7 days, which also blinks gently
   - Each card has a matching coloured edge.
   - Above the list: **Waiting for a price: 1 Under 1 day · 1 1–3 days · 1 3–7 days · 1 Over 7 days · Oldest: TMS-PR-… — 9 days.** Tap a count to see only those requests.
   - Inside a request each item shows "⏳ waiting 2 days 2 h". Answered requests show "✓ Priced in 6 h".
   - The time keeps counting while the page is open. It uses the server's clock, so a wrong phone clock doesn't change it.
   - Engineers see this on their own requests.

---

# Update — 2 Dec (third): new look on every page, live tracking fixed, Dismiss on alerts fixed

**Upload:** `api/` and `crm/`, then press **Ctrl+Shift+R** once. Keep `api/uploads/` and `api/.env`. No new phone app needed (1.0.15 is current). This upload also carries the "2 Dec (second)" changes below.

1. **New look on every page.** Meetings & follow-ups and the 5 Payroll pages (Payroll, Dashboard, Advances, Recovery, Ledger) still had the old white menu. They now have the navy menu with both logos, like every other page.
   - The Quotation page menu is changed too. The quotation designer itself keeps its TMS / APJ look.
2. **Live tracking**
   - **Your zoom stays.** The map refreshes every 15 seconds; each refresh used to jump back to the whole-city view. It now stays where you zoomed or dragged it. Picking a person still zooms to them.
   - **The pin is the last good GPS fix.** A phone sometimes sends a rough guess from the mobile tower, up to several km off, which moved the pin to the wrong place. Rough fixes (worse than 150 m) are now skipped for the pin. "Last seen" still shows the phone's latest report.
   - **Cleaner trail.** The day's trail drops rough fixes, small jitter and impossible jumps (faster than 150 km/h), so it no longer zig-zags. The trail panel shows the km and the number of GPS points logged.
3. **Alerts & notifications — Dismiss now works**
   - **✕ on a pop-up** marks that alert read on the server, so it does not come back after a refresh or on your phone.
   - **Mark as read** on one alert (Alerts page) now stays read. Before, it was ignored once you had ever used "Mark all read".
   - **Dismiss all / Mark all read** now also clears the follow-up and appointment reminders. The red count in the menu (e.g. 50) stayed before.
   - **CEO Desk pop-up:** new **✕ Dismiss all** button notes every message at once.
   - Nobody can mark someone else's reminder read.

---

# Update — 2 Dec (second): quotation number follows TMS / APJ, units (Ltr, Kg…), supplier discount + lead time, live tracking pins spread out, new logo-based look, organization chart

**Upload:** `api/` and `crm/`, then press **Ctrl+Shift+R** once. Keep `api/uploads/` and `api/.env`. No new phone app needed (1.0.15 is current).

1. **Quotations**
   - **TMS ↔ APJ switch — the number follows.** Switching the company on a quotation you are typing now gives the other company's next number. Before, an APJ/2026/0057-RK number stayed on a TMS quotation.
   - The same happens when a saved quotation is moved to the other company. The engineer's initials stay.
   - **Unit next to MOQ / Qty**: Pcs, Nos, Set, Box, Pkt, Pair, **Ltr**, ml, Kg, g, Mtr, Roll (oil → Ltr).
   - The unit is saved with the item and shows in the preview, the downloaded PDF and the PDF attached to mails (e.g. "20 Ltr"). Plain pieces look as before.
2. **Price requests — supplier discount % and supplier lead time** next to the supplier price, in each item's answer.
   - The supplier's net price is shown (e.g. ₹1,200 − 10% = ₹1,080).
   - "Use this supplier" fills them from the supplier's quote.
   - They show on the approval line and go into the purchase order: rate, discount, delivery.
   - Engineers don't see them.
3. **Live tracking — people at the same place.** When several people are at one spot (e.g. 12 punched in at the office) their pins used to sit on top of each other: one pin showed for 12 people.
   - Now they spread in a ring around the spot, joined to it by thin lines, each with the person's first name.
   - A red **12** badge on the spot lists everyone there; tap a name to open that person's trail.
   - The ring is redone on zoom, and the map zooms out to fit it.
4. **New look, from the APJ and TMS logos**:
   - **Sidebar:** logo navy, with an orange marker on the open page and both company logos at the top.
   - **Top bar and page titles:** cleaner, with an orange underline on each page title.
   - **The same on every page:** overview tiles (number boxes with an orange-to-blue edge), cards, tables, buttons and inputs.
   - **Dark mode** is included.
   - **Orders:** the long "new items typed in on orders — confirm the code" list is now a one-line bar showing the count, which opens when tapped. The orders are back at the top.
   - **Login page:** both logos above the sign-in box.
   - **To go back to a white sidebar:** Notifications & branding → Theme → Sidebar → **White**. The Quotation designer keeps its own look.
5. **Organization chart** (menu → Operations → **Organization chart**).
   - Tabs **TMS**, **APJ** and **Both companies**, each with that company's logo.
   - Everyone is shown under the person they report to: initials, name, designation, department, employee ID and phone. Big teams are shown as a grid.
   - Until it is set, people are arranged by role: CEO → Admin / Manager / Accounts → engineers, marked "by role".
   - **Super Admin / Admin: tap a person** to set their company (TMS / APJ / both), who they report to and their designation. The chart refuses a loop (A under B under A).
   - Everyone can view it. **🖨 Print / PDF** prints just the chart, landscape.

---

# Update — 2 Dec: Fund planning, brand on CEO Desk quotations, PO number endings, Back button, order dates per product, petty cash "Other", Super Admin delete, quotation mail fixes, more contact persons

**Upload:** `api/` and `crm/`, then press **Ctrl+Shift+R** once. Keep `api/uploads/` and `api/.env`. **Phone app:** install **APJ-CRM-1.0.15** (quotation mail attachments into Gmail / Outlook).

1. **CEO Desk → 💰 Fund planning** (CEO, Admin, Accounts):
   - Month by month: money in hand on the 1st (bank + cash), **payments to make** and **money expected in**, each with a due date and priority.
   - Totals, **closing balance**, week by week, and the balance after every line by date — the **first day the money falls short** is shown in red.
   - Accounts / Admin add payments → the **CEO approves or holds** them (the CEO gets an alert) → **✓ Paid / ✓ Received** when done. A held payment is not counted.
   - **→ Next month** moves an unpaid line to the same day next month.
   - **💡 From Accounts**: open vendor bills and customer invoices due by month end — **+ Add to plan** in one tap.
   - **⬇ Excel** of the month.
2. **CEO Desk quotation — Brand dropdown** on every item (all brands from Products, Stock and Vendors, plus "+ Other brand…").
   - Filled in by itself when a product is picked from the search or copied from a quotation.
   - **Required** on new quotations. The brand shows on the item list and in "Edit items".
3. **PO number ending shows who raised it**: one running number for everybody, e.g. `TMS/PO/2026/0024/CEO` (Super Admin), `/ADM` (Admin, Manager), `/ACC` (Accounts).
   - The Super Admin can change the endings: Vendors → Purchase orders → **⚙ PO no. endings**.
   - **Accounts can now open Vendors and raise purchase orders.**
4. **← Back** button in the top bar of every page (not on the Dashboard). It goes to the page you came from; a page opened directly goes back to the Dashboard.
5. **Orders — dates per product.** The unlabelled date box was each product's expected arrival. Now every product has its own:
   - **Ordered from supplier on** — set to today when you press **Ordered**, and can be changed.
   - **Expected arrival**
   - **Save dates** saves both. The product line reads "Ordered on 30 Nov 2026 · arriving 12 Dec 2026".
   - Giving an "ordered on" date marks that product Ordered. Arrival before the order date, or an order date in the future, is refused.
6. **Petty cash — "Other" category:**
   - Choosing **Other** shows a box: write what it is (e.g. *Pooja items*). That name is saved as the category and **added to the list** for next time.
   - The category no longer starts as "Other"; it must be chosen.
   - The Super Admin can remove a typed-in category from the list (old entries keep it).
   - **Super Admin "🗑 Delete" added where it was missing:**
     - **Meetings** (a visit, with its photos / voice notes)
     - **Fuel expense** (a day's claim with its bills)
     - **Leaves** (any leave, approved or rejected too)
     - **Stock** (an item, in its editor)
     - **Trials**
7. **Quotation mail:**
   - Ends with the **sales person's regards**: *Thanks & Regards, name, designation, mobile, e-mail, company*. The person is whoever made the quotation (from their user profile, so fill in phone and designation on the Users page). Saved standard wording gets it too.
   - **Attachments that went missing — fixed:**
     - A quotation with a blank company value gave **no PDF**; now it always has one.
     - A catalogue whose file is gone now gives a clear error instead of a mail without it.
     - **Phone app 1.0.15**: Gmail sometimes dropped the attachments. The app now hands the files to each mail app directly and keeps each mail's files separately.
     - **On a computer:** new **📎 Outlook app — with attachments** downloads the whole mail as one file. Open it, and Outlook shows the mail with every attachment ready; press Send. Each attachment can also be downloaded on its own. A link to Gmail / Outlook in the browser still cannot carry files, so drag them in.
8. **Customers — more contact persons.**
   - Under the main contact in Add / Edit: **More contact persons**, with name, mobile, designation and e-mail (optional). **+ Add contact person**, **✕** to remove; saved with **Save**.
   - The customer page lists them all with **📞 Call / 💬 WhatsApp / ✉ Mail**.
   - The customer search also finds a customer by these names / numbers.

**Bug found and fixed while testing:** the quotation PDF was skipped silently for a quotation without a company value (see 7).

---

# Update — 20 Nov: Excel templates + upload on the pages, alert Dismiss fixed, photo viewer with Download / Share, map in the customer form, bug fixes

**Upload:** `api/` and `crm/`, then press **Ctrl+Shift+R** once. **Phone app:** install **APJ-CRM-1.0.14** (photo "Share → Other apps").
- **Also delete these two old files on the server, if they are there:** `api/controllers/AttendanceControlledr.php` and `api/controllers/AttendanceControlledr1.php`. They were leftover copies; uploading doesn't remove them.
- Keep `api/uploads/` and `api/.env`.

1. **Excel template + upload** (**⬇ Template** and **⬆ Upload Excel** next to the page title):

   | Page | One row per | Required columns | An existing row is… |
   |---|---|---|---|
   | **Vendors** | vendor | Vendor name | updated (same name) |
   | **Customers** | customer company | Company name, Contact person, Contact number | updated (same name) |
   | **HR** | employee | Employee ID or Login e-mail | filled in (only existing employees) |
   | **CEO Desk → Tasks** | task | Task, Assigned to | — always a new task |
   | **Appointments** | appointment | Customer, Date, Purpose | — always new |
   | **Fuel expense → Petty cash** | cash entry | Date, Type, Amount, Description | — always new |
   | **Accounts** | invoice / receipt / vendor bill / payment / voucher | Type, Date, Party (+ number for invoices / bills) | — always new; the same invoice twice is refused |

   - The template's second sheet, **How to fill**, explains every column, with an example and the allowed values.
   - The upload is **checked first**: each row shows *New*, *Update* (with the changed columns), *No change*, or the problem (e.g. "Phone: not a phone number"). **Nothing is saved until you press Save**, and nothing is saved while any row has a problem.
   - **Who can upload:**
     - Vendors: Manager / Admin / Super Admin.
     - HR: Admin / Super Admin.
     - Accounts: Accounts / Admin / Super Admin.
     - Customers and Tasks: sales engineers too, but only for their own customers / own tasks.
     - Petty cash: whoever has petty cash access.
   - Blank cells keep the old value. Columns can be in any order; extra columns are ignored. Dates like 25-11-2026 or Excel dates both work.
   - (Products, Stock, Price requests, Sales report, CPR and the vendor price lists keep their own templates.)
2. **Alert pop-ups — Dismiss now works.**
   - Reminders made in the browser (appointments, punch in) were only hidden by **Dismiss / Dismiss all** and came back on the next check. They are now marked read.
   - Every dismissed alert is remembered on that device for 2 days.
3. **Photos open — they are not downloaded.**
   - Tapping a photo in **Chat**, the **CEO Desk** (or anywhere a page opens a photo) shows it full screen: zoom **− +**, rotate **⟲**, **⬇ Download** and **↗ Share**.
   - **Share** offers:
     - 💬 **Send in Chat** (pick a person, add a message)
     - 🗂 **Send to CEO Desk** (to the CEO / Admins, with a subject and note)
     - 📱 **Other apps** (WhatsApp, Gmail…: the phone's share sheet, needs app 1.0.14)
4. **Customer Add / Edit — map.** A map with a draggable pin now sits under the GPS latitude / longitude.
   - **Use my current location**, typing the numbers, tapping / dragging the pin, or pasting a Google Maps link all keep the numbers, the pin and the Google Maps link together.
   - Before, the Maps link stayed on the **old** place after "Use my current location", so the map didn't change.
5. **Bugs found and fixed in the full check:**
   - **Reports → Daily movement:** km were worked out without the time of each GPS point. The check for impossible jumps could not run, so km could come out too high, and the server logged 3,420 warnings. They now use the same calculation as Attendance / Location history, including the punch-in and punch-out places.
   - Opening a customer page without a customer (old bookmark / back after deleting) asked the server for "customer null". It now goes to the customer list.
   - Two old copies of the attendance controller were removed (see above).
   - Checked with no other problems: every page loaded as admin and as a sales engineer, all 22 server test suites, all screen test suites, backup / restore, and the menu links.

# Update — 13 Nov (e): "504 Gateway Time-out" — lighter caching; Outlook buttons

**Upload:** `crm/.htaccess` (hidden file — turn on "Show hidden files"), `crm/quote-mail.js` and `api/controllers/AccountsController.php` — or simply the whole `api/` and `crm/`. Then press **Ctrl+Shift+R** once.

1. **504 Gateway Time-out.** The previous `crm/.htaccess` made every browser ask the server about every script and style on every page (40–60 requests per page). On shared hosting that can use up the number of requests the server handles at once, so pages waited and nginx showed 504.
   - Now only the **pages** are always fetched fresh. Scripts and styles are reused for up to an hour; every update still arrives immediately because each update renames them (?v=…).
   - Also a database index for the Orders → Accounts invoice link.
   - **If you still see 504:** it comes from the hosting server itself. Check the hosting panel (Hostinger: Websites → Dashboard → resource usage / "Entry processes", and the PHP error log). As a test, temporarily rename `crm/.htaccess`. A 504 that comes and goes for everyone at once is usually the host's server being busy — their support can raise the limits.
2. **Outlook buttons** (quotation e-mail on a computer). "Open in Outlook" gave "HTTP ERROR 500" because it used the address for company (Microsoft 365) accounts only. There are now three choices:
   - **Outlook / mail app on this computer:** the installed Outlook app.
   - **Outlook.com (web):** personal Outlook / Hotmail accounts.
   - **Microsoft 365 Outlook (web):** company accounts.

# Update — 13 Nov (d): quotation e-mail is sent from Gmail / Outlook

**Upload:** `api/` and `crm/`, then press **Ctrl+Shift+R** once. **Phone app:** install the new APK from the `crm-apps` release, which can hand the PDF to Gmail / Outlook.

How it works now:
1. **✉ E-mail** on a quotation → check the text → **Send for approval**.
   - A Manager / Admin / Super Admin can press **✔ Approve & open mail app** straight away.
2. The Manager / Admin / Super Admin checks it and presses **✔ Approve**. The CRM no longer sends it itself.
3. The engineer gets an alert, and the Quotations page shows "✉ … approved — open in Gmail / Outlook to send". Press **✉ Open in mail app**:
   - **Phone app:** the phone asks which mail app to use (Gmail, Outlook…). It opens with To, CC, subject, text **and the quotation PDF + ticked catalogues attached** — check it and press **Send** there.
   - **Computer:** **Open in Gmail**, **Open in Outlook** or **Mail app on this device**. These open with To, CC, subject and text filled in. A web link cannot carry files, so the quotation PDF and catalogues are **downloaded** at the same moment: drag them into the mail and press Send.
4. Back in the CRM press **✓ I've sent it**. The quotation card then shows "E-mailed".
- The old phone app (without the update) still opens the mail app with the text, but without the PDF. Install the new APK for attachments.
- The SMTP settings in `api/.env` are no longer needed for quotation mails.

# Update — 13 Nov (c): login box typed backwards; new confirmation mail wording

**Upload:** `api/` and `crm/`, then press **Ctrl+Shift+R** once on each computer. On phones, close and reopen the app.

1. **Login — letters came out reversed** ("admin@tms.com" became "moc.smt@nimda").
   - Since the box was changed to accept an employee ID (TMS-024), the page switched the box type on every key press, and that put the cursor back at the start.
   - The box is now a plain text box from the start and nothing switches it any more.
   - Typing, moving the cursor and pasting work normally; both the e-mail and the employee ID still sign in.
2. **Quotation confirmation mail** — same style as the quotation mail, no signature:
   > Kind Attn: *(contact person)*
   >
   > Dear Sir,
   >
   > Greetings From APJ TECHNOLOGIES PRIVATE LIMITED….!   *(TMS: TULIPS MACHINING SOLUTIONS)*
   >
   > We thank you for your valuable order confirmation given to us for *(quotation subject)*
   >
   > Kindly find the attached order confirmation for the same (our offer ref. *(quotation no.)*).
   >
   > We will process your order at the earliest and keep you informed about the delivery.
   >
   > Please do not hesitate to contact us, in case of any doubts

   Subject: "Order confirmation — *(quotation subject)*".

# Update — 13 Nov (b): no signature in the quotation e-mail

**Upload:** `api/`, then press **Ctrl+Shift+R** once.

- The quotation and confirmation mails now end with "Please do not hesitate to contact us, in case of any doubts". The "Thanks & regards" / name / phone block is no longer added.
- Attached catalogues are still listed after the last line.

# Update — 13 Nov: quotation e-mail wording for APJ and TMS

**Upload:** `api/` and `crm/`, then press **Ctrl+Shift+R** once.

- **Subject** = the quotation's own subject (e.g. "Quotation for ZECHA Endmills"). A confirmation mail gets "Order confirmation — " in front of it.
- **Text** of the quotation mail:
  > Kind Attn: *(contact person)*
  >
  > Dear Sir,
  >
  > Greetings From APJ TECHNOLOGIES PRIVATE LIMITED….!   *(TMS quotations: TULIPS MACHINING SOLUTIONS)*
  >
  > We thank you for your valuable enquiry given to us for *(quotation subject)*
  >
  > Kindly find the attached best final offer for the same.
  >
  > Request you to kindly confirm us your valuable feedback at the earliest.
  >
  > Please do not hesitate to contact us, in case of any doubts
- The confirmation mail uses the same style: "We thank you for confirming our offer *(no.)* for *(subject)*…".
- Everything can still be changed in the mail before sending.
- **Note:** if a Manager / Admin had pressed "☆ Save as standard wording" before, that saved text is still used. To get this new wording, open a mail, paste the text you want, and press "☆ Save as standard wording" again.

# Update — 12 Nov (c): pages that showed only after a refresh

**Upload:** `crm/` (including the new hidden file `crm/.htaccess`; in the cPanel / Hostinger file manager turn on "Show hidden files" to check it is there), then press **Ctrl+Shift+R** once on each computer; on phones close and reopen the CRM / app. No `api/` change in this part.

I clicked every menu link from the Dashboard, Attendance and Customers pages, as an admin and as a sales engineer, and loaded every page many times in fresh browsers. Four things could leave the old page on screen (or a blank page) until Refresh. All four are fixed:

1. **Dashboard sometimes blank** (about 1 load in 10–20).
   - One file of the Dashboard used a part of the app before that part had always finished loading. The Dashboard then stayed empty, and its menu links did nothing until a refresh.
   - Fixed: the Dashboard now waits for that part. 40 loads in a row came out clean, and every other page was checked for the same problem.
2. **Page-change animation** (the cross-fade between pages):
   - While it ran, the browser kept showing the **old page** until the new one was "ready". On a slow phone or network that looked like "the page doesn't change until I refresh".
   - It also failed on many pages. It is switched off; pages still fade in.
3. **Offline helper:**
   - If the server took more than 10 seconds to answer, the CRM showed the copy of the page it had saved earlier, i.e. the old page.
   - Now it always waits for the server and uses the saved copy only when there is no internet at all.
4. **Browser cache:**
   - The server didn't tell browsers whether they could reuse pages, so they could show a stored old copy of a page or script for hours.
   - The new `crm/.htaccess` makes the browser check with the server every time. An unchanged page comes back as a tiny "not modified", so it stays fast.

# Update — 12 Nov (b): order invoices go to Accounts (before tax / GST / total, read from the PDF), out-of-stock alerts only when stock really runs out, sales report shows the billed amount

**Upload:** `api/` and `crm/`, then press **Ctrl+Shift+R** once. No app update is needed. Do not delete `api/uploads/` or `api/.env`.
- **Database:** new columns are added automatically (amount before tax / GST on order invoices, a link from Accounts invoices to them).

1. **Order invoice → Accounts → Invoices, with and without tax**
   - On the order, under **Invoices supplied**, choose the **invoice PDF first**. The CRM reads it and fills in:
     - Invoice no.
     - Date
     - Amount **before tax**
     - GST %
     - GST ₹
     - **Total with GST**
   - Works with the usual Tally invoice layout. Check the numbers, correct anything, then **+ Add invoice**.
   - Typing also works: enter "Before tax" and GST %, and the GST and total are worked out.
   - Each invoice appears in **Accounts → Invoices** by itself. It carries:
     - the customer and their GSTIN
     - the order no.
     - before tax / GST / total
     - a due date 30 days later
     - the invoice PDF
     - "Tally pending"
   - Receipts can then be recorded against it.
   - An invoice the accounts team already typed with the same number is linked, not doubled.
   - Invoices added on orders before this update are brought into Accounts the first time Accounts is opened. Those carry only the total; add the amount before tax there with ✎ Edit.
   - Removing an invoice on the order removes it from Accounts too, unless money was already received against it.
2. **"Out of stock" alerts:**
   - Now only when an item's stock really **went down** to its minimum or to zero, and **at most once per item per day**.
   - Placing an order with a new item that was never in stock no longer sends "Out of stock" every time.
   - The 9:30 am stock summary stays as it was.
3. **Sales report — what was billed**
   - "Made (delivered + invoiced)" was an estimate: the delivered share of the quantity × the order value (e.g. 32 of 52 Nos × ₹49,810 = ₹30,652, "62%").
   - It is now **Billed (tax invoices, before tax)**: the invoices added on orders in the period (by invoice date) plus manual / imported tax invoices. The tile also shows the amount with GST and the number of invoices.
   - The engineer table shows:
     - Tax invoices
     - Billed (before tax)
     - GST
     - Billed (with GST)
     - Total billed and Billed %
   - Each order row shows how much of it is billed.
   - New tab **Tax invoices from Orders**: date, number, customer, engineer, order, before tax, GST, with GST.
   - Invoices saved with only a total (before this update) are counted with 18% GST assumed and marked "≈ 18% assumed".

# Update — 12 Nov: "Failed to fetch" fixed for good, 1 km meeting check, network / GPS gaps, odometer vs GPS, alerts unread count, order items confirmed before Stock, HR new employee, Accounts outstanding, quotation e-mail with approval

**Upload:** `api/` **and** `crm/` (both — the fix needs the new server files too), then press **Ctrl+Shift+R** once on every computer (on phones: close and reopen the CRM). No app update is needed.
- **Do not delete** `api/uploads/` or `api/.env` when you upload. Missing customer photos / PDFs / note files are usually caused by an `uploads` folder that was replaced.
- **Database:** new tables and columns are added automatically (QuoteMail, EmployeeFile, and some columns on orders, attendance and users).
- **E-mail (for quotation mails):** works with the hosting's own mail out of the box on most hosts. For reliable delivery add your mailbox to `api/.env`:
  `SMTP_HOST=smtp.hostinger.com`, `SMTP_PORT=465`, `SMTP_USER=sales@yourdomain`, `SMTP_PASS=…`
  Optional: `MAIL_FROM_TMS=…` and `MAIL_FROM_APJ=…` (the sender per company). Otherwise the e-mail on the TMS / APJ letterhead is used.

1. **Customer delete, photos, PDFs, files and notes — "Failed to fetch"**
   - The cause was the CRM's offline helper (service worker). It also handled the server calls, and a broken install kept an old copy running.
   - It now never touches server calls, and the new copy takes over after one Ctrl+Shift+R.
   - Delete / edit are sent as a plain POST (`?_method=DELETE`), which hosting firewalls let through.
2. **Log meeting near the customer (1 km)**
   - The visit form now takes a **fresh, precise GPS reading** (not an old cached one) before saving.
   - Allowed when you are within 1 km of the customer's saved location. A rough phone-tower position gets "location not accurate enough — turn on Precise location".
   - If the customer's pin itself is wrong, the message says to ask an admin to correct it on the Customer map.
   - Calls / online meetings can be logged from anywhere.
3. **Network and GPS problems** (Location history)
   - New card **"Network & GPS problems"**: each gap shows **from – to, how long, and where** (the nearest customer):
     - **No network:** the phone kept recording, but the points reached the server late.
     - **GPS off:** location was switched off.
     - **No location at all:** the phone sent nothing.
   - Shown on the map with dashed circles, and as a column in the km table.
4. **HR — Add new employee**
   - **+ New employee** gives the next code automatically (**TMS-024**, or APJ-…).
   - Enter all details (job, personal, address, emergency contact, Aadhaar, PAN, bank). Seven documents are **required**:
     - Aadhaar
     - PAN
     - Bank passbook front page
     - Passport-size photo
     - 10th mark sheet
     - 12th mark sheet
     - Degree certificate
   - Saving creates the **login**. The password is made automatically (or typed) and shown **once** with a Copy button.
   - The employee can sign in with the **employee ID (TMS-024)** or the e-mail.
   - Documents are private: only admins and the employee can open them. The HR list shows "✓ 7/7" or "⚠ n missing", and each profile has View / Replace for every document.
5. **Accounts — Outstanding** (new tab)
   - **Customers owe us:** customer by customer, the invoices not yet paid, with overdue days.
     - This includes invoices raised on the **Orders page** (due 30 days after the invoice date).
     - **Receive payment** records the receipt against that invoice.
   - **We owe suppliers:** vendor bills not yet paid (**Pay**), plus Vendor POs sent but **not billed yet** (**Enter bill**).
6. **Order — typed-in items go to Stock only after confirmation**
   - An item typed by hand whose code is not in Products stays **"New item — code to be confirmed"**. It is not added to Products / Stock.
   - Managers, Admins and the Super Admin get an alert. On the Orders page, **Confirm new items** lets them correct the code, name, brand and category, then **Confirm & add to Stock**.
7. **Alerts**
   - Opening the site no longer pops up the old alerts again. **Dismiss all** is remembered (on every device) and only new alerts pop up.
   - Unread alerts show as a **red count** on the bell in the top bar and on "Alerts & reminders", and in the tab title, e.g. "(3)".
   - Opening the Alerts page marks them read.
8. **Punch out — odometer vs GPS**
   - The km from the odometer (closing − opening) is compared with the GPS km.
   - Up to **10 km apart is fine**. More than that asks for the **reason**, which admins see in the attendance list.
9. **Quotation e-mail (TMS and APJ)**
   - **✉ E-mail** on every saved quotation opens a ready-written mail: **Quotation mail** or **Quotation confirmation**.
     - To = the customer's e-mail, CC = you. The subject and text can all be changed.
     - The quotation PDF is attached. Tick catalogues to attach as well (online catalogues go in as links).
   - It goes to a **Manager / Admin / Super Admin for approval**. They see "✉ N quotation mails waiting for your approval" at the top of the Quotations page (and get an alert).
     - They can still correct the mail, then **Approve & send**, which e-mails it.
     - Or **Send back** with a note; the person corrects it and sends it again.
   - Approvers can send their own mails straight away. They can also save the text as the **standard wording** for TMS or APJ.

# Update — 6 Nov (c): delete / edit no longer fails with "Failed to fetch"

**Upload:** `api/` and `crm/`, then press **Ctrl+Shift+R** once (on every computer / phone that uses the CRM). No app update is needed.

- Many hosting servers have a firewall that refuses **DELETE** (and sometimes **PUT / PATCH**) requests. The browser then only shows **"Failed to fetch"**, so old records could not be removed.
- Now every delete and edit is sent as a normal **POST** with a note `X-HTTP-Method-Override: DELETE` (or PUT / PATCH), and the server treats it as the real delete / edit.
- Permissions are unchanged: who may delete what stays the same.
- This works on all pages, including the older ones (customers, orders, quotations, meetings, price requests, …).

# Update — 6 Nov (b): order page items like price requests, leave days + one-tap reasons, red pins, location-off alert to the engineer, log meeting only at the customer

**Upload:** `api/` and `crm/`, then press **Ctrl+Shift+R** once. **Phone app:** install the new APK from the `crm-apps` release (location-off notification).

1. **Order page**
   - **Items like the price-request page:** each item is a card (Item 1, Item 2…) with Product, Item code, Category, Brand, Quantity, Unit, Price ₹/unit and Amount.
     - Type a name or code and pick from the suggestions (stock shown), or keep it as typed for a new product.
     - **+ Add item**, **Upload items from Excel** and **Template** work as on the price-request page.
     - Empty cards are ignored when saving. The items total and the order value update as you type.
   - **Professional look:** clean line icons replace the emoji (new order, copy, edit, PDF, stock reminders, close).
   - **Fixed:**
     - A new pending order showed a red "Reason for non-delivery (required)" box straight away. Now the items are ticked as supplied, and **Not delivered…** asks for the reason.
     - Before TMS / APJ was chosen, an order number without the company was shown. It now says to choose TMS or APJ first.
     - The default order date could be yesterday before 5:30 am. It now uses Indian time.
2. **Leave:**
   - Choosing the dates shows **how many days** (e.g. "3 days · Fri 6 Nov → Sun 8 Nov"; "½ day" for a half day).
   - One-tap reasons fill the reason and the right leave type: Not feeling well, Hospital / doctor visit, Family function, Personal work, Going to native place, Bank / office work (few hours).
3. **Location history:** all pins are red. The symbol inside still shows start ▶, the stop number, a customer 📍 or the end ■.
4. **Location turned off → the engineer is alerted.**
   - **Phone app (new APK):** a notification the moment GPS is switched off while punched in. Tapping it opens the location settings; it disappears when location is back on.
   - **All phones:** an alert in the CRM ("Your location is turned off"), and another if no location has arrived for 30+ minutes.
   - The CEO alerts stay as before.
5. **Log meeting only at the customer.**
   - Sales engineers can log a visit only within **1 km of the customer's saved location**. The GPS accuracy is allowed for.
   - Otherwise the message says how far away they are.
   - **Phone calls** (type "Call") and **online meetings** can be logged from anywhere.
   - A customer with no saved location gets this visit's location (the first visit pins the customer).
   - Office staff (Admin / Manager / Super Admin) are not limited.

# Update — 6 Nov: PO with our delivery address + customer GSTIN; location history by pins (customers reached, km per leg); punch-out grace till 7:30 pm

**Upload:** `api/` and `crm/`, then press **Ctrl+Shift+R** once. No app update is needed.
- **Database:** new columns are added automatically: customer and customer GSTIN on purchase orders, and GSTIN on customers.

1. **Purchase order: our delivery address and the customer's GSTIN**
   - Every PO has a **DELIVER TO** box: our company name, address and GSTIN from the letterhead (TMS or APJ). You can change it in the PO; **↺ Our address** puts ours back.
   - A **CUSTOMER** box shows the customer the material is for, with their GSTIN.
   - A PO raised from a price request fills both in by itself.
   - In the PO editor, type to find the customer; their GSTIN comes in if it is known.
   - A GSTIN typed on a PO is checked (15 characters, like 33ABCDE1234F1Z5) and **remembered on the customer** for next time.
   - The PDF and the Excel file show both boxes.
2. **Location history: a clear route**
   - The blue line is now the **cleaned route**: vague phone-tower positions, GPS jitter and jumps are left out, so it no longer zig-zags.
   - Every raw GPS point can still be shown with the **Every GPS point** tick box on the map.
3. **Customer pins.** When the engineer reaches a customer, the map shows a purple 📍 pin with the customer's name:
   - from a **visit check-in**, or
   - from staying 10+ minutes at the customer's **saved location** (Customer map), even without a check-in.
4. **Stops of 30+ minutes** get a numbered orange pin (it was 20 minutes).
5. **Route by pins.** The pins are joined in order: ▶ Start (punch in) → stops and customers → ■ End (punch out). While still working, the last pin is "Last seen".
   - Each pin shows the **km from the pin before**, and the total is shown with the number of **customers reached**.
   - The km now start at the punch-in place and close at the punch-out place. The day's km in the km card and the reports include those stretches.
6. **Punch out: 6:30 pm, grace till 7:30 pm.**
   - The 6:30 pm reminder stays.
   - Punching out up to 7:30 pm needs no reason. After 7:30 pm the reason is asked (working late / travelling from → to / at a customer / other).

# Update — 4 Nov (h): customer price + PO to supplier (PDF / Excel), supplier prices hidden from engineers, paste a message into a quotation, logged-in name + Revise on quotations, punch-out rules + GPS km

**Upload:** `api/` and `crm/`, then press **Ctrl+Shift+R** once. **Phone app:** install the new APK from the `crm-apps` release (better tracking, see 5).
- **New file:** `crm/quote-extras.js`.
- **Database:** new columns are added automatically: customer price on supplier quotes, PO link on price-request items, the revision link on quotations, and GPS km, typed km and the late punch-out reason on attendance.

1. **Two prices, then the PO to the supplier** (Price requests → open a request → 🏭 Get price from supplier)
   - Each supplier row now has **Supplier price** (our cost) and **Customer price** (what we sell at), with the **margin** in ₹ and %. It is red below 0 and amber below 10 %.
   - **Use this supplier** fills in the supplier, the cost and the customer price in the answer.
   - Once the prices are approved, a green box **📄 Purchase order to the supplier** appears (Super Admin / Admin). It shows each supplier with its items, cost, sale and margin.
   - **📄 Raise PO** makes the PO in the existing PO format (TMS or APJ letterhead, as on Vendors → Purchase orders), at the supplier's rate and discount.
     - GST 18 %, payment 30 days and door delivery are filled in. The subject quotes the PR number and the customer. You are the signatory.
     - There is one PO per supplier. **Raise all** does them all at once.
   - Each PO has **⬇ PDF**, **⬇ Excel** and **✎ Open / edit** (opens it on the Vendors page). The Vendors → Purchase orders list has **⬇ Excel** too.
   - If a PO is deleted, it can be raised again.
2. **Supplier prices are never shown to engineers.**
   - Engineers only ever see the approved customer price. The supplier panel, supplier names, costs and POs are for the Super Admin and Admins only.
   - **Fixed:** when the CEO chose a supplier, the engineer's alert used to include the supplier's name and net price. It now just says "Supplier fixed for … — price coming soon".
3. **Quotation from a message (your question):** Quotations → **📋 Paste message** (next to "Load approved prices").
   - Copy the WhatsApp or e-mail message (or rows from Excel) and paste it. The items are read out: item code, description, qty (10 nos / qty 10), price (Rs 450 / ₹450 / 450/-), discount (10 %) and delivery (2 weeks / ex-stock).
   - Check and correct them in the table, then **Add to the quotation**.
   - For prices that went through a price request, type the PR number and press **Load approved prices** (this already existed). No copying is needed.
   - Also: opening a price-request link from an alert now finds the request even when it is already answered.
4. **Quotations**
   - **Your name as signatory.** A new quotation gets the signed-in person in "Authorised by", and their designation from the user profile (Admin → Users → designation). The fixed names are gone. Saved quotations keep their own name.
   - The list shows **👤 who signed / made** each quotation.
   - **✎ Revise** on each saved quotation makes a revised copy numbered **…-R1**, then -R2…, and opens it to change. The original stays as it was, marked "Revised → newer copy". This works on approved quotations too.
5. **Attendance / punch out** (field staff = Sales, or anyone with a vehicle set)
   - **6:30 pm reminder:** a banner on every page (Punch out / Later) and an alert on the phone. Punch-out time is 6:30–7:00 pm.
   - **After 7:00 pm** the punch out asks why: 💼 working late / 🚗 travelling (from → to, purpose) / 🤝 at a customer / 📝 other.
   - **GPS km:** the punch-out card shows today's km by GPS and what the closing odometer should be. A warning appears if the typed odometer is far off. The GPS km are saved with the punch out.
   - **Phone or GPS off:** any stretch of 20+ min with no location point is listed with its times. The punch out then needs the reason, and the km travelled in that time can be typed. The typed km are added in Location history ("+ 6 km typed (GPS off)").
   - **Admin:** Attendance → All employees shows the late reason and GPS + typed km on each row.
   - **More accurate tracking.** In the app and the web page:
     - Points taken without network are kept on the phone and sent later with their real time, so no km are lost in no-signal areas.
     - A real GPS fix beats a tower guess.
     - When driving fast, a point is taken every 15 s, so bends in the road count.
     - Tower guesses more than 2 km off are ignored.

# Update — 4/5 Nov (g): APJ suggestions readable, delete customer, editable theme, new login page, Engineer notes

**Upload:** `api/` and `crm/`, then press **Ctrl+Shift+R** once. No app update is needed.
- **New files:** `crm/crm-theme.js`, `crm/login-style.js`, `crm/engineer-notes/index.html`, `crm/engineer-notes-app.js`, `crm/engineer-notes-content.js`, `api/controllers/LearnController.php`, and a new sidebar file `layout-f69612492f681b35.js` in `crm/_next/static/chunks/app/(dashboard)/` (the old one is kept).
- **Database:** the new tables (LearnRead, QuizAttempt, MarketPrice, TechNews, LearnPlan) are created automatically.

1. **APJ quotation: customer suggestions** now show the name in white on the dark APJ list, and the TMS list is darker too.
2. **Customer page: 🗑 Delete customer** (next to "Back to list")
   - Shown to Super Admin, Admin and Manager, and to the person who added the customer.
   - It asks first. The customer is hidden, not wiped, so old visits, quotations and orders stay. It is written in the activity log.
3. **Theme you can edit:** Admin → Notifications & branding → **🎨 Theme**
   - Choose a colour preset or your own main and accent colours, the sidebar (light / brand colour / dark), the page background, the font, the text size, the corner style and the default light or dark mode. It previews live.
   - **Use for me** changes it only for you. **Follow the company theme** goes back.
   - **Save as company theme** (Super Admin / Admin) changes it for everyone.
4. **New login page:** a colour panel with tool artwork and what the CRM does, a greeting and a cleaner sign-in card. The sample "Demo credentials" box is gone. It follows the theme colours and works on phones.
5. **Engineer notes** (menu → Reports → Engineer notes; everyone)
   - **📚 Learn:** 10 topics with drawings and tables. The topics are: what cutting tools are; materials (ISO P M K N S H); insert codes step by step; insert grades (which grade for which material); milling cutters; end mills; probes; how to take technical data; reading the customer's existing data (where to find it on the machine, the program and the old insert, with wear pictures); conversions (with calculators for rpm, feed, metal removal and inch/mm).
   - Each topic has **✓ Mark as read** and **Quiz on this topic**.
   - **📝 Daily quiz:** the engineer picks "I read from topic X to topic Y" (or ticks topics) and the number of questions. They get mixed multiple-choice questions with the right answer explained, plus number questions made fresh each time. Scores, streak and history are saved.
   - **📈 News & prices:** a price board (carbide India and US, APT, cobalt, nickel, aluminium, copper, steel, USD/INR) with the trend and the date of each price, plus today's technical news.
   - **👥 Team** (Admin / Manager): each engineer's topics read, quizzes taken and average score.
   - **The midnight update:**
     - The news and the USD/INR rate update on the first visit after 12:00 midnight.
     - To update at exactly 12:00 even when nobody opens the page, add the **⏰ Midnight update link** (button on the News tab, Admin only) to the hosting panel's Cron Jobs at `0 0 * * *`.
     - **Carbide, tungsten and metal prices have no free public source.** An Admin types them in on the News tab (✏ Update prices). The board shows the date of every price, so an old price is easy to spot.
     - The news sources can be changed on the same tab.

# Update — 4 Nov (f): chat files & voice notes, TMS/APJ in the numbers, day summary + engineer performance, joint visits

**Upload:** `api/` and `crm/`, then press **Ctrl+Shift+R** once. No app update is needed.
- **New files:** `crm/engineer-performance/index.html`, `crm/engineer-performance-app.js`, `crm/visit-update.js`, and a new sidebar file in `crm/_next/static/chunks/app/(dashboard)/` (the old one is kept).
- **Database:** chat attachment columns and joint-visit columns are added automatically.
- **Chat files** are saved in `api/uploads/chat/`.

1. **Chat: attach anything**
   - **📎** sends any file: photos, audio, video, PDF, Excel, Word… (up to 25 MB, several at once). Anything typed in the box goes as the caption.
   - **🎤** records a voice note (tap ■ to send, ✕ to cancel).
   - Photos show in the chat (tap to open big), and audio and video play right there. Other files show as a card that downloads.
   - You can also drag files onto the conversation. **Ctrl+V of a screenshot sends it as a photo.**
   - Alerts say "🎤 Voice / audio · …", "📷 Photo · …" or "📎 File · …".
   - Files open only for the two people in the conversation. Web pages and other non-media files are only ever downloaded, never opened in the browser.
2. **Numbers start with TMS / APJ**
   - **Price requests:** `TMS-PR-2611-0005-JK` / `APJ-PR-…`.
   - **Orders:** `TMS-ORD-2611-0003-JK` / `APJ-ORD-…`.
   - Each company counts on its own. The forms show the number as you pick TMS or APJ.
   - **Changing the company gives the next number in that company's series** (CEO Desk and quotations follow the new number).
   - Quotations already start with TMS/ or APJ/.
   - Records saved before this keep their numbers until their company is changed.
3. **Engineer performance → 📋 Day summary** (Super Admin / Admin / Manager; menu: next to Location history; works on phones)
   - Pick a day. Team totals at the top: present, planned, visits and joint visits, km, orders and value, quotations, price requests.
   - Then one card per engineer: punch in / out, late minutes, hours, km.
   - Tap a card for **Plan for the day** (appointments, follow-ups due, done or not) against **Done — where he went**: each visit with time, customer, type, minutes there, joint with whom and the summary, plus orders, and stops of 20+ min with a map link.
4. **Joint visit**
   - **On the visit page (after check-in):** a new **📝 Visit update** card. Joint visit? *No — alone* / *Yes — joint visit*; tick the colleagues who came and type anyone else (e.g. "Sandvik rep"); write what happened; **Save visit update**.
   - The same choice is in **Log meeting** and the meeting pop-up.
   - The meeting card shows "👥 Joint visit with …".
   - Joint visits count for the colleagues too in the report.
5. **Engineer performance → 📈 Performance report**
   - Choose the dates (this month, last month, last 7 days or your own). All engineers side by side; click one for the detailed report:
     - **Where he went:** every visit by day, with customer, place, time, minutes there and joint.
     - **How far and how long:** GPS km, odometer km, km per day, stops, days and hours worked.
     - **Visits:** per day, customers visited, joint visits.
     - **Follow-ups:** done / due, overdue.
     - **Orders:** count and **value** (TMS / APJ), invoiced amount.
     - **Quotations and value**, price requests and trials.
     - Plus a **day-by-day** table, the order and quotation lists, and the most visited customers.
   - **⬇ Excel / ⬇ PDF** for one engineer (day by day with a summary line) or for the team.

---

# Update — 4 Nov (e): customer page → full Log meeting, Latest updates per customer, follow-up given to engineers

**Upload:** `api/` and `crm/`, then press **Ctrl+Shift+R** once. No app update is needed.
- **New file:** `crm/customer-updates.js`.
- **Database:** a follow-up engineers column is added to meetings automatically.

1. **Customer page → Log meeting** now opens the **full Log meeting form** on Meetings & follow-ups, with that customer already chosen: summary, requirements, notes, photos / files / voice notes, next follow-up and **Follow-up by**. After saving it goes **back to the customer**.
2. **Latest updates on every customer's page** (above the meeting history)
   - Everything for that customer, newest first: meetings (with the summary), quotations, price requests, orders, invoices, trials, appointments and CEO Desk items.
   - Each line shows who did it and when; click it to open it.
   - Chips filter by module (Meetings 3, Orders 2…). A yellow bar shows the **next follow-up**.
3. **Log meeting → Follow-up by**
   - In the Next follow-up section, tick **one or more engineers** who will do the follow-up.
   - Each gets an alert (and a phone notification): "📅 Follow-up assigned to you: Finesse Precision · 11 Nov 5:00 pm". Tapping it opens that meeting.
   - It shows on their **follow-ups for today**, dashboard and alerts, and they can update the meeting (status, notes, next date).
   - It can be changed later in the meeting pop-up. The meeting card shows "📅 Follow-up by …".

---

# Update — 4 Nov (d): copy PR numbers, stop pins + overall km, new UI right after login, order numbers (Android app 1.0.x)

**Upload:** `api/` and `crm/`, then press **Ctrl+Shift+R** once.
- **Install the new Android app** (GitHub → Releases → `crm-apps`) on the engineers' phones.
- **New file:** `crm/hard-nav.js`.
- **Database:** an order number column is added automatically, and **existing orders get numbers** (oldest first, by the month they were created).

1. **Copy the price request number**
   - Every request on the Price requests page has a **⧉ Copy** button next to its number.
   - On **CEO Desk → 💰 Price requests** (and Get price → Price request no.), **paste with Ctrl+V** — the items show at once, no button needed.
2. **Location: stops pinned, overall km**
   - Staying **20+ minutes** in one place is a **stop**: a numbered pin on the map, with the time they arrived and left and how long. The timeline shows "Stop 1 — 45 min…" and "Moving again".
   - **Standing still adds no kilometres** (GPS drift while parked no longer counts). When they move on, the route counts again.
   - The day shows **"Travelled (overall)"** and **"Stops (20+ min)"**; the kilometres table uses the same figures.
   - **Android app:** when GPS is switched back on, the phone's GPS is used again straight away. Before, if GPS was off when tracking started, the phone only used rough network positions until the app was restarted.
3. **The new UI opens straight after login (no refresh needed)**
   - After login, and when moving between pages, every page now opens as a full page load, so the newest version always shows.
   - The service worker no longer serves an old cached start page.
   - Every page was opened as Super Admin and as a sales engineer with no script errors.
4. **Order numbers like the price requests:** `ORD-2611-0005-JK` (month, number, engineer's initials).
   - Shown in the **Orders list** (new first column, with ⧉ copy) and on the order pop-up.
   - New **Search** box on the Orders page: order no., customer or PO no.
   - The number is also used on the order PDF and in the reports, and **Accounts → link an order** finds orders by this number again. That search had been returning nothing because it used an old column that no longer exists.

---

# Update — 4 Nov (c): Quotations — heading fixed, number auto-generated, plain (empty) form

**Upload:** `api/` and `crm/`, then press **Ctrl+Shift+R** once. No database change.

1. **"Create Quotation" heading fixed:** the APJ header no longer covers it. The header still stays at the top when you scroll.
2. **Quotation number is auto-generated**
   - When the page opens, the Quotation No. box already shows the next number for that company and engineer, e.g. `APJ/2026/0016-JK` or `TMS/2026/0001-JK`.
   - The number is confirmed when you **Save**, so two people saving at the same time never get the same number. The saved number is written back into the box.
   - You can still type your own number instead.
3. **Plain quotation**
   - The form opens empty: no sample customer (Euro Cast…), address, subject or sample drill item — just one empty item line to fill.
   - Pick the customer from the suggestions or load a price request as before.
   - Terms (GST, payment, validity, delivery) and the signatory stay as defaults.

---

# Update — 4 Nov (b): TMS / APJ on quotations, price request number on CEO Desk "Get price", Admin prices → Super Admin approves

**Upload:** `api/` and `crm/`, then press **Ctrl+Shift+R** once. No app update is needed.
- **New file:** `crm/quote-firm.js`.
- **Database:** new supplier / price columns on price request items are added automatically.

1. **Quotations → Our company: TMS or APJ**
   - A bar above the form asks **"Our company — TMS or APJ \*"**. Picking one opens that company's form; anything already typed moves across with it.
   - Until a company has been chosen, **Save** asks "Which company is this quotation for?" first. The quotation number, letterhead and signatory follow that choice.
   - Opening a saved quotation, or loading a price request into it, counts as the choice.
2. **CEO Desk → Get price → Price request no.**
   - Type the price request number (with or without the initials, e.g. `PR-2611-0005`) and press **Show items** or Enter.
   - It fills in the customer, TMS / APJ, the notes and **every item**: code, product and quantity. Already-priced items also get their price, discount and supplier.
   - It also shows who asked and how many items are pending or approved. The Get price task is linked to the request ("Price request" in the task details).
3. **Price requests → Admin fills, Super Admin approves**
   - **Admin:** for each item, fill the **supplier** (with suggestions from the suppliers you asked) and the supplier's price, then **our price**, discount and lead time, and press **"Save N items for Super Admin approval"**.
     - "Use this supplier" in the 🏭 supplier panel fills the supplier, price and lead time in one click.
     - The Super Admin gets an alert: "💰 Admin priced 2 items of PR-… — please approve".
     - The item shows "⏳ Waiting for Super Admin approval".
   - **Super Admin:** each item shows "⏳ For your approval", with the supplier, cost, our price and who priced it. The price boxes are already filled.
     - Change anything if needed, then **Approve / Reject**, or press **"✔ Approve all N priced by admin"**, then **Save**.
   - **Only the Super Admin can approve or reject.** Admins fill and save; they no longer approve.
   - **Engineers** see "Pending" until approval, then the approved price. They never see the supplier or what we pay.
   - After approval, admins see "🏭 supplier · cost ₹…" under the approved price.

---

# Update — 4 Nov (a): TMS / APJ on price requests, orders and the CEO Desk; meeting summaries in front with a centred pop-up

**Upload:** `api/` and `crm/`, then press **Ctrl+Shift+R** once. No app update is needed.
- **Database:** a `firm` column is added automatically to price requests, orders and CEO Desk items.
- **Older records** have no company yet. They show "⚠ Choose our company" (or "TMS / APJ not set") until someone picks one.

1. **Price requests**
   - **New price request:** card "1. Company" has **TMS / APJ**. You must pick one before sending.
   - Each request shows a TMS or APJ badge.
   - A **TMS / APJ filter** sits above the list.
   - Open a request to correct the company. The person who raised it and admins can do this.
2. **Orders**
   - **New order / Edit order:** pick **TMS or APJ** (required).
   - The list has a **TMS / APJ column** and a **TMS / APJ filter**.
   - The order pop-up shows the company badge.
3. **CEO Desk**
   - **Get price** and **New quotation** have **TMS / APJ** (required). Messages and tasks don't ask for it.
   - Every item shows its badge.
   - A **TMS & APJ filter** sits next to "All types".
   - Open an item to change the company.
   - **💰 Price requests tab:** typing a request number shows its company, which you can change there.
4. **Meetings & follow-ups**
   - Every meeting card shows the **summary / description** (or the notes) in front, in two lines.
   - Click a card (or press Enter on it) to open the full details in a **pop-up in the centre of the page**:
     - the summary in a highlighted box at the top
     - status, follow-up, notes and attachments
     - action items, requirements and other details in a tidy grid
   - **Esc** or a click outside closes it. On phones it opens from the bottom, full width.
   - **"Log meeting"** opens in the same centred pop-up.
   - **Look fixed:** the search and date boxes in the filter bar have their proper border and size again, and the search icon no longer covers the text.

---

# Update — 3 Nov (c): Accurate tracking + km per engineer + location-off alerts with the place, odometer required, suppliers item by item, CEO chooses the supplier (Android app 1.0.9)

**Upload:** `api/` and `crm/`, then press **Ctrl+Shift+R** once. **Install Android app 1.0.9** on the engineers' phones (GitHub → Releases → `crm-apps`).
- **New file:** `crm/supplier-panel.js`.
- **Database:** new supplier-choice columns are added automatically.

1. **Location tracking, km, alerts, odometer**
   - **More accurate tracking**
     - Points are recorded every 30 s while moving and every 2 min when standing still.
     - Vague tower / Wi-Fi fixes and GPS glitches (impossible jumps) are left out of the distance.
     - **Android 1.0.9** keeps recording with the phone's GPS while the engineer is punched in — also when the app is closed or the phone is locked. Before, recording stopped as soon as the screen went off.
     - It stops at punch out. The Phone alerts card shows whether tracking is on.
   - **Location history → 🚗 Kilometres travelled**
     - Every engineer for any dates: the GPS road distance, the odometer km they entered, days, km per day, and how often the location went off.
     - Click a name for each day; click a day to replay the route on the map.
   - **Location off → CEO alert with the place:** "📵 Raj turned location off at 3:42 pm — last seen at 11.0168, 76.9558". The alert opens that person's day on the map, where a 📵 marks the spot.
   - **No location for 30 minutes** while punched in (phone switched off, app closed, location off): a CEO alert with the last place seen.
   - **Odometer is required:** sales engineers, and anyone with a vehicle on file, must type the **starting odometer reading to punch in** and the **closing reading to punch out**.
     - The closing reading can't be below the starting one.
     - Km and the fuel claim are filled in automatically on the Fuel expense page.
     - Office staff without a vehicle are not asked.
2. **CEO Desk → 💰 Price requests** (Super Admin / Admin)
   - Type the price request number (with or without the initials, e.g. `PR-2611-0005`) to see all its items with every supplier's price.
   - Ask more suppliers for any item, compare (the best net price is starred ★) and press **Choose** on the supplier to buy from, with an optional note.
   - One supplier per item. The admins and the engineer who asked get an alert: "✔ MD Super chose Kandha Machinery for EM-10…".
   - The Price requests page shows "✔ Buy from … — chosen by …" on that item, and the answer hint uses the chosen supplier.
3. **Price requests → Get price from supplier**
   - **Same supplier(s) for all items:** pick one or more suppliers — each gets one message with the ticked items.
   - **Supplier item by item:** e.g. the drills to the Zecha dealer, the end mills to another brand's dealer, or several suppliers for one item to compare. Each supplier gets **its own message with only its items** (tool-wise), with its own editable text, **its own note**, and Copy / WhatsApp / E-mail.
   - Supplier prices are now grouped by item, so suppliers are easy to compare.

# Update — 3 Nov (b): PDFs save in the phone / PC app, paste screenshots while typing, supplier message edit + note, initials in PR / quotation numbers, quotation revisions R1 / R2

**Upload:** `api/` and `crm/`, then press **Ctrl+Shift+R** once.
- **New file:** `api/controllers/PastedImageController.php`. Pasted pictures are saved in `api/uploads/pasted/` (included in the full backup).
- **Database:** new quotation columns `baseNumber` and `revision` are added automatically.
- **Windows app:** install the new **APJ-CRM-Setup** from GitHub → Releases → `crm-apps`. The Android app needs no reinstall for this update.

1. **Downloads in the apps**
   - **Android:** every PDF / Excel now saves to **Downloads / APJ CRM** and opens. This covers quotation PDFs (made in the page), order / PO / trial / invoice PDFs, reports and files opened in a new window. Handled by the website, so it already works with the installed app.
   - **Windows app:** files go straight into the **Downloads** folder with no "Save as" box. Names are never overwritten ("file (1).pdf"), PDFs open straight away, and a notification shows where the file went.
2. **Ctrl+V a screenshot while typing — every page**
   - In a box that has an upload box next to it (order invoice, CEO Desk, petty cash…) the picture is attached there.
   - In any other text box (chat, notes, replies, remarks…) the picture is added into the text. Every page shows it as the picture; tap to see it big.
   - Chat: the message shows the picture. The chat list and alerts say "📷 Photo".
3. **Price requests → Get price from supplier**
   - The message names the **customer**.
   - The message can be **edited**.
   - A **Note** box adds a line above "Thank you.".
   - Copy, WhatsApp and E-mail send exactly the edited text with the note. The e-mail subject also has the customer name.
4. **Engineer's initials in the numbers**
   - Two words in the name give the first letters (Jagatheesh Kumar → **JK**, Keshav Prasath → **KP**); one word gives its first two letters (Saravana → **SA**, Arun → **AR**).
   - **Price requests:** `PR-2611-0005-JK` (the month's sequence runs on as before).
   - **Quotations:** `APJ/2026/0012-JK` (when the Quotation No. box is left empty).
   - Existing numbers are not changed.
5. **Quotation revisions**
   - When a saved quotation's **price or discount** for an item is changed, the number becomes **…-R1**, then **…-R2** (`APJ/2026/0012-JK-R1`).
   - Changing only quantities, terms or adding a new item keeps the number.
   - After saving, the Quotation No. box shows the new number, so the PDF prints it.

# Update — 3 Nov (a): Phone alerts that really arrive, order "Ordered" status, paste screenshots, reports for every page (Android app 1.0.7)

**Upload:** `api/` and `crm/`, then press **Ctrl+Shift+R** once. **Install the new APK** (GitHub → Releases → `crm-apps`) on every phone.

1. **Phone alerts when the app is closed (Android 1.0.7)**
   - The app now wakes the phone for every alert check with Android's alarm system. The old timer stopped as soon as the screen went off, so alerts only came when the app was opened.
   - Checks keep running after Android closes the app, and start again after a restart.
   - **Notifications page → 📱 Phone alerts** (in the app only) shows whether everything is set:
     - notifications allowed
     - running in the background allowed (battery)
     - alarms allowed
     - when the last check ran
   - Each missing item has an **Allow** button. **Send test alert** sends a sample in 15 seconds: lock the phone and see it arrive.
   - On Xiaomi / Vivo / Oppo / Realme it also explains how to turn on **Autostart**.
   - If notifications or background running are off, the app shows a "Fix now" bar once a day.
2. **Orders: "Ordered" status**
   - Marking lines **Ordered** in the order pop-up now updates the order itself. Once every line is ordered, the pop-up and the list show **Ordered**; if any line is taken back, it shows **Not ordered** again.
   - The **Procurement** column in the list is now a dropdown for admins / managers. Setting the whole order Ordered / Not ordered also sets every line.
3. **Paste screenshots with Ctrl+V on every page**
   - Copy a screenshot (Print Screen, Win+Shift+S, Snipping Tool) and press **Ctrl+V**. It goes into the upload box you are working in — for example the invoice in the order pop-up, petty cash bills, CEO Desk attachments, documents — named `screenshot-date-time.png`, exactly as if you had chosen the file.
   - Upload boxes that only take Excel / PDF are left alone, and the attendance selfie still needs the camera.
4. **Reports for every page, in Excel and PDF**
   - **⬇ Report** in the top bar of each page: this month or all time, Excel or PDF.
   - The Reports page has separate **Excel** and **PDF** buttons on every card.
   - New reports: Petty cash, Internal meetings, MOM, CEO Desk, CPR, Projects & Tooled-up, Vendor purchase orders, Accounts, Payroll, HR employees, Sales report entries, Order invoices.
   - Who sees what: Petty cash / Accounts only for Super Admin, Admin and Accounts; Payroll / HR only for Super Admin and Admin.
   - PDFs: each row stays on one line, and column widths follow the content.
   - **Fixed:** the Attendance Excel report could open as "damaged" in Excel. The Team report now gives a real PDF.
   - **Full backup:** checked by restoring onto a fresh server — every table, every value and every uploaded file came back identical, and importing the same backup twice adds no duplicates.
   - If a backup zip is bigger than the hosting upload limit, raise `upload_max_filesize` / `post_max_size` in the hosting PHP settings.

# Update — 29 Oct (c): WhatsApp-style phone notifications (Android app 1.0.6)

**Upload:** `crm/` (only `crm-global.js` changed, plus the version stamps), then press **Ctrl+Shift+R** once. **Install the new APK** on each phone (GitHub → Releases → `crm-apps`).

- **Alerts arrive when the app is closed.** The app checks for new alerts every 30 seconds in the background, and starts again by itself after the phone restarts.
  - Android requires a small "APJ CRM — alerts are on" notification while this runs. It is silent and collapsed; long-press it → turn off *Alerts running in the background* to hide it.
- **Looks like WhatsApp:**
  - one notification per chat sender and one per CRM page (Tasks, Leave, Trials…)
  - new alerts are added inside it like chat messages
  - all of them bundled under "APJ CRM · 5 new alerts"
- **Banner and lock screen:** a pop-up banner with the sound chosen for that alert. On the lock screen it shows as "New alert" until the phone is unlocked. The app icon shows a badge count.
- **Buttons:**
  - **Reply** on chat messages: type the reply in the notification and it is sent.
  - **Mark as read**.
  - Tapping opens the right page. Swiping away clears it.
- **Settings apply:** your notification settings (alert off, no phone notification, templates) and each person's own sound apply on the phone too.
- **Battery:** the first time, the app asks to run in the background. Choose **Allow**, otherwise the phone may delay alerts while it sleeps.
- **Signing out** stops background alerts on that phone.

# Update — 29 Oct (b): Notifications page in every sidebar, engineers choose their own alert sounds

**Upload:** `api/` and `crm/`, then press **Ctrl+Shift+R** once.
- **New file:** `crm/_next/static/chunks/app/(dashboard)/layout-58fea6bc71211e50.js` (the sidebar under a new name, so phones and browsers load it fresh). Keep the old layout files.

1. **Notifications & branding in every sidebar**
   - The link is now under **Operations** for everyone, on every page.
   - The sidebar used to be served from the app's saved copy, so the new link did not appear. It is now a newly named file, so it shows straight away.
2. **Engineers: My alert sounds**
   - Everyone sees **🎵 My alert sounds** on that page and picks their own sound for each alert, with ▶ to listen.
   - Their choice only changes the sound on their own phone or computer.
   - "Company sound" keeps the admin's choice.
   - An alert the admin turned off stays off and can't be changed.
   - The **CRM name and logo** and the **company notification settings** (on/off, phone notification, templates) stay Super Admin / Admin only.
   - **Access:** Users → Page access has a new line, **Notifications & sounds**. The Super Admin can set it per person: Hidden, View only, or Full (the default).

# Update — 29 Oct (a): Customers engineer-wise totals, order invoices with upload, notification sounds / templates, CRM name and logo

**Upload:** `api/` and `crm/`, then press **Ctrl+Shift+R** once.
- **New files:** `api/controllers/AppSettingsController.php`, `crm/crm-brand.js`, `crm/customers-summary-app.js`, `crm/notify-settings-app.js`, `crm/admin/notifications/index.html`.
- **Database:** tables `OrderInvoice` and `AppSetting` are created automatically.
- **Server folders:** invoices are saved in `api/uploads/orders/invoices/` and the logo in `api/uploads/branding/`. Both folders are created automatically.
- **Android app:** a new APK is built automatically (GitHub → Releases → `crm-apps`). Install it to get the per-alert sounds on the phone.

1. **Customers → Engineer-wise total** (Admin / Super Admin / Manager)
   - One row per engineer:
     - customers they added (all time) and new this month
     - customers visited and meetings in the month
     - quotations and quote value
     - orders and order value
   - An *All engineers* total row; ‹ › changes the month.
2. **Orders: invoices supplied to the customer**
   - In the order pop-up, under **Invoices supplied**, add the invoice number, date, amount and the invoice file (PDF or photo, up to 15 MB).
   - **View** opens the invoice; ⬇ downloads it; ✕ removes it.
   - The orders list has a new **Invoice** column showing the invoice numbers.
   - The same invoice number can't be added twice to one order.
   - Who can add: the order's engineer, admins and Accounts.
   - The engineer gets a "changed your order" alert when someone else adds or removes an invoice.
3. **Admin → Notifications & branding** (Super Admin / Admin)
   - **Every alert, page by page** (Attendance, Appointments, CEO Desk & Tasks, Price requests, Stock, Trials, Leave, Chat, Accounts, Petty cash, Changes):
     - **On / off**
     - **Sound:** Default, Chime, Urgent, Bell, Ding, Pop, Alarm, Soft or No sound. ▶ plays it.
     - **Phone / desktop:** off = only shown inside the CRM, nothing in the phone's top bar.
     - **Title / text template:** `{title}` and `{body}` keep the normal wording, `{name}` is the CRM name. For example `⚠ {title}`.
   - Applies on every page within a few minutes.
   - In the Android app the chosen sound plays while the app is open and in the top-bar notification. This needs the new APK.
   - **CRM name and logo:** shown in the sidebar, on the login page, in page titles and in notifications.
   - The phone home-screen app name and icon are set when the app is built. Send the logo and name to have the APK rebuilt with them.

# Update — 26 Oct (a): Attendance engineer-wise totals, order pop-up with Edit, "your request was changed" alerts

**Upload:** `api/` and `crm/`, then press **Ctrl+Shift+R** once.
- **New file:** `api/includes/ChangeNotice.php`.
- **Database:** table `ChangeNotice` is created automatically.

1. **Attendance → All employees: Engineer-wise total** (Admin / Super Admin)
   - Each person's month: **present**, half days, **absent**, **on leave**, **not marked**, total hours and average hours a day, with an *All employees* total.
   - *Not marked* = working days so far (Mon–Sat) with no punch-in, leave or absent entry.
   - It follows the month / year chosen below.
2. **Orders: open an order in a pop-up**
   - Clicking an order row now opens it in a pop-up with the materials (tick what was supplied, partial / not delivered with a reason), the order facts, the PO / PDF, and an **✎ Edit order** button that opens the edit form directly.
   - Choosing *Partially complete* / *Not delivered* in the Delivery column opens the same pop-up.
3. **Alerts when someone changes your request**
   - When the CEO, an admin or a manager changes or deletes something that belongs to another person, that person gets an alert, for example **"✎ MD Super changed your leave"** or **"✎ Admin User changed the delivery status of your order"**.
   - The alert shows as a toast with sound, a phone notification in the app, and an entry on the Alerts page. It links to the right page.
   - Covered:
     - leave (changed / deleted / marked for you)
     - attendance marked absent or leave
     - orders (edit, delivery, procurement, price / proforma, expected date, supplied materials)
     - trials (progress, request data, savings report, DC)
     - appointments, meetings / follow-ups, tasks
     - price requests (revised / deleted), quotations
     - CEO Desk items (when the sender edits the items)
     - fuel expense and its bills, petty cash entries, MOM, meeting reports
     - sales report (order value / entries)
   - Changes you make yourself don't alert you.
   - Approvals that already have their own alert (leave / trial approve or reject, price request answers, CEO Desk replies) are not repeated.

# Update — 24 Oct (b): Trial progress while waiting for approval (up to 10 open trials), engineer-wise totals on Fuel expense and Leave

**Upload:** `api/` and `crm/`, then press **Ctrl+Shift+R** once. No database changes.

1. **Trials**
   - The **Trial progress** dropdown now shows while a trial is **waiting for approval** too, not only after approval.
   - An engineer can raise a new trial once **every** open trial (waiting for approval or approved) has its progress filled in.
   - Each engineer can have up to **10 open trial requests**. The 11th is refused until one is completed.
   - **Other reason:** a reason typed once is added to the dropdown under *"Other reasons used before"*, so anyone can pick it next time. **+ Other reason (type new)…** adds a new one.
   - Picking *completed* while a trial still waits for approval saves the status. The savings report opens after approval.
2. **Fuel expense (admins)**
   - A new **Engineer-wise total** card at the top shows, for the chosen month, each engineer's days, official km, fuel, misc. and **total claim**, plus an *All engineers* total.
   - Click an engineer to see only their entries in *All employees*. Click again to show everyone.
3. **Leave (admins)**
   - A new **Employee-wise leave** card at the top shows, for each person, total days, casual, sick, personal, half days, permission hours, absent, LOP days and pending requests, with a total row.
   - Switch between **Month** and **Year**, and use ‹ › to move between periods.
   - Engineers still see only their own figures.

# Update — 24 Oct (a): Date filter in CEO Desk → Tasks, new trial after the trial progress is filled

**Upload:** `api/` and `crm/`, then press **Ctrl+Shift+R** once. No database changes.

1. **CEO Desk → ✅ Tasks: date filter**
   - A new **Assigned:** bar offers All dates, Today, Yesterday, Last 7 days, This month, or **Pick dates…** (from / to).
   - It filters **My tasks**, **Assigned by me** and **All tasks** by the date the task was assigned.
   - **Completed** keeps its own date filter (by completion date). **Team live** always shows now.
2. **Trials: new request after the progress is filled**
   - An engineer can raise a new trial request once their earlier approved trial has its **Trial progress** filled in: running, postponed, completed or other reason.
   - Until then, **+ New trial request** stays off and a note says which trial needs its progress.
   - A trial still waiting for approval also holds the next request, as before.
   - **This replaces the old rule.** Before, a trial marked running or completed blocked a new request until its savings report was submitted. Now any filled progress is enough.

# Update — 22 Oct (a): Petty cash monthly PDF, location required for sales engineers, Tasks inside CEO Desk, CEO Desk date-wise

**Upload:** `api/` and `crm/`, then press **Ctrl+Shift+R** once.
- **New file:** `api/includes/LocationGuard.php`.
- No database changes. Nothing is removed from the CEO Desk or Tasks.

1. **Petty cash: monthly PDF report**
   - Press **📄 Monthly PDF**, then choose the month and the letterhead (TMS / APJ). Use **View** or **Download PDF**.
   - The report shows the opening balance, received, spent and closing balance, the limit and alert amount, and every entry with its category, paid to, bill count and running balance.
   - It ends with spending by category and signature lines for Prepared by, Checked by and Approved by.
2. **Location required for sales engineers**
   - For **Sales / Sales Engineer** users, location must be on to use the CRM.
   - If location is off, or not allowed for the site or app, every page is covered by a **"Turn on your location"** screen with steps and a **Check again** button.
   - The server enforces it too: saves from a sales engineer without a current location (less than 15 minutes old) are refused. Reading pages still works.
   - Signing in or out and the "location off" report are always allowed.
   - Admins, Managers and Accounts are not affected.
3. **Tasks moved into CEO Desk**
   - The sidebar now shows **CEO Desk & Tasks**, and the page has **📨 Desk | 📄 Quotations | ✅ Tasks** tabs.
   - The Tasks tab is the full Tasks page (timers, own / assigned / team / completed).
   - Old links and task alerts open the Tasks tab automatically. All existing CEO Desk items and tasks stay as they are.
4. **CEO Desk: date-wise list and date filter**
   - The list is newest first.
   - Items you haven't read yet are on top under **"New — not read yet"**.
   - Everything already read is below, grouped by date (Today, Yesterday, then by date).
   - The new **date filter** offers All dates, Today, Yesterday, Last 7 days, This month, or **Pick dates…** (from / to).

# Update — 20 Oct (b): Petty cash limit + low-balance alert, Quick search across the whole CRM

**Upload:** `api/` and `crm/`, then press **Ctrl+Shift+R** once.
- **New file:** `api/controllers/SearchController.php`.
- **Database:** table `PettyCashSetting` is created automatically.

1. **Petty cash limit and low-balance alert:**
   - Super Admin / Admin press **⚙ Limit & alert** on the Petty cash tab and set:
     - the **limit** (the most cash to keep in hand, e.g. ₹20,000)
     - the **alert amount** (e.g. ₹3,000)
   - Cash received that would take the balance above the limit is refused, and the message says how much can still be received.
   - An expense can never be more than the cash in hand.
   - When an expense takes the balance to the alert amount or below:
     - a red **"Petty cash is low"** banner shows how much to top up, with a **+ Record top-up** button that fills in the amount
     - everyone with petty cash access gets a **💵 Petty cash is low** alert (toast, sound and the Alerts page)
   - The *Balance in hand* tile shows a bar against the limit.
   - Leave a box empty to turn that check off.
2. **Quick search:**
   - Press **Ctrl + K** (⌘ K on Mac) anywhere, or click **Quick search…** in the top bar. On phones, use the ⌕ icon.
   - One box searches:
     - pages
     - customers, products, quotations, orders, price requests, trials, appointments
     - CEO Desk, MOM, internal meetings
     - vendors, purchase orders and people (admins)
     - petty cash (people with access)
   - Each person only finds what they can already see. Engineers find their own quotations, orders, requests and visits, and pages set to *Hidden* are left out.
   - Use ↑ ↓ and Enter, or click a result. It opens the page with that record already typed into the page's search box (customers open their detail page, trials open the trial).

# Update — 20 Oct (a): Petty cash (Fuel expense page) with bills and page access

**Upload:** `api/` and `crm/`, then press **Ctrl+Shift+R** once.
- **New files:** `api/controllers/PettyCashController.php`, `crm/petty-cash-app.js`.
- **Database:** tables `PettyCash` and `PettyCashBill` are created automatically.
- **New folder:** `api/uploads/petty-cash/` (bills) is created automatically.

1. **Petty cash tab** on the Fuel expense page (⛽ Fuel expense | 💵 Petty cash):
   - **+ Cash received**: cash from the bank or MD.
   - **+ Expense**: date, amount, what it was for, category, paid to, bill no. and how it was paid.
   - Attach one or more **bill photos or PDFs** when saving, or later with **📎 Add bill** on the row. Tap a bill to view it.
   - Tiles show the **opening balance**, **received**, **spent** and **balance in hand**, and each row shows the running balance.
   - A warning lists expenses that still have no bill.
   - **⬇ Excel** downloads the cash book for the chosen dates.
2. **Who can see petty cash:**
   - By default only the **Super Admin, Admin and Accounts** users can see petty cash.
   - Everyone else doesn't see the tab until the Super Admin gives access. Go to **Users → Page access → "Petty cash"** and choose **View only**, **Edit (no delete)** or **Full access**.
   - The server enforces this too: a hidden user cannot read petty cash, and a view-only user cannot add, edit or delete.

# Update — 17 Oct (d): Internal meetings page, MOM page (TMS / APJ letterhead PDF)

**Upload:** `api/` and `crm/`, then press **Ctrl+Shift+R** once.
- **New files:** `api/controllers/MeetingReportController.php`, `crm/meeting-notes-app.js`, `crm/internal-meetings/index.html`, `crm/mom/index.html`.
- **Database:** tables `InternalMeeting` and `Mom` are created automatically.
- Both pages appear in the sidebar under **Operations**. They are also in **Users → Page access**, so you can hide them or set them to view only per user.

1. **Internal meetings** (team meetings):
   - **+ New meeting report:** date, time, topic, who attended, **what we discussed** (one point per box) and **next actions**, each with an owner and a due date.
   - Each report gets a number like **IM-2610-001**.
   - The action owner ticks the action when it's done. Overdue actions show in red.
   - **My open actions** lists what is still pending for you.
   - Everyone sees the reports they wrote, attended or own an action in. Admins see all.
2. **MOM — minutes of meeting** (customer meetings):
   - Choose the **TMS** or **APJ** letterhead.
   - Fill in the customer (search fills the name and address), date, time, venue, subject, attendees on both sides, points discussed, action points (responsibility, target date), next meeting and remarks.
   - **Save & open PDF** gives the MOM on that company's letterhead. Numbers look like **TMS/MOM/2610/001** or **APJ/MOM/2610/001**.
   - Engineers see their own MOMs. Admins see all.
3. **Letterhead address:**
   - On the MOM page, Admin / Manager can open **✎ Letterheads (address)** and change the company name, address, phone, e-mail and GST for TMS and APJ.
   - The same letterhead is used on purchase order PDFs.

# Update — 17 Oct (c): HR — father's and spouse's contact numbers

**Upload:** `api/` and `crm/`, then press **Ctrl+Shift+R** once.
- **Database:** columns `User.fatherPhone` and `User.spousePhone` are added automatically.

1. **HR page:** the employee profile's **Personal** section has two new fields, **Father's contact number** and **Spouse's contact number**. Fill them in with **Edit**, then **Save**.
2. **Fix (server):** the automatic database update now adds every new column, even when two parts of the CRM add columns to the same table in one request. Before this, a column could be skipped.

# Update — 17 Oct (b): New trial when a trial is on hold, monthly volume on price requests

**Upload:** `api/` and `crm/`, then press **Ctrl+Shift+R** once.
- **Database:** column `PriceRequest.monthlyVolume` is added automatically.

1. **Trials — new trial request by progress:**
   - An approved trial set to **Trial postponed** or **Other reason** no longer blocks the engineer. The **+ New trial request** button turns on, and the trial's row shows a **+ New trial request** button too.
   - **Trial running** and **Trial completed → report** still block. A trial marked completed needs its savings report first, as before.
2. **Price requests — monthly volume:**
   - New **Monthly volume** field on each item and a separate **Monthly vol.** column in the request table.
   - The Excel template has a **Monthly Volume** column, and the upload reads it.
   - It is only for the admin and is **not** copied into the quotation.
   - Fix: the **Existing** price column now shows the price the engineer entered (it showed "—" before).

# Update — 17 Oct (a): PO PDF reading, existing price, fuel bills, trial progress, app sound, CEO Desk numbers, visit check

**Upload:** `api/` and `crm/`, then press **Ctrl+Shift+R** once.
- **New files:** `crm/po-extract.js`.
- **New folder:** `api/uploads/fuel-bills/` is created automatically.
- **Database:** all new columns and the table `FuelExpenseBill` are added automatically.
- **Phone app:** install the new APK from Releases (needed for the notification sound).

1. **Orders — read the PO PDF:**
   - Choose **Purchase order** and pick the PO PDF. The CRM reads item code, description, quantity, price, line value, PO number, PO date, PO total and the customer name.
   - Works with different PO layouts (one- or two-line headings, serial-number columns, descriptions on the next line, discount columns).
   - Every line stays editable: code, name, qty and price. The order value updates as you edit unless you typed your own.
   - The customer is filled in automatically when the name on the PO matches a customer.
   - **Verbal** orders work as before: add the items by hand.
   - Scanned PDFs (photos with no text) can't be read; you'll see a message and can add the items by hand.
2. **Price requests — customer's existing price:**
   - New field **"Customer's existing ₹/unit"**. It fills itself from the last order or quotation price for that customer and code, and can be edited.
   - It is shown in a new **Existing** column.
3. **Fuel expense — bills and misc. items:**
   - On the close form, in Edit and with the 🧾 button: add misc. items (description, amount, bill no., photo or PDF) and attach petrol bills.
   - The **Misc.** amount becomes the total of the misc. items.
   - Admin sees all bills with **🧾 View**.
4. **Trials — progress dropdown** (approved trials):
   - Choose **Trial running**, **Postponed** (asks for the new date), **Completed** (opens the trial for the report) or **Other reason** (asks for the reason).
5. **Phone app sound:**
   - Alerts now play the phone's notification sound and vibrate.
   - When the app is in the background, a phone notification appears; tapping it opens the right page.
   - Android 13+ asks once for notification permission.
6. **CEO Desk — numbers:**
   - Every CEO Desk item now gets a number like **CEO-2610-0001** (older items numbered automatically).
   - On the Quotations page, type that number in the price-request box to load the customer and items. Everything stays editable.
   - Quotation items on the CEO Desk can be edited with **✎ Edit items**.
7. **Appointments — confirm and visit check:**
   - The engineer presses **Confirm**, and the person who booked the visit is told.
   - After the visit time the engineer gets **"Did you visit …?"**. They answer **Visited** (with a note) or **Not visited** (with a reason) and can book the next follow-up date.
   - Past visits with no answer are listed at the top of the Appointments page.

# Update — 16 Oct (e): Android app (.apk), Windows app (.exe), server security hardening

**Upload:** `api/` and `crm/` (icons fixed), then press **Ctrl+Shift+R** once.
- **New on the server:** `api/storage/` is created automatically (blocked from the web).

**Apps:**
- The phone and Windows apps are built on GitHub; see `apps/README.md`.
- Download them from github.com/kso2643/TMSCRM → **Releases → "APJ CRM apps"**.
- Both open https://crm.apjtech.in, so they always show the latest CRM.

**Server security (important):**
1. **JWT secret:**
   - If `api/.env` has no `JWT_SECRET` (or still the example value), a strong random secret is now created and used.
   - Before this, the public default from the code would have let anyone forge a login.
   - Everyone may need to log in again once.
   - Best: set your own long `JWT_SECRET` in `api/.env`.
2. **`api/.htaccess` blocks** `.env`, `.sql`, `.md`, `.log` and back-up files, plus the folders `config`, `includes`, `controllers`, `database`, `scripts` and `storage`.
   - Before this, `api.apjtech.in/.env` or `scripts/seed.php` might have been reachable.
   - Scripts uploaded into `uploads/` can't run.
3. **Security headers** on every API reply: no-sniff, no framing, strict referrer, and HSTS on HTTPS.
4. **PWA icons:** the old ones were 1×1 placeholders and are now real.

# Update — 16 Oct (d): Appointments private to each engineer, page access (view only / edit / delete) per user

**Upload:** `api/` and `crm/`, then press **Ctrl+Shift+R** once.
- **New file:** `api/includes/PageAccess.php`.
- **Database:** column `User.pageAccess` is added automatically.

1. **Appointments are private:**
   - Engineers (and everyone who is not an Admin) now see only the visits **assigned to them or booked by them**, in every view (Month, Day, Week, Planner, Customers).
   - The "All engineers" filter is hidden for them.
   - Opening someone else's appointment by link is refused.
   - **Super Admin and Admin** still see everyone's appointments.
2. **Page access per user** (Users page → **Page access**, Super Admin only):
   - For each page pick one level:
     - **Full access** — view, add, edit, delete;
     - **Edit (no delete)**;
     - **View only** — read only;
     - **Hidden** — removed from the menu; opening it shows "no access".
   - "Set all to" buttons change every page at once.
   - The pages covered are:
     - Customers, Meetings, Products, Stock;
     - Product catalogue, Catalogues & documents;
     - Quotations, Orders, Trials, Price requests, Projects & Tooled-up, CPR;
     - Appointments, Tasks, Vendors & POs, Accounts, CEO Desk, Sales report.
   - On a view-only page a yellow "View only" badge shows at the top and the add / edit / delete buttons are hidden. On an "Edit" page the delete buttons are hidden.
   - **The server refuses the same actions**, so nothing can be changed even from an old open tab.
   - Everyone keeps full access until the Super Admin limits them. The Super Admin always has full access.
   - Attendance, leave, chat and payroll keep their own rules (punch-in and applying for leave always work).

# Update — 16 Oct (c): Attendance — Admin / Super Admin mark absent or leave

**Upload:** `api/` and `crm/`, then press **Ctrl+Shift+R** once.
- No new files and no new tables.

**Attendance → All employees → "Mark attendance — absent / leave":**
- Pick a date (today by default) to see every employee's status for that day:
  - Present, Not punched in, Absent, On leave, Half day or Leave pending;
  - a count at the top.
- **Mark absent** → saved as an approved **Absent (loss of pay)** for that day, with an optional reason.
- **Leave…** → Absent, Casual, Sick or Personal leave (any number of days, optional loss of pay) or a Half day.
  - For someone who has already punched in, only Half day is offered.
  - A full-day absent is refused if they punched in that day.
- **Undo** removes something marked by mistake. Leave applied by the employee is handled on the Leave page.
- Everything marked here appears on the **Leave page and calendar** (shown as "Marked absent") and is counted on the **payslip** (absent = loss of pay).
- Only Admin and Super Admin can mark.

# Update — 16 Oct (b): Tooled-up categories you can edit, sales report by tax invoice, APJ GST number

**Upload:** `api/` and `crm/`, then press **Ctrl+Shift+R** once.
- No new files and no new tables.

1. **Tooled-up — categories:**
   - **＋ Add to <category>** at the bottom of each category adds a new item to that category's list. It is saved for everyone and ticked straight away.
   - **＋ New category** under the category list creates a category and its first item.
   - **Admin / Super Admin** can also:
     - use **✎ Rename** and **🗑 Delete** on a category;
     - use ✎ and 🗑 on each item.
   - Ticks are kept when you rename something.
   - **Components added by hand:** give one a category and, when you save, it goes into that category's list (a new name makes a new category).
   - Lists are kept per machine type (VMC / HMC / CNC / VTL); "Other" machines use the VMC list.
   - "Back to built-in list" in Machine checklists still resets a machine type.
2. **Sales report — tax invoices:**
   - **+ Sales entry** now asks for:
     - **Engineer who made the sale** (dropdown of all engineers; engineers get their own name);
     - **Tax invoice date** and **Tax invoice no.**;
     - customer and **Sales value (before tax)**;
     - optional order value, quantity and note.
   - **⤒ Import invoices** loads many at once from Excel / CSV. The columns are Engineer, Tax invoice date, Tax invoice no, Customer, Sales value, plus optional Order value, Qty and Note.
     - Similar headings (Invoice date, Party, Taxable value…) also work.
     - Dates can be 15-10-2026, 15/10/26 or Excel dates.
     - Engineers are matched by name or e-mail.
     - An invoice already imported is skipped.
     - **⬇ Invoice template** gives a ready file.
   - Invoiced sales count in **Total made** for that engineer, in the period of the tax invoice date.
3. **APJ GST number** corrected to **33ABECA9840L1ZE** (a letter was missing). It is fixed in:
   - the APJ quotation page and its PDF;
   - APJ purchase orders;
   - APJ payslips.

# Update — 16 Oct: Remind the engineer, fold sidebar sections, CEO Desk "Get price" + attachments + Report to, catalogue brand folders + links, Sales report

**Upload:** `api/` and `crm/`, then press **Ctrl+Shift+R** once.
- **New files:**
  - `api/controllers/SalesReportController.php`
  - `crm/sales-report/index.html` and `crm/sales-report-app.js`
  - a new React sidebar file `layout-5d2c8e71f4a39b06.js`
- **Database:** the new tables (`MdDeskFile`, `SalesEntry`) and columns are added automatically the first time each page is opened:
  - CEO Desk: `assignees`, `reportTo`
  - catalogues: `linkUrl`, `thumbName`
  - orders: `orderValue`
  - appointment alerts: `note`, `sentById`
- New upload folder `uploads/md-desk/` (created automatically).

1. **Appointments → remind the engineer:**
   - **🔔 Remind** on each scheduled visit in the Day view, and **🔔 Send reminder to engineer** in the visit's edit window.
   - You can type a message.
   - The engineer gets a pop-up on every page: "🔔 Reminder from <name>", with the message, the customer and the date.
   - An Admin or the person who booked the visit can send it, as many times as needed.
2. **Sidebar sections fold:**
   - Click a heading (CRM, Sales, Reports, Operations, Admin…) to minimise or open it.
   - The page you are on stays visible.
   - Folds are remembered and work on every page.
3. **CEO Desk:**
   - **"Price given" is now "Get price"**, a task to get the price from the supplier:
     - Add the items (code, product, qty); the customer, price and supplier are optional.
     - Set a "Need the price by" date.
     - The person it is given to presses **💰 Enter supplier prices** and types the supplier, price, discount % and lead time per item.
     - Saving posts a summary in the thread so the sender is told.
   - **Attachments:**
     - Add screenshots / images, PDF, Excel or Word when sending, or later with **📎 Add**.
     - Images show as thumbnails: 👁 opens them large, ⬇ downloads.
     - PDFs open in the page; Excel and Word files download.
   - **Several people = one shared task.** Everyone picked sees the same item, thread and status; anyone of them can mark it done.
   - **Report to:** tick the box and pick any users. They see the item, its replies and when it is done ("📋 Reported to you").
4. **Catalogues & documents → brand folders:**
   - Every brand shows as a folder with a thumbnail (the first page of its catalogue, or the brand initials) and the file count.
   - Click a folder to see all that brand's files.
   - **🔗 + Add link** adds a catalogue as a link (brand website / Drive), with no file to upload.
   - **🔗 Copy link** on a folder gives a direct link to that brand's folder to share (`/documents/#brand=…`).
   - **All files** shows the old list.
   - Thumbnails are made once in the browser and saved for everyone.
5. **Sales report** (new page, sidebar → Reports):
   - Per engineer, for any period (week / month / quarter / financial year / custom):
     - orders got and their value;
     - quantity ordered and supplied;
     - delivered orders and value;
     - manual entries;
     - **Total got**, **Total made** and **Made %**.
   - **Order value:** a new optional box on the order form. Missing values can also be typed straight into the report's Orders list.
   - **+ Manual entry** is for orders or billing that are not in the Orders page: engineer, date, customer, reference, qty, order value, billed value and note. Entries can be edited and deleted.
   - **Excel (CSV)** download.
   - Engineers see only their own figures.

# Update — 15 Oct (b): Customer Edit for everyone, Appointments by customer / week / engineer, Tooled-up size + description

**Upload:** `api/` and `crm/`, then press **Ctrl+Shift+R** once.
- **New files:** the React Customers page file `customers/page-7b3e19c5d2a4f806.js`.
- No database changes.

1. **Customers → Edit:**
   - The compiled Customers page showed **Edit** only for the role "ADMIN", so the Super Admin, managers and engineers never saw it.
   - It now shows for every logged-in user, which matches the server: anyone can already edit a customer.
2. **Appointments:**
   - **Customers** view (new):
     - Lists **every customer**, with the last visit and the next planned visit (or "Not planned").
     - Each row has *engineer · date · time · Assign*.
     - The Super Admin / Admin can assign any engineer; an engineer plans their own visits.
     - Filters: All / No visit planned / Visit planned, plus search.
   - **Week** view (new): engineers down, Monday–Sunday across.
     - Each day shows that engineer's visits (time · customer), with a visit count per engineer.
     - **＋** in a cell books a visit for that engineer on that day; click a visit to edit it.
     - ‹ / › move a week at a time.
   - **Day** view: visits grouped **by engineer**.
   - **Engineer filter** (All engineers / one engineer) works on every view.
3. **Tooled-up:**
   - Every ticked item has **Holder / size** and **Description** boxes next to the quantity; so does every hand-added component.
   - Both show when viewing and pricing, and in the quotation description (as "size …").

# Update — 15 Oct (a): PDFs open in the page, Machine accessories removed, Projects = files + tools, Tooled-up category list, Super Admin delete, order brands

**Upload:** `api/` and `crm/`, then press **Ctrl+Shift+R** once.
- **New files:** `crm/pdf-view.js`, and a new React sidebar file `layout-a61d4e9b3c7f2508.js`.
- No new tables.

1. **PDFs open again:**
   - On **Catalogues & documents**, the Product catalogue PDF tab and project files, a PDF now opens in a viewer **inside the page**, page by page, with Download / New tab / Close (Esc).
   - Before, it opened a new tab after loading, which browsers block as a pop-up.
   - If a file cannot be read, the viewer says why.
2. **Machine accessories page removed:**
   - Gone from both sidebars. The old link opens **Tooled-up**.
   - Requests already made there (ACC- numbers) are listed on Tooled-up, and their numbers still load into quotations.
3. **Projects** now has only:
   - **project files**: 3D STEP / IGES, 2D DWG / DXF / PDF, images, Office, ZIP, up to 50 MB;
   - **tool selection per machine**: operation, tool type, tool, item code, brand, qty, price, RPM, feed, Vc, pockets (cutters only), holder, specification.
   - No checklist and no hand-added components on Projects.
   - Admin pricing and the quotation description (brand, specification, operation) are unchanged.
4. **Tooled-up:**
   - The checklist is a **category list** on the left. Click a category and its items load on the right (tick + quantity). Each category shows how many items are ticked.
   - **Collets are separate:** ER16, ER20, ER25, ER32 and ER40 collet sets, single-size ER collets, sealing collets, tapping collets, collet nuts, collet spanners (plus spring collets on CNC / VTL).
   - The project files box shows only on Projects.
5. **Delete for the Super Admin:**
   - Orders now have a **🗑** button on every row in the list.
   - Tasks have **Delete** in the "assigned by me" list too, not only in the queue view.
   - Vendor POs, quotations and CEO Desk already had Delete for the Super Admin. Other users still cannot delete.
6. **Orders — brand:**
   - New **Brand** column (the brands on the order's items) and a **Brand** filter.
   - Each item in the order form has a **brand dropdown** (shared brand list; **＋ Other…** adds a new brand for everyone). The hand-entry form uses the same dropdown.
7. **Stock check:** unchanged and working. **🗂 Stock check (count)** on the Stock page (Admin / Manager): pick the place, type the counted Nos, save — the stock is set to the counted Nos and the check is recorded.

# Fix — 14 Oct (b): Customers / Dashboard / Products pages not opening ("Application error")

**Upload:** `crm/`, then press **Ctrl+Shift+R** once. If a page still shows the error, clear the site data once (DevTools → Application → Clear storage).

- **Cause:** the sidebar entry for **Projects** added on 13 Oct used an icon name that does not exist (`__tmsBuilding` instead of `__tmsBuilding2`). The compiled React sidebar crashed on every React page: Customers, Customer map, Dashboard, Products, Analytics, Activity and others.
- **Fix:**
  - Corrected the icon name.
  - The sidebar now loads from a new file name, `layout-f2a7c93e1d5b8046.js`, so browsers cannot keep using the broken cached copy.
  - The two earlier sidebar files were corrected as well.
- **Checked:** all sidebar files now reference only icons that exist. Customers, Dashboard, Products, Analytics, Customer map and Activity open without errors for an Admin and an Engineer, and the sidebar shows Projects, Tooled-up, Machine accessories, Catalogues & documents and CEO Desk.

# Update — 14 Oct (a): Super-Admin deletes, new products → Products + Stock, project files & tool selection, Catalogues & documents, stock check, locked order header

**Upload:** `api/` and `crm/`, then press **Ctrl+Shift+R** once.
- **New files:**
  - `api/includes/ProductRegistry.php`
  - `crm/documents-app.js` and `crm/documents/`
  - a new React sidebar file `layout-e5b92c07d14a6f38.js`
- **Database:** new columns are added automatically (tool details on `ToolingItem`; type / brands / notes on catalogue files) and a new `ToolingFile` table. Uploaded files go to `api/uploads/tooling/` and `api/uploads/catalogues/`.

1. **Delete is Super Admin only** for CEO Desk items, tasks, quotations, orders and vendor POs. Other users no longer see the Delete buttons, and the server refuses the delete for them.
2. **New products are added everywhere at once:**
   - A product typed in by hand on an **order**, **quotation**, **vendor PO** or **stock entry** (and any product added on the Products page) is now also created in **Products** and **Stock** (0 Nos).
   - An item with no code gets one automatically: MAN-0001, MAN-0002…
   - The new product can be edited on the Products page. Existing products are reused, never duplicated.
3. **Projects:**
   - **Project files:** attach 3D models (STEP / IGES / X_T…), 2D drawings (DWG / DXF / PDF), PDFs, images, Office files or ZIP, up to 50 MB each.
     - Files picked before the first save upload right after it.
     - Open / download / remove at any time (engineer who raised it or an Admin).
   - **Tool selection (operation-wise)** for each machine:
     - operation, tool type, tool selected, item code, brand, qty, price
     - RPM, feed, cutting speed Vc
     - **no. of pockets** (only for cutters)
     - holder
     - **specification**, with a hint for each type (end mill, drill, tap, reamer, cutter, insert…)
   - The admin sees all of it when pricing.
   - The quotation description includes the brand, specification and operation.
4. **Catalogues & documents** replaces the **Categories** page (the old link redirects):
   - Upload brand catalogues (PDF), presentations (PPT), reports, price lists, datasheets (Excel / Word / images / ZIP), with several brands per file.
   - Filter by type and brand, and search.
   - Everyone can open / download. Admins can upload, **edit** (title, brands, type, notes, replace the file) and **delete**.
   - The same files appear in the Product catalogue page's PDF tab.
5. **Orders page:** the **header row and the customer column are locked**, so they stay in place while the list scrolls down or sideways.
6. **Stock → 🗂 Stock check (count):**
   - Pick the place (Hand / Local city / State), type the **counted Nos** for each item (filter, "only rows that differ") and save.
   - Each quantity is set directly to what was counted, the change shows in the item's history, and the check is recorded (who, when, how many counted / changed).
   - Admin / Manager.

# Update — 13 Oct (c): Projects, Tooled-up and Machine accessories pages

**Upload:** `api/` and `crm/`, then press **Ctrl+Shift+R** once.
- **New files:**
  - `api/controllers/ToolingController.php`
  - `crm/tooling-app.js`
  - the folders `crm/projects/`, `crm/tooled-up/` and `crm/machine-accessories/`
  - a new React sidebar file `layout-d84a1f6e2c9b7053.js`
- **Database:** the new tables are created automatically on first use: `ToolingRequest`, `ToolingMachine`, `ToolingItem`, `ToolingPriceLog` and `ToolingChecklist`.

Three new pages under **Sales**: **Projects**, **Tooled-up** and **Machine accessories**. They work the same way:

1. **Engineer creates a request:**
   - Search and pick the **customer**, add a title and notes.
   - Add one or more **machines**: VMC, HMC, CNC lathe, VTL, or **Other** (a box opens to type the machine, e.g. Turn-mill). Enter the make / model and the number of machines.
   - Each machine shows its **checklist** by category. **Tick** what the customer needs and enter the **quantity**:
     - VMC and HMC use the VMC accessories checklist (88 items: tool holders, collets, cutting tools, measuring, work holding, storage, hand tools, maintenance, inspection, consumables).
     - CNC and VTL use a turning list.
   - **+ Add component** adds anything that is not on the list by hand.
   - **Save draft**, or **Send for approval**.
2. **Admin approves:**
   - Enters the **item code, brand / spec, price and discount** for each line (the quantity can be corrected too).
   - **Approve & give number** generates the number:
     - **PRJ-yymm-nnnn** for projects
     - **TUP-yymm-nnnn** for tooled-up
     - **ACC-yymm-nnnn** for accessories
   - **Reject** (with a note) sends it back to the engineer to fix and re-send.
3. **Quotation:**
   - On the Quotations page (TMS or APJ), enter that number in the **"Price request / approval no."** box and press **Load approved prices**.
   - Every item comes in with its item code, description (item + machine), quantity, price and discount.
4. **Negotiation (after approval):**
   - **🤝 Negotiate prices / discounts.** An admin's change applies at once. An engineer's change is sent to the admin as a proposal (status *Negotiation*) and the admin approves or turns it down.
   - A note is required for every change. The **Price & negotiation history** shows old → new price and discount, who changed it and why.
   - The quotation always uses the latest approved prices.
5. **Lists and checklists:**
   - Status tiles: Draft / Waiting for approval / Approved / Negotiation / Rejected.
   - Admins have an **engineer filter**; engineers see only their own requests.
   - Admins can **upload their own checklist** (Excel: Category, Item) per machine type under **☑ Checklists**, download the current list, or go back to the built-in one.

# Update — 13 Oct (b): turning & milling in the savings report, PO brand + customer per item, CEO Desk, Users page

**Upload:** `api/` and `crm/`, then press **Ctrl+Shift+R** once.
- **New files:** `crm/users-app.js`, and a new React sidebar file `layout-c30d5e7a1b2f4c86.js` (it shows "CEO Desk").
- **Database:** new columns are added automatically: `PurchaseOrderItem.customerName`, `MdDeskItem.items / customerId / batchId` and `User.deletedAt`.

1. **Savings / comparison report — turning and milling details:**
   - **Turning / boring:**
     - Tool rows: turning type (OD roughing / finishing, ID boring, facing, profiling), insert ISO code (e.g. CNMG 120408), insert grade, nose radius, chip breaker and tool holder.
     - Cutting rows: Vc, RPM, feed per rev, depth of cut and length of cut.
     - Calculated: **table feed Vf** (feed × RPM) and **cutting time per pass**.
   - **Milling:**
     - Tool rows: cutter diameter, cutter type (face / shoulder / slot / high-feed / copy / solid end mill), insert ISO code, grade, arbor, number of pockets (Z) and entry angle.
     - Cutting rows: Vc, RPM, feed per tooth, ap, ae (width of cut) and length of cut.
     - Calculated: Vf (fz × Z × RPM) and cutting time.
   - The same rows appear on the sheet preview, the PDF and the Excel file.
   - Changing the operation clears a turning or cutter type that does not belong to the new operation.
2. **Vendors → Purchase order, each item now has:**
   - **Brand:**
     - The dropdown lists the vendor's own brands first, then every brand in use (products, vendors, added by hand).
     - **＋ Other (type new)…** adds a brand, and it then shows in the list for everyone.
     - The brand prints on the PO PDF next to the description.
   - **Customer (for whom):**
     - Type to search the customer list.
     - It is kept on the PO record and searchable from the PO list, but it is **not printed** on the vendor's PDF.
3. **MD desk is now "CEO Desk":**
   - **To:** tick **one or more people**; each gets their own copy, with its own status and replies. "Pick all" works per role, and "All admins" / "Everyone" are still there.
   - **Price given / New quotation:**
     - Search the **customer**. Their quotations are listed; click one to copy its items, prices and discounts.
     - Add or edit **item lines**: item code (with product suggestions), product, qty, price, discount %, and the net price is worked out.
     - The person receiving it sees the items table.
4. **Users page (Admin / Super Admin)** — rebuilt so every action works:
   - **Add user**: name, email, password, role, phone, department, designation and employee code.
   - **Edit**: change the name, email, role or details.
   - Reset password, lock / unlock, deactivate / reactivate.
   - **Delete:**
     - A user with no records is deleted for good.
     - Someone who already has quotations, meetings, attendance and so on is *removed* instead: they cannot log in and are hidden from the list, and those records keep their name.
     - The "Removed" filter shows removed users, with a Restore button.
   - Only the Super Admin can edit or remove a Super Admin or give that role.
   - Nobody can delete, lock or change the role of their own account.

# Update — 13 Oct (a): drilling & tapping in the savings comparison; operation-based rows

**Upload:** `crm/` only. The changed files are `crm/trial-sheet/index.html` and `crm/trials-app.js`, plus the version stamps on each page. Then press **Ctrl+Shift+R** once. No database changes.

1. **Savings / comparison report — rows now follow the "Type of operation":**
   - **Turning, boring, grooving, threading:** insert rows as before (insert grade, depth of cut ap, edges, insert price).
   - **Milling:** additionally shows *No. of pockets in cutter*.
   - **Drilling:**
     - Tool rows: *Drill diameter*, *Drill type* (solid carbide / HSS / brazed / exchangeable tip / indexable), *Drill (make / grade / coating)*, *Holder / collet*, *Inserts per drill* (indexable drills only).
     - Cutting rows: *Hole depth* and *Hole type* (through / blind), plus coolant (through-tool / external / MQL / dry).
     - Depth of cut and pockets are switched off.
   - **Tapping:**
     - Tool rows: *Tap diameter*, *Tap type* (spiral point / spiral flute / straight flute / forming / thread mill), *Thread size*.
     - Cutting rows: *Drill (hole) depth*, *Tap depth*, *Hole type*, coolant.
     - Typing the thread size (e.g. M10) fills in the pitch as the feed and the tap diameter, so RPM can be worked out from Vc.
   - **Drills and taps are compared as reground tools:**
     - Tool-life rows are *New tool, Regrind 1, Regrind 2…*.
     - *No. of uses (new + regrinds)* and *Regrind cost / regrind* are added.
     - CPC = (tool price + regrind cost × regrinds) ÷ total tool life.
     - Wording changes to match: "Taps / Drills used per year", "Cost of Taps", "Tool change time".
   - The screen, the sheet preview, the PDF and the Excel file all show the same rows. The Excel CPC formula includes the regrind cost.
2. **Existing data analysis:**
   - Drilling and tapping tools get *Drill / tap type*, *Hole type* and *Coolant* rows.
   - As with the other operation rows, these show only for drilling and tapping columns and are greyed out for the other tools.

# Update — 12 Oct (a): quotation notes & price negotiation, MD desk Quotations tab, shared meeting dropdowns

**Upload:** `api/` and `crm/`, then press **Ctrl+Shift+R** once.
- **New files:** `api/controllers/OptionController.php`, `api/controllers/QuoteFollowController.php`, `crm/quote-notes.js`.
- **Database:** new columns on `Quotation` (follow-up status, note, updated at / by) and new tables `QuotationNote` and `DropdownOption`. They are created automatically on first use.

1. **Quotations page — comments and price changes:**
   - Every saved quotation card now shows its follow-up status, the latest note or price, and a **💬 Notes** button.
   - While you edit a quotation, a **💬 Notes** tab opens the same panel at the side.
   - In the panel you can:
     - add a **Comment**;
     - record a **Price negotiation**, e.g. "customer asks ₹380 against ₹405";
     - record a **Price changed** (the final price).
   - For a price you pick the item, and the old → new price and the % change are shown in the history.
   - A negotiation note moves a *Pending* quotation to *Price negotiation* automatically.
2. **MD desk → new "📄 Quotations" tab:**
   - Lists every quotation, from engineers and admins (admins are tagged).
   - The tiles at the top show the count and value per status: Pending, Price negotiation, Trial, PO received, Comparison, Price concern, Closed and **Other**. Click a tile to filter.
   - You can change the status straight from the list. **Other** asks you to type the status yourself.
   - Filters: by person, by company (TMS / APJ), and search.
   - **Person-wise summary** shows each engineer / admin's quotations broken down by status.
   - **💬 Notes** opens the history, where you can add a negotiation or price change.
   - Engineers see only their own quotations; admins and the MD see everyone's.
3. **Meetings & follow-ups — "＋ Add new…" in the dropdowns:**
   - The Type, Status and Follow-up priority dropdowns (in both the new-meeting form and the edit drawer) now end with **＋ Add new…**.
   - Type the new choice and it is saved for **all users**. It also appears in the list filters.
   - Fixed: the page's `/meetings/meta` call had no route, so it always fell back to the built-in lists.

# Update — 11 Oct (c): roomier trial PDF; "Expected trial date"

**Upload:** `crm/` (only `crm/trial-sheet/index.html` and `crm/trials-app.js` changed), then press **Ctrl+Shift+R** once.

- **Trial (existing data) PDF:** taller rows, more padding, slightly bigger text and a wider label column. A normal sheet still fits on one page; a very long one continues on page 2 instead of being squeezed.
- **Expected trial date:** the trial date field is now called **Expected trial date**, and it prints at the top of the PDF next to the enquiry date.
- The trials page loads the sheet with a version number, so the new sheet shows up without clearing the cache.

# Update — 11 Oct (b): catalogue suggestions in quotations; drill depth + tap depth for tapping

**Upload:** `api/` and `crm/`, then press **Ctrl+Shift+R** once. No database changes.

- **Quotations (TMS and APJ):**
  - Typing in a line's Product code or Specification box now suggests from the **Product catalogue**. Each suggestion shows the serial no., type (Insert / Cutter / End mill / Drill / Tap) and the catalogue details: corner radius, ISO materials, diameter, pockets, insert that fits, flutes, thread size…
  - You can also search by thread size (e.g. M10), the insert a cutter takes, or the serial no.
  - Picking a product puts those details into the specification.
- **Trial sheet:** a **Tapping** tool now has both **Drill depth** (tap drill hole) and **Tap depth**. Drill depth has its own row on the sheet / PDF.

# Update — 11 Oct (a): trial sheet fixes, one trial at a time, savings PDF for Super Admin, optional target price, Product catalogue page

**Upload:** `api/` and `crm/`, then press **Ctrl+Shift+R** once.
- **New files:** `api/controllers/CatalogController.php`, `crm/catalogue/`, `crm/catalogue-app.js`, React sidebar file `layout-913c5f66e99c4e4e.js`.
- **Database:** new columns on `Product` (serial no., type and the type details) and a new `ProductCatalogueFile` table. All are added automatically, and existing products get serial numbers.

1. **Trial sheet:**
   - **Machining Area** now has options (OD, ID / bore, Face, Shoulder, Slot, Pocket, Profile, Hole, Thread…). It was empty before.
   - **Square size** and **Holding** now show for milling and turning-type operations too. Turning has its own holding list (turret, boring sleeve, VDI, BMT…).
   - New **Trial date** field. Trial date and machining area are printed on the sheet / PDF.
   - The **Trial recommendation** and **Expected improvement** sections are removed.
2. **Trials:**
   - Admins see the request PDF: a **📄 Request** button in the list, and the PDF shown inside the approval step.
   - An engineer can raise the **next trial only after the previous one is completed with its savings report**. Until then the button is disabled with a note. Admins are not limited.
   - The **savings report PDF is shown only to the Super Admin** (and the engineer who wrote it). Other admins see "submitted — shared with the Super Admin only".
3. **Price requests:** the target price is **optional**, in the form and in the Excel template.
4. **Product catalogue** (new page under Sales):
   - Tabs: Inserts / Cutters / End mills / Drills / Taps / General. Each type has its own details:
     - **Insert:** grade, corner radius, chip breaker, and the materials it cuts (ISO P M K N S H).
     - **Cutter:** diameter, **no. of pockets**, **insert that fits**. The insert list shows which cutters it fits.
     - **End mill / Drill / Tap:** diameter, flutes, lengths, coolant, thread size, pitch…
   - **Serial no.** for every product (also for products added on the Products page).
   - Several brands, with a brand filter and a material filter.
   - **Add by hand**, or **upload Excel** per type (download the type's template).
   - **Catalogue PDFs** tab: upload brand catalogues, then open or download them. Everyone can browse; Admin / Super Admin can edit.

# Update — 9 Oct (c): MD desk for everyone, supplier prices, several task timers, appointment days board, CPR without R/Y/G, any-format stock upload, leave → half/full day

**Upload:** `api/` and `crm/`, then press **Ctrl+Shift+R** once.
- **New files:** `api/includes/ColumnGuess.php`, `api/controllers/SupplierQuoteController.php`, React sidebar file `layout-2e9123d9af9081e5.js`.
- **Database:** new tables `MdDeskRead` and `SupplierQuote`, plus new columns on `MdDeskItem`, `Stock` and `Leave`. All are added automatically.

1. **MD desk:**
   - The "To" list now has **every user**, grouped by role, plus **All admins** and **Everyone**.
   - Items sent to someone **pop up on every page** for them, with Open / OK, noted, until they open or acknowledge them.
   - Every user now has MD desk in the menu. Engineers can reply, or send to the MD / admins.
2. **Price requests:**
   - **✎ Edit answer** on already-answered items (admin).
   - **🏭 Get price from supplier** inside each request:
     - pick a vendor (or type a name) and the items, and a ready message is made (Copy / WhatsApp / E-mail);
     - type the supplier's price, discount and lead time when they reply (editable, or mark "No quote");
     - the best supplier net price shows under each item's answer box;
     - prices already on vendor price lists show straight away.
3. **Tasks:**
   - Several tasks can run at the same time, each with its own timer, alongside the general timer. Any task can be started (no forced queue order).
   - Anyone can **add their own task** (Add / Add & start).
   - Team live shows every running task per person.
4. **Appointments → Planner:**
   - New **"Days → companies"** board: all the days across the top, and under each day the companies assigned (engineer, time, status), with **+ Assign** under every day.
   - The old company grid is still available as a toggle.
5. **CPR:** the Red / Yellow / Green rating is removed from the page. The Excel layout is unchanged.
6. **Stock and Products upload accept any Excel layout:**
   - Only a product code and a description are needed. Headings like "Product Code No.", "Description of Goods", "Closing Qty (Nos)" and "Rate / Unit" are recognised, and title rows above the table are fine.
   - Other columns are kept as the item's details and are searchable.
   - A single-sheet stock file with no place goes to Hand stock.
7. **Leave:**
   - Admins can **Count as…** on any request. A permission that ran over becomes a **Half day**, **Full day** or **Leave (n days)**, paid or **Loss of pay**.
   - **+ Mark leave for employee** records leave directly.
   - These count in the payroll working days: "Fill present days" also fills the LOP days.
   - The payslip shows them as "(from permission)" / "LOP", with an "of which loss of pay" line.
   - New **Calendar** tab: month view of everyone's leave by day.

# Update — 9 Oct (b): MD desk (Super Admin ↔ Admins) and Accounts pages, new "Accounts" user role

**Upload:** `api/` and `crm/`, then press **Ctrl+Shift+R** once.
- **New files:**
  - `api/controllers/MdDeskController.php`, `api/controllers/AccountsController.php`
  - `crm/md-desk/`, `crm/md-desk-app.js`, `crm/accounts/`, `crm/accounts-app.js`
  - new React sidebar file `layout-7612b4a732636738.js` and Users page file `page-55c7b43b32394684.js` (fresh names so browsers load the new menu; the old files stay too)
- **Database:** new tables `MdDeskItem`, `MdDeskReply` and `AccEntry` are created automatically.
- **Accounts staff:** in **Admin → Users**, create or edit the accounts staff and pick the new role **ACCOUNTS**.

**MD desk** (Admin menu; Super Admin and Admins only)
- Send a direct **Message**, an **Important task** (priority + due date), a **Price given** (customer, item code, product, price, discount) or a **New quotation given**.
  - For quotations you can pick one from the Quotations page; it fills in the number, customer and value.
- Send it to one Admin or to all Admins. Admins can also send items up to the MD.
- **Inbox / Sent / All** tabs (All is Super Admin only), with filters by type, open/done and search.
- Each item has a reply thread and **Mark done / Reopen**. Opening an item marks it "Seen".
- Alerts with sound arrive for new items (🔴 urgent ones use the urgent sound), replies and items marked done.

**Accounts** (Admin menu; Accounts role, Admins and Super Admin)
- **Overview:**
  - this month's invoiced and received;
  - amount to receive, with how much is overdue and receivables by days overdue (1–30, 31–60, 61–90, 90+);
  - amount to pay vendors;
  - Tally pending count;
  - customers with the most outstanding and vendor bills to pay;
  - the last 6 months.
- **Invoices:** invoice no., date, due date, customer and GSTIN, order no., customer PO, taxable value, GST % (total worked out).
  - Shows paid, balance and status (Paid / Part paid / Unpaid / Overdue with days).
  - **+ Receipt** records a payment against an invoice.
- **Receipts:** money received, against an invoice or "on account"; mode (NEFT, UPI, cheque…) and UTR / cheque no.
- **Vendor bills** and **Vendor payments:** the same, for purchases.
- **Tally works:** every entry not yet entered in Tally, shown as its Tally voucher type (Sales, Receipt, Purchase, Payment, Journal…).
  - Type the Tally voucher no. and press **Entered**, or tick several and mark them together.
  - **Excel to enter in Tally** downloads the list.
- **Vouchers:** journal, contra, credit / debit note, expense, salary.
- **Staff claims:** each employee's fuel / travel claim for the month, from the Fuel expense page.
- **Attachments and exports:**
  - Attach the bill / invoice copy (PDF or photo) to any entry.
  - Excel export on every tab, plus an Outstanding (receivables and payables) Excel.
- **Alerts:** the Accounts team and the MD get alerts when an invoice becomes overdue and when a vendor bill is due today.
- **Safety checks:**
  - duplicate invoice / bill numbers are blocked;
  - a receipt cannot be more than the invoice balance;
  - an invoice with receipts against it cannot be deleted;
  - Accounts users can delete only their own entries and not ones already entered in Tally (Admins can).

# Update — 9 Oct (a): punch-out photo + location; all employees' punch locations for admin

**Upload:** `api/` and `crm/`, then press **Ctrl+Shift+R** once.
- **Database:** one new column (`Attendance.checkOutPhoto`) is added automatically.

- **Punch out needs a photo and location now:**
  - After punching in, the camera box asks for the punch-out photo.
  - The **Punch out** button stays disabled until the photo is taken.
  - The GPS location is taken at the moment you punch out.
- **Today card:** after punching out, it shows both photos (In / Out) with links to the punch-in and punch-out locations on Google Maps.
- **My attendance history:** new **In / Out** photo buttons and a **Location** column (📍 In · 📍 Out map links).
- **Admin → All employees tab:**
  - New columns for each employee's punch-in location, punch-out location (Google Maps links) and both photos.
  - The Excel export also lists both locations and whether each photo was taken.
- **Location accuracy:** punch in/out now asks the phone for a fresh GPS fix rather than reusing one up to 30 seconds old.

# Update — 8 Oct (a): closing odometer at punch-out → fuel expense; PO "Expected delivery" instead of brand

**Upload:** `api/` and `crm/`, then press **Ctrl+Shift+R** once. No database changes.

- **Attendance:**
  - After **Punch in**, the opening odometer box opens; after **Punch out**, the closing odometer box opens (reading, personal km, misc).
  - It shows the official km, fuel cost and total claim live. **Save & finish** writes it to **Fuel expense**.
  - The Today card shows the odometer status. If someone pressed *Later*, it has an **Enter closing reading** button.
- **Vendor purchase orders:**
  - The brand field is removed from the form and the PDF.
  - **Expected delivery** (date) is now in the PO info box and appears on the PDF as "Expected Delivery".
  - The line column is now "Exp. Delivery".

# Update — 7 Oct (e): purchase orders to vendors (quotation format), company letterhead, vendor master address

**Upload:** `api/` and `crm/`, then press **Ctrl+Shift+R** once.
- **New files:** `crm/vendor-po-app.js` and `api/controllers/PurchaseOrderController.php`.
- **Database:** the new tables (`PurchaseOrder`, `PurchaseOrderItem`, `CompanyProfile`) are created automatically.

- **Vendors → Purchase orders** (new tab), and **📄 Raise PO** on each vendor:
  - **Layout:** the same as the quotations — TMS or APJ letterhead with its logo, "PURCHASE ORDER", a TO (vendor) box and a PO info box (PO no., date, vendor quote ref. and date, required by, kind attn).
  - **Body:** subject bar, then items with item code, description, brand, qty, unit, rate, discount, net and amount, then total qty, sub total, GST % and grand total.
  - **Footer:** terms (payment, delivery, freight, taxes, deliver-to, note) and the signatory.
  - **Vendor master:** choosing the vendor fills the address, GSTIN, phone, e-mail and contact person, and suggests their brands.
  - **Item codes:** suggested from that vendor's price list (with their price and discount) and the product list.
  - **PO numbers:** automatic per company, TMS/PO/2026/0001 and APJ/PO/2026/0001.
  - **Editing:** saved POs can be edited and deleted, and filtered by company, status (Draft / Sent / Received / Cancelled) or search.
- **PDF:**
  - **Save & download PDF** gives the PO in the quotation style.
  - The PDF carries the PO inside it. **⤒ Upload PO PDF to edit** opens a downloaded PO again for editing; if it was deleted, saving brings it back.
- **Company letterhead (TMS and APJ):**
  - Name, address, phone, e-mail and GST are shown locked on the PO.
  - Press **✎ Edit APJ details** (or TMS) to enter them. Once saved they stay the same on every PO until someone edits them again (Manager / Admin / Super Admin only).
- **Vendor master:** the vendor's address is shown in the vendor header and printed on the POs, and "Brands they supply" is the vendor's brand master. A vendor without an address shows a reminder to add one.

**Verification:**
- API 22/22: numbering, totals, edit, company change, PDF, upload back, delete, letterhead lock, engineer blocked.
- Browser 17/17. Vendors 21/21.

---

# Update — 7 Oct (d): meetings for today only, trial report no. automatic

**Upload:** `api/` and `crm/` (including `crm/trial-sheet/index.html`), then press **Ctrl+Shift+R** once.

1. **Meetings & follow-ups → Log a meeting:**
   - The meeting date is fixed to today and shows as "📅 Today · Wed, 7 Oct 2026". There is no calendar to pick another day; only the time can be changed.
   - The server also refuses a meeting dated any other day.
   - The next follow-up date still has its calendar.
2. **Trials → existing data analysis:**
   - The **Report no.** is generated automatically: it shows the number the trial will get (e.g. TR-2026-014) and is locked.
   - On sending, the trial gets that same number.
   - The savings report keeps its automatic number (TR-…-SR), also locked.

**Verification:** meetings 5/5 + attachments 17/17, trials 38/38.

---

# Update — 7 Oct (c): price request priority, sound for every notification, CPR status colours

**Upload:** `api/` and `crm/`, then press **Ctrl+Shift+R** once. The new column (`PriceRequest.priority`) is created automatically.

1. **Price requests — priority instead of discount / lead time / delivery:**
   - Engineers no longer enter discount %, lead time or expected delivery. Each item has a **Priority** dropdown: Urgent / High / Normal / Low (default Normal; Urgent shows in red, High in orange).
   - The **admin** gives price, discount and lead time when answering, as before.
   - The request list shows each item's priority, plus an Urgent / High badge on the request.
   - The admin's alert says "🔴 URGENT" or "High priority".
   - The Excel template has a Priority column instead of the three old ones.
   - Revised-price requests only need the price and the reason.
   - Old requests still show the values they were sent with.
2. **Sound for every notification:**
   - Every alert now chimes, including reminders shown by the page itself (punch-in reminder, appointment reminders).
   - **Urgent alerts** play a louder 5-note chime and vibrate on phones: punch-in, location off, late punch-in requests, and anything urgent / overdue / out of stock.
   - **Chat:** new incoming messages chime on the Chat page too.
   - **Browser rule:** browsers allow sound only after the first click or tap on a page. An alert that arrives before that now plays at your first touch instead of being lost.
   - The 🔕 sound off switch still works.
3. **CPR status colours:** the "Status of the opportunity" dropdown (last field of the form, and in the Saturday review cards) takes the colour of the status and changes when you pick another:
   - Trial underway: blue
   - Trial planned: purple
   - Order awaited: orange
   - Order received: green
   - Trial failed: red
   - Parked: grey

**Verification:**
- Price requests: API 41/41, browser 33/33.
- Sounds + CPR colours: 10/10.
- CPR 27/27, global 31/31, chat 10/10.

---

# Update — 7 Oct (b): orders — PO document viewer, low stock, customer regular items & restock reminders

**Upload:** `api/` and `crm/`, then press **Ctrl+Shift+R** once. New file: `api/controllers/RegularItemController.php`. The new table (`CustomerRegularItem`) is created automatically.

- **Uploaded PO (PDF / image):**
  - Shows inside the order, with **View** (new tab) and **⬇ Download**.
  - The old link opened without the login and was refused by the server.
- **🔁 Stock reminders & regular items** (button on the Orders page; the alert link opens it):
  - **Restock reminders:** each company's regular items whose free stock (stock minus what open orders still need) is below what that company usually takes, due in the next 30 days. Shows what to order per item across all companies, and the list by company with last ordered and next expected date.
  - **Low stock:** items out of stock, at or below their minimum, or short for open orders.
  - **Customer regular items:** pick a company to see its regular items.
    - **Found from orders:** any item ordered in 2 or more orders in the last 12 months, with the average qty and how often they order.
    - **Added by hand:** usual qty, every how many days, how much stock to keep for them, notes. Edit or remove any item.
- **Order form:** after choosing the customer, their regular items appear as buttons; one click adds the line with the usual qty.
- **Daily alert (9:30, Manager / Admin):** "Restock for regular customers" when something is short.
- **Trial savings sheet:** the uploaded "Existing Situation Data Analysis" file is the same as the sheet already installed, so it is unchanged. Its charts show on the **Sheet** tab of step 4 and in its PDF.
- **Verification:** API 16/16, browser 11/11, orders 15/15.

---

# Update — 7 Oct: product suggestions, CPR focus brand, visit planner, trials DC approval, chat, attendance window, vendors, inward, order stock / PDF, detailed reports

**Upload:** `api/` and `crm/`, then press **Ctrl+Shift+R** once.

- **New pages:** `crm/vendors/` (Vendors), `crm/chat/` (Chat). `crm/attendance/` is now a hand-coded page.
- **New scripts:** `crm/product-suggest.js`, `crm/chat-app.js`, `crm/vendors-app.js`, `crm/attendance-app.js`.
- **New controllers:** `api/controllers/ChatController.php`, `api/controllers/VendorController.php`.
- **Database:** new tables and columns are created automatically the first time each page is used.
- **Uploads:** new photos and files are saved in `api/uploads/attendance`, `api/uploads/vendors` and `api/uploads/trials`. The server must be able to write there.

**Refresh problem (only the newest page showing after a refresh):**
- The app's own scripts are now always fetched fresh (network first) instead of from the old cache.
- Every page links its scripts with a version stamp (`?v=20261007b`), so a refresh always gets the current files.

## Products and suggestions
- **Product fields:** each product has **brand, grade, specification and type**.
- **Product Excel import:**
  - Reads every sheet and finds the header row by itself.
  - Understands Product code / Order code / EDP / Article no. as the item code.
- **Suggestions while typing:** in the **quotation** (TMS and APJ) and **order** pages, typing in Product code or Specification (e.g. `SNMX`, `snmx1206`, `YG602`) lists matching products with brand, grade, price and stock. Picking one fills the code, the specification and the price.
- **Fixed prices:** prices from the product list or an approved price request are fixed for engineers. Manager / Admin / Super Admin can unlock them with 🔒.
- **Vendor prices:** Manager and above also see vendor prices and stock in the suggestions.

## CPR, appointments, price requests
- **CPR:**
  - New **Focus brand** dropdown, built from the stock, product and CPR brands.
  - **Focus product** is now Hi feed / Ceramic / CBN / Tap / EndMill / Other. "Other" lets you type your own.
  - Duplicates are removed from the lists.
- **Appointments → Planner view:** dates run across the top and companies down the side, with each visit in its cell. Click an empty cell to book that company on that day. Use "+ Add company row" to add a company, and the footer shows visits per day.
- **Price requests:**
  - When answering, admin enters the price, lead time, discount and note.
  - Admin can also **correct the product code**; the request keeps the old code and the note says "Product code corrected: OLD → NEW".

## Trials
- **Visibility:** everyone can see all trials. The list has a **My trials / All engineers' trials** switch, and each trial shows the **previous trials** for the same customer.
- **Auto fields:** each trial gets a quotation no. automatically (e.g. TMS/TRQ/2026/0012) and shows the customer and company.
- **Steps:** Existing data → Approval → **DC approval** → Trial comparison.
  - At DC approval, an Admin or Super Admin enters the trial date and DC no. The comparison opens only after that.
- **PDFs to admin:**
  - The **existing data analysis PDF** is sent to admin when the trial is raised.
  - The **comparison PDF** is sent when the trial is completed.
  - Admins get an alert and open the PDFs on the trial, and both can be downloaded.

## Chat
- **New page:** Chat, under Operations.
- **Admin side:** Manager / Admin / Super Admin pick any user in the **Send to** dropdown, and the message goes to that user's chat.
- **User side:** users see the message (with an alert) and reply. New messages appear every few seconds.

## Attendance
- **Punch in:** needs a **photo** (camera, or the phone camera on mobile) and your **location**.
- **Time window:**
  - **On time** until 9:30.
  - **Grace** 9:30–9:45; the punch-in is marked late with the minutes.
  - **After 9:45** Punch in is disabled. The employee writes the reason and sends a request. Once a Manager or Admin approves it on the Attendance page, Punch in opens again for that day.
- **Reminder:** 9:25–9:40 (Mon–Sat), a reminder on every page until you punch in. It stops once you have punched in.
- **History:** monthly history with the photos. Admins also have the All employees tab and the late-request list.

## Vendors (new page, admin section, `/vendors/`)
- **Vendors:** add, edit and delete vendors, each with several brands.
- **Per vendor product list:** price, discount, net price, stock, MOQ and lead time.
  - Add products by hand, or upload the vendor's own Excel price list or stock list: any layout, every sheet, header found automatically.
  - New item codes are also added to **Products**.
- **Catalogues & files:** PDF, Excel and images per vendor, which you can open, download or delete.
- **Compare prices:** one item code across all vendors, with the cheapest marked.
- **Stock inward:**
  - Record goods received from a supplier: invoice no., date, lines, and the place (hand / local city / state).
  - Saving **adds the quantities to stock**. Deleting an inward takes them back out.
  - Excel register available; the Stock page has an "Inward from supplier" button.

## Orders
- **Stock per line:** each line shows the stock **in hand / total / on open orders** for its code, in the order form and in the order detail.
- **Partial supply by quantity:**
  - Enter the quantity supplied on each line; the pending quantity is shown.
  - The order becomes partially complete, and only what was supplied comes out of stock (hand first).
- **⬇ PDF:** every order has a PDF button (list, detail and dialog) with the letterhead, lines, supplied / pending and stock.

## Reports — detailed Excel
- **Default format:** Excel is now the default, and every Excel report is a full workbook:
  - the register (styled, with totals);
  - a **Summary** sheet (counts by status, person and type, plus number totals);
  - extra sheets where useful: **order lines**, **week-wise orders**, **week-wise stock out**, **quotation items**, **attendance per employee** and **late punch requests**.
- **New reports:** **Stock** (with movements and brand-wise value), **Stock inward** and **Vendor price lists**.

## Verification
- **API tests:** attendance 32/32, vendors & inward 35/35, orders & reports 30/30, products 7/7, CPR / planner / price requests 14/14, trials 11/11, chat 10/10.
- **Browser tests:** attendance 19/19, vendors 21/21, orders & reports 15/15, suggestions 13/13, trials 35/35.
- **Earlier suites, all passing:**
  - global 31/31, batch 44/44, stock 27/27, stock upload 16/16, brand-wise 10/10, CPR 27/27.
  - Some old tests needed updating for intended changes: the new attendance page, 19 report cards, and Excel as the default format.

---

# Fix — 5 Oct (e): "Excel cannot open the file … format or extension is not valid"

**Upload:** `api/` and `crm/`, then press **Ctrl+Shift+R** once.

- **Cause:** the server printed a PHP warning or notice at the start of the download, or sent an error message that was saved as `.xlsx`. Excel can't open a file with text in front of it.
- **Server fix (`api/index.php`):**
  - Warnings are no longer printed into any response; they still go to the error log.
  - All output is buffered, so anything printed before an Excel / PDF / zip file is cut off.
  - This covers every download: stock template, brand-wise Excel, payslips, reports, company data.
- **Page fix:** every download checks the file really starts like an Excel / zip / PDF file before saving it.
  - If something is in front of it, that is removed.
  - If the server sent an error instead, the page shows the message ("The server sent an error instead of the file: …") rather than saving a broken file.
- **Verification:**
  - A test with junk text injected before the template download gives a valid xlsx.
  - An error response shows the message.
  - Stock, payroll and price-request suites pass, and the template opens in LibreOffice.

---

# Update — 5 Oct (d): Stock — brand-wise list

**Upload:** `api/` and `crm/`, then press **Ctrl+Shift+R** once.

- **Brand-wise view:** the Stock page has two views, **All items** and **Brand-wise**. The page remembers your choice.
- **One row per brand:** number of items, Hand stock, Local stock (total plus each city), Other states (total plus each state), Total, On order, Value, and Low / Out counts. Biggest brands come first and "No brand" is last.
- **Click a brand:** its items open underneath with their quantities by place, minimum and status, plus **±** adjust and **🕘** history.
- **Open in list:** shows that brand in the full item table.
- **Search:** filter brands by name.
- **⬇ Brand-wise Excel:** a summary sheet with one row per brand, plus one sheet per brand listing its items with a column for every place.
- **Verification:** browser 10/10. Brand totals match the item totals, and hand + local + state = total. Earlier stock suites pass.

---

# Update — 5 Oct (c): Saturday stock check, Vc/RPM from tool diameter, company data file, Approvals removed

**Upload:** `api/` and `crm/`, then press **Ctrl+Shift+R** once.

1. **Saturday stock check:**
   - Every Saturday at **9:30** managers and admins get the alert "Saturday stock check — check all the stock".
   - At **4 pm** they get a second alert if it hasn't been marked done.
   - On Saturdays the Stock page shows a banner with **✓ Mark stock check done** (with an optional note), then who did it and when.
2. **Trial savings — Vc / RPM from the diameter:** enter Cutting speed (Vc) or RPM and the other is calculated, RPM = Vc × 1000 ÷ (π × D).
   - **Which diameter:** milling, drilling and other tools use each tool's **Tool diameter**; turning uses the **Component diameter**. If one is blank the other is used.
   - **Updates:** changing a diameter recalculates straight away.
   - **Excel download:** keeps the same formulas.
3. **Company data in one file** (Reports → Company data, Super Admin):
   - **Export company data (.zip):** every table (all pages) plus uploaded photos, voice notes, PO documents and attachments.
   - **Import:** with that zip, every page gets the data. Missing tables and columns are created first, records are added or updated, and files are restored. Nothing that isn't in the file is deleted.
   - **Older backups:** `.json` backups still import.
   - **Big files:** a very large zip must fit the server's upload limit (`upload_max_filesize` / `post_max_size`).
4. **Approvals** removed from the sidebar (below Payroll), on every page.

**Verification:**
- Browser 12/12: speed calculation, Saturday banner, Approvals gone, company data download.
- Export / import test: a dropped table is recreated, a dropped column is added, a deleted upload is restored, and the old .json import still works.
- Earlier suites pass.

---

# Update — 5 Oct (b): stock — multi-page Excel, local stock by city, add stock by hand

**Upload:** `api/` and `crm/`, then press **Ctrl+Shift+R** once.

- **Multi-page Excel upload:**
  - Every sheet (page) in the workbook is read, and the **sheet name says where its stock is**: `Hand stock`, `Local - Mumbai`, `Local - Hyderabad`, `Local - Bangalore` (any city works, e.g. `Local - Pune`), or a state name (`Karnataka`, `Kerala`…). Spelling variants like "hydrabad", "Bengaluru" and "Bangalore local" are understood.
  - An optional **Location** column on a row puts that row somewhere else than its sheet name.
  - Columns are found by their header names (ItemCode / Item Code / Code, InStock / Qty / Quantity, Brand, Min Stock…), even when the header is not on the first row.
  - Sheets without an ItemCode column (notes, instructions) are skipped. After upload you see a sheet-by-sheet result.
  - The upload box defaults to **Use sheet names**. Or pick one place to put every sheet there.
- **Template:** now has one sheet per place (Hand stock, Local - Mumbai, Local - Hyderabad, Local - Bangalore, Karnataka) plus "How to fill" and a "Places" list. Copy or rename sheets for other cities or states.
- **Local stock by city:**
  - The table has a **Local stock** group with a column per city that holds stock (and an **Other states** group).
  - The place filter lists **Local – Mumbai / Hyderabad / Bangalore / Chennai / Coimbatore / Pune / Ahmedabad / Kolkata** and any other city in use, with quantities.
- **+ Add stock** (replaces "+ Add item"):
  - Type or pick an item code, choose the place (city or state) and the quantity, then **Add** to what is there or **Set** it.
  - A new code asks for the item name, brand, group, minimum stock and price, and creates the item.
- **Verification:**
  - API: multi-sheet 16/16, stock 27/27.
  - Browser: new 8/8, existing stock 16/16.

---

# Update — 5 Oct: price request negotiation, trials logo, stock by place, multi-day visits, reminders, permission, task timer, payslips

**Upload:** `api/` and `crm/`, then press **Ctrl+Shift+R** once. New files: `crm/leaves-app.js`, `crm/stock-app.js`, `crm/brand/` (TMS and APJ logos), `crm/payroll/payroll-fix.css`; the Leave and Stock pages (`crm/leaves/index.html`, `crm/stock/index.html`) are now hand-coded pages. New tables and columns are created automatically the first time each page is used.

**Before you upload, check that the Payroll tables exist on the live database** (`Payroll`, `SalaryAdvance`, …). They come from the payroll migrations in `api/database/`; nothing in this update changes them.

## 1. Price requests
- **Required on every item:** target price, discount %, **lead time** (e.g. "2 weeks"; a plain number becomes "N days") and **expected delivery** date. The Excel template has the new columns.
- **Admin answer:** the admin can give an approved lead time with the approved price and discount.
- **Revised price:** after an answer, the engineer can press **↺ Ask revised price** with a new price, discount, lead time and a note (required). The item goes back to the admin as "Revised price request" and shows **Revised ×N** plus a **Negotiation history**.
- **Quotations:** both the TMS and APJ forms have a **Price request no.** field. **Load approved prices** fills the customer and the approved items (price, discount, lead time). The number is saved with the quotation.

## 2. Trials: cost savings report
- **Company and logo:** each trial has a company (**TMS / APJ**), chosen when you raise it and changeable later. Both sheets show that company's logo and name, on screen and in the PDF and Excel downloads. The sheet now uses the official TMS logo instead of the old one.
- **Diameter:** new **Tool diameter (mm)** row for every tool. The component and tool diameters are pre-filled from the existing data sheet.

## 3. Stock (`/stock/`, new page)
- **Where the stock is:** every item has a **brand** and stock by place: **Hand stock**, **Local stock**, and **one column per state** that holds stock. The table also shows **Total**, **On order** (open orders not yet supplied) and **Free** stock.
- **Upload:**
  - Pick the **brand** and the **place** (Hand / Local / Other state, then which state).
  - The uploaded quantity **replaces** the quantity at that place only.
  - The new template has Brand and Minimum Stock columns, a "How to fill" sheet and a list of states. Old template files still upload.
- **Orders reduce stock:** when an order line is marked **supplied** (or the order is Delivered), its quantity comes out of stock: Hand stock first, then Local, then state stock. Undoing the supply or deleting the order puts it back where it came from.
- **Reminders:**
  - Low / out-of-stock items show in a banner on the page.
  - Managers and admins get a **Stock** alert when an item falls to its minimum or runs out, plus a 9:30 morning summary.
- **Changes and history:** **±** to adjust a place by hand, **🕘** for the full history (uploads, adjustments and orders, with who and when), and **✎** to edit an item.

## 4. Appointments: several visit days
- **Choosing days:** tick **Visit on multiple days** and tap days on the small calendar (up to 31).
- **Each day** becomes its own appointment, marked **day N/M**.
- **Reminders:** the engineer gets one assignment alert, then a reminder at 6 pm the evening before **each** day.
- **Delete:** delete one day or all of them.

## 5. Price requests: Remind admin
- **⏰ Remind admin** on a waiting request sends the admins an alert. It can be pressed again after 2 hours.

## 6. Leave (`/leaves/`, new page)
- **Types:** Casual, Sick, **Personal**, Half day and **Permission (hourly)**.
- **Permission:** you enter a time **from** and **to**; the hours are worked out for you, up to 8 hours.
- **Rules:** a reason is required, and overlapping requests are blocked. Pending requests can be **withdrawn**.
- **Admins:** see **All requests** and approve or reject (rejecting needs a reason). An Excel export includes the time and hours.
- **Summary tiles:** days per type this year and permission hours this month.

## 7. Tasks
- **General timer:** time on work that isn't a queued task, with an optional note.
  - Starting it pauses the running task; starting or resuming a task stops it, so time is never counted twice.
  - **Team live** shows each person's general timer and today's general time.
- **Admins:** **Own tasks** and **Assigned by me** tabs.

## 8. Payroll
- **Look:** the pages match the rest of the CRM. The old dark header is gone (the sidebar has navigation and Sign out), and tabs, cards and buttons use the CRM style, on phones and in dark mode.
- **Payslips (PDF, TMS or APJ letterhead):**
  - **📄** on a row downloads that payslip.
  - **⬇ All payslips** downloads every employee's payslip for the month shown, one page each.
  - **Payslip: with leave details:** earnings, deductions, net pay in words, attendance, and casual / sick / personal / half day / permission for the month and the year so far.
  - **Payslip: general:** the plain salary slip.
- **Payroll form:** shows the employee's approved leave for that month, with **Fill present days**.

## Verification
- **API:**
  - price requests 41/41;
  - leave 23/23;
  - stock 27/27: upload per place, brand, filters, orders reduce and restore, alerts.
- **Browser:**
  - price requests 29/29;
  - leave 18/18;
  - trial logo + diameter 19/19;
  - multi-day appointments 11/11;
  - general timer + tabs 18/18;
  - stock 16/16;
  - payroll + payslips 15/15.
- **All earlier suites pass:** tasks, global, trials, motion, dashboard, CPR, quotations, log meeting, docked sidebar.

---

# Fix — 4 Oct (c): dashboard "Unknown Customer"; price requests off the Tasks page

**Upload:** `api/controllers/DashboardAnalyticsController.php` and `crm/` (`tasks-app.js`, the dashboard page files, `sw.js`), then press Ctrl+Shift+R once.

## Dashboard: Overdue follow-ups showed "Unknown Customer / Unknown Person"
- **The data was always in the database.** The API sent the company and contact name as plain fields, but the dashboard reads them from a nested `customer` object, so it fell back to "Unknown". The API now sends both shapes, and the dashboard shows the real company and contact.
- **"Last meeting"** was hard-coded to "-". It now shows the meeting date.
- **The overdue count** on the dashboard was capped at 10 (it counted the 10-row list). It now shows the real total, for both the admin and the sales-user dashboards.
- **New file name:** the dashboard page file is renamed (`page-6d2f81c4a9e0b357.js`) so browsers load the fixed version.

## Tasks page: price requests removed
- The Price requests tab, its counter, the "+ Price request" button and all the old price-request code are gone from Tasks. Price requests live only on the **Price requests** page (sidebar → Sales).
- Old `/tasks/#prices` links still redirect to the Price requests page.

**Verified:** 14 checks: API rows carry the customer; the overdue count is not capped; admin and sales dashboards show real names and last-meeting dates with no "Unknown"; Tasks has no price tab or button; old links redirect. The other suites pass.

---

# Fix — 4 Oct (b): pages pushed to the right after visiting Meetings

**Upload:** `crm/crm-global.js` and `crm/meetings/index.html` (or the whole `crm/` folder), then press Ctrl+Shift+R once.

**Problem:** after opening Meetings & follow-ups (or Quotations / Payroll) and then going to another page, that page was pushed right by the width of an extra sidebar.

**Cause:** the add-on menu built for the pages without a sidebar was also being added to the React pages (Customers, Dashboard, Products …) when it checked for a sidebar before React had drawn its own. On desktop that menu docks by adding 256px of space on the left, and that space stayed after React replaced the page.

**Fix:**
- The add-on menu is never added to React pages, which always draw their own sidebar.
- As a safety net, any leftover menu or extra space is removed as soon as a page's own sidebar is present.
- Meetings, Quotations and Payroll still get their docked menu.
- The Meetings filter boxes no longer change width while loading.

**Verified:** the bug reproduced in the browser (content started at 512px instead of 256px after Meetings → Customers / Dashboard / Products). After the fix: 256px on all three, and the docked menu still present on Meetings, Quotations and Payroll. All other suites pass.

---

# Update — 4 Oct: Price requests page (multi-item, Excel), smooth transitions

**Upload:** `api/` and `crm/` (new: `crm/price-requests/`, `crm/price-requests-app.js`, `crm/motion.css`), then press **Ctrl+Shift+R** once. The new columns and table are created automatically.

## 1. Price requests: its own page (Sales → Price requests, `/price-requests/`)
- **New request:**
  1. Pick the **company** (required).
  2. Add one or **many items**. Each item has:
     - **Product** (type a name or item code; product-list suggestions fill the code, list price, unit and category);
     - **Category \***, **Brand \***, **Regular / One time \*** and **Quantity \***;
     - Unit, **Target price** (₹ per unit), **Discount %** and a **Note**.
  3. Optionally add a note for the whole request, then **Raise request**. It gets a number like **PR-2610-0007**.
  
  Missing fields are highlighted and listed.
- **Excel:**
  - **Excel template** downloads a sheet with those columns, two sample rows and a Lists sheet of your categories.
  - **Upload items from Excel** reads the filled sheet (.xlsx or .csv). Item codes are matched to your products, "Single/Once" also counts as One time, and rows with problems are listed ("Row 3: brand is required") and highlighted so you can fix them on screen.
  - Then select the company and raise the request.
- **Requests:**
  - **Waiting / Answered / All**, search (company, product, brand, PR number) and, for admins, a filter by engineer.
  - Each request opens to show its items: list price, asked price and discount.
- **Admin / Super Admin answer each item:**
  - **Approve** with the approved price and discount (pre-filled with the asked price, or the list price), or **Reject** with a reason.
  - "Approve all at asked / list price", then **Save answers** saves them together.
  - The engineer gets **one** alert per request, e.g. "PR-2610-0007: 3 approved, 1 rejected". Admins also get one alert per new request, not one per item.
- **Withdraw:** the engineer can withdraw a request while nothing in it has been answered. Admins can delete any request.
- **Tasks page:** the **Price requests ↗** tab now opens this page (old `/tasks/#prices` links redirect here).
- **Reports page:** the Price requests report now includes request no., category, brand, Regular/One time, unit, asked and approved discount, and the engineer's note.

## 2. Smoother transitions everywhere (`crm/motion.css`, linked on every page)
- **Between pages:** a quick cross-fade instead of a white flash, with the sidebar and top bar held still while the content changes (Chrome, Edge and new Safari; other browsers simply load the page).
- **Content:** page content fades in.
- **Pop-ups:** forms and pop-ups fade, slide or pop in, and the Meetings and CPR drawers **slide out** when closed.
- **Controls:** buttons, links and fields have smooth hover and focus changes and a slight press effect.
- **Alerts:** toast alerts fade out instead of vanishing.
- **No more jump on Meetings, Quotations and Payroll:** the content no longer jumps right when the sidebar docks, and the sidebar no longer slides in on every visit. Layout shift on Meetings went from 0.23 ("poor") to 0.03 ("good").
- **Sticky bars:** the break button and alerts move up above sticky bottom bars (Raise request, Save review), so they don't cover them.
- **Reduced motion:** if a device is set to reduce motion, all animation is switched off.

## Verification
- **Price requests API:** 24 checks: validation, multi-item save in order, visibility, one alert per request, answers, permissions, template and Excel parsing with per-row problems, report columns, withdraw.
- **Price requests browser:** 21 checks: form validation, product suggestions, brand required, Excel upload with a problem row, admin answers (reject needs a reason), engineer sees the answer, mobile, Tasks redirect.
- **Motion:** 19 checks: stylesheet on React and hand-coded pages, sidebar held still, fade-in, drawer slide in and out, reopen during close, layout shift, CPR drawer, reduced motion.
- **All earlier suites pass.**

---

# Update — 3 Oct (h): photos, files & voice notes on meetings

**Upload:** `api/` (new: `controllers/MeetingAttachmentController.php`, `uploads/.htaccess`, `uploads/meeting-files/`) and `crm/` (`meetings/index.html`, `crm-global.js`, `appointments-reminder-app.js`, `cpr-app.js`), then press **Ctrl+Shift+R** once. The new table is created automatically (`api/database/migration_meeting_attachments.sql` if you prefer to run it).

## Log meeting: Photo · File · Voice note
- **Log a meeting / Log a follow-up** has a new section, *Photos, files & voice notes*:
  - **📷 Photo:** on a phone it offers the camera or the gallery; several photos at once.
  - **📎 File:** PDF, Word, Excel, PowerPoint, CSV, text or images.
  - **🎙 Voice note:** records from the microphone with a timer, **Stop** and **Cancel**, up to 5 minutes per note. The phone asks for microphone permission the first time.
  
  You can review and remove items before saving, then **Save meeting** uploads them ("Uploading 2 of 3…").
- **Opening a saved meeting** shows its attachments: photo thumbnails (click for full size), files with download, and voice notes with a player. You can add more or remove them there too.
- **Meeting cards** show 📷 / 📎 / 🎙 counts.
- **Limits:** 15 MB per file, 30 attachments per meeting.
- **Who can do what:**
  - View: everyone who can see the meeting.
  - Add: the person who logged it, the person it's assigned to, and Manager / Admin / Super Admin.
  - Remove: whoever added the file, the meeting owner, and Manager / Admin / Super Admin.

## Security fixes (important)
- **Any file could be uploaded before.** The old meeting-upload endpoint accepted *any* file type, including `.php`, into the public `uploads/` folder under its own name, so an uploaded script could have been run on the server. It is replaced:
  - files are checked by extension **and** real content;
  - they're stored under random names in `uploads/meeting-files/`, which the web server never serves directly;
  - they're only sent to logged-in users through the API.
- **Scripts can't run in uploads:** `api/uploads/.htaccess` now blocks script files anywhere in the uploads folder.
- **Direct file links tightened:** links like `/uploads/...` only serve real files inside the uploads folder, never scripts or the private attachments folder.

## Alerts don't cover forms or buttons
- **Appointment reminders** now appear in the same bottom-right alert stack as the other alerts. Before, they sat at the top right, covering page buttons like "+ Add opportunity" and the top of form drawers.
- **While a form drawer is open** (Meetings, CPR), the alert stack moves above its Save/Cancel bar and shows only the newest alert. The others come back when the drawer closes.

## Verification
- **Browser:** 17 checks:
  - photo, file and a real recorded voice note (fake microphone);
  - pending remove, save with 3 attachments, card counts;
  - photo and voice loading in the saved meeting, file download;
  - live add and delete, mobile layout.
- **API:** 16 checks:
  - other users can view but not add or delete;
  - login required for files;
  - range requests for audio;
  - the private folder, `../.env` and `.php` files can't be reached through `/uploads/`;
  - disguised and oversized files rejected.
- **Alerts:** 12 checks for reminder placement.
- **All earlier suites pass.**

---

# Update — 3 Oct (g): CPR register + Saturday review + weekly/monthly reports; quotation fixes

**Upload:** `api/` and `crm/` (new: `crm/cpr/`, `crm/cpr-app.js`, `crm/vendor/pdfjs/`, `api/controllers/CprController.php`, `api/includes/StyledXlsxWriter.php`), then press **Ctrl+Shift+R** once. The new tables are created automatically on first use (`api/database/migration_cpr.sql` if you prefer to run it yourself).

## 1. CPR & weekly review (new page, Sales → "CPR & weekly review", `/cpr/`)
The **Master CPR** Excel as forms. Sales engineers see and update their own opportunities; Manager / Admin / Super Admin see everyone's.

- **Register:** every opportunity with the sheet's columns:
  - Region & City, SE, Channel/Direct, Distributor, Customer;
  - Material group / sub-group, captured date, Component, Opportunity, EDP;
  - Product group, Focus product group, C/P/R, Annual potential, Objective, Competition, Person responsible, Time line;
  - Expected sale, Order value till date, Status, and a Red/Yellow/Green colour.
  
  It has totals (in Rs lakhs), status counts, search, filters (engineer, status, colour, C/P/R, product group) and sorting. The **+ Add opportunity** form uses the same dropdown lists as the sheet's *List Master*.
- **Saturday review:** opens on this week's Saturday, with one card per opportunity:
  - the last review's remark;
  - this week's status, R/Y/G, expected sale, order value, time line and remark.
  
  Save once for all changed cards. A progress bar shows how many open opportunities have been reviewed. Admins see the cards grouped by engineer. Saving again on the same date updates that review; it doesn't duplicate it.
- **Weekly and monthly reports (separate downloads):** Excel files in the **Master CPR layout**:
  - the same columns A–W, plus Status R/Y/G;
  - "Total in Lakhs" subtotals in row 1, frozen headings and filters;
  - a **"Remarks as on dd.mm.yyyy"** column for each review: the weekly file has this week's and the previous review's remarks, the monthly file has every Saturday in the month.
  
  Extra sheets: **Summary** (key figures, and totals by status, engineer, product group and C/P/R), **This week review** (each entry, with status before → after), **New opportunities**, and **List Master**. Admins can download for one engineer or for everyone.
- **Import your CPR Excel** (Manager and above, on the reports tab):
  - Columns are matched by heading, and "Remarks as on …" columns become dated reviews.
  - Re-importing the same sheet updates the existing entries; it doesn't duplicate them.
  - Tested with *Master - CPR 010221 - Uthay.xlsx*: 1,333 opportunities and 72 remarks, with totals identical to the sheet (potential 2,358.46 L, expected 662.55 L, orders 35.22 L).
  - The SE "Uthay" is linked automatically to a CRM user named Uthay, if one exists. Until then, the name from the sheet is shown.

## 2. Quotations
- **Fixed: items shuffled when you open an old quotation.** All items of a quotation were saved with the same timestamp, and the list was sorted by that timestamp only, so the order came back random (reproduced: 15 items came back out of order). Items now keep a saved position, so they always come back in the order you entered them, both on reopening and after editing.
  - Quotations saved *before* this update are re-sorted by their internal IDs, which almost always follow the original order.
- **Fixed: item notes were lost on save.** They are now stored and reloaded.
- **APJ: "Upload PDF"** (top bar, next to *Saved*):
  - Opens a quotation PDF in the editor.
  - PDFs downloaded from the APJ page now carry the full quotation inside them, so they reload **exactly**: customer, all items in order, notes and terms.
  - Older PDFs without that data are read from their printed text and table, including multi-page PDFs and wrapped specifications. Check the details, then Save.
  - If the quotation still exists in the CRM, Save updates it; otherwise Save creates a new one.
  - The PDF reader (pdf.js) is bundled in `crm/vendor/pdfjs/`.

## 3. Excel imports use less memory
Excel files that keep formatted-but-empty rows down to row 1,048,576 (your CPR file does) were padded with a million empty rows when read. Empty rows are now skipped. This applies to every Excel import (products, customers, stock, CPR).

## Verification
- **CPR API:** 27 checks: visibility, permissions, SE forced to self, list normalisation, validation, review save/update, older reviews not overwriting newer ones, reports, template, delete.
- **CPR browser:** 27 checks: register, filters, form, add for another SE, sales-engineer view, Saturday review save/update, both report downloads with the right file contents, admin grouping, mobile layout, link from React pages.
- **Quotation:** order and notes kept on save and edit (fails on the old code); APJ PDF round-trip exact; old-PDF text read for 8 items, 30 items (3 pages) and wrapped specs.
- **Files open in LibreOffice Calc.** All earlier browser suites pass (43 + 31 + 45 + 29 + 10 + 15), and the backup round-trip passes with the new tables.

---

# Update — 3 Oct (f): "+ Log meeting" on Meetings & follow-ups

**Upload:** `crm/meetings/index.html` and `crm/appointments-reminder-app.js` (or the whole `crm/` folder), then press Ctrl+Shift+R once. No API changes.

- **New "+ Log meeting" button** at the top right of Meetings & follow-ups. It opens a form with:
  - **Customer** (required): type part of the company, contact or phone and pick from the list. If the customer doesn't exist, a link takes you to Customers to add them first.
  - **Meeting date** (required) and time, **type** (Visit, Call, Online, …) and **status**.
  - **Assign to** (Admin, Super Admin and Manager only).
  - **Discussion summary**, customer requirements and notes.
  - **Next follow-up** date, time and priority. The usual follow-up reminder alerts are scheduled automatically.
- **From the Follow-ups tab** the button opens "Log a follow-up", with tomorrow 10:00 filled in. There, the follow-up date is required.
- **Direct link:** `/meetings/#new` opens the form straight away, for example from a dashboard shortcut.
- **Fixed:** on the hand-coded pages (Meetings, Quotations, Payroll and others) the appointment reminder popup showed as plain unstyled text at the bottom of the page. It now has its own styles and appears just below the page header, so it no longer covers header buttons.

---

# Fix — 3 Oct (e): Live tracking page blank

**Problem:** the Live tracking page opened blank. Its script file was in a folder named `admin/live-tracking/`, and ad blockers (uBlock, AdBlock, Brave shields) block any script whose address contains the word "tracking". With the script blocked, the page showed nothing.

**Fix:**
- The page's script now loads from `_next/static/chunks/app/(dashboard)/admin/live-map/`. The page address `/admin/live-tracking/` stays the same.
- The new Location history page and the Daily tracking report now call API addresses without "tracking": `/api/route-log/...` and `/api/reports/daily-movement`. The old addresses still work.

**Upload:** `crm/` (including the new `_next/static/chunks/app/(dashboard)/admin/live-map/` folder) and `api/index.php`, then press Ctrl+Shift+R once.

**Verified:** in a browser that blocks every script and API address containing "tracking", Live tracking shows the map and the checked-in employees, Location history loads, and the Daily tracking report downloads.

---

# Update — 3 Oct (d): calendar, alerts page, reports & backup, product import, location history, breaks, meetings

**Upload:** `api/` and `crm/` (now including the new `crm/vendor/leaflet/` folder), then press **Ctrl+Shift+R** once. Nothing to run in the database; new tables are created automatically.

## 1. Appointments: real monthly calendar
The month view now displays as a proper 7-column calendar. Before, the grid styles were missing from the compiled stylesheet, so it showed as one long list.
- **Layout:** a full 6-week view with the neighbouring months' days greyed out; weekends shaded, and today highlighted.
- **Visits:** each visit is a chip with time, customer and engineer, coloured per engineer, with a colour legend. A day count shows on busy days, and "+N more" opens that day.
- **Summary:** a "N visits this month · N completed" line.
- **Robustness:** the Appointments API now creates its own tables if they're missing, like the other modules.

## 2. Alerts & reminders page (hand-coded) with tasks, trials and leave
`/alerts/` is now one page for everything:
- **Tabs:** All · Follow-ups · Appointments · Tasks · Trials · Leave · Price requests · Breaks & location (Super Admin).
- **Behaviour:** grouped by day, with "new" dots, Mark as read / Mark all as read, a 7–60 day period, and an "Open →" link on every item.
- **Leave alerts (new):** Super Admin / Admin get a sound alert for every new leave request; the employee gets one when their leave is approved or rejected.
- **Links:** the sidebar "Alerts & reminders" link and the top-bar bell (previously a dead button) now open this page.

## 3. Reports: every page downloadable, plus full backup
`/admin/reports/` is now a hand-coded page with **16 reports**, each downloadable as CSV, Excel or PDF for any date range (presets: Today, This month, Last month, This year, All time):
- **CRM & sales:** Customers, Follow-ups, Quotations, Products, **Orders**, **Trials**, **Price requests**.
- **Operations:** Attendance, **Daily tracking** (punch times, location points, km, breaks), **Breaks**, Fuel expense, Leave, **Appointments**, **Tasks**.
- **Team & audit:** Team, Activity log.

**Fixed:** the existing **Leave report always failed** with an SQL error, because `Leave` is a reserved word in MySQL and MariaDB.

**Full data backup (Super Admin):**
- **Export full backup:** downloads every table as one JSON file. It's streamed, so large databases are fine.
- **Import backup:** merges a backup file back in. Records are added, or updated if the same ID exists. **Nothing is ever deleted.** It runs as one transaction, so if anything fails, nothing changes.
- **Not included:** uploaded files (`api/uploads/`); back those up from the hosting file manager.

## 4. Products: Excel template + import
On the Products page (Admin / Super Admin), two buttons appear next to **Add product**:
- **⤓ Excel template:** downloads a ready-to-fill template.
- **⤒ Import from Excel:** upload the filled `.xlsx` or `.csv`.
  - Existing item codes are updated and new ones are added.
  - Blank cells keep the current value.
  - Columns are matched by heading, so their order doesn't matter.
  - Wrong rows are listed with the reason (e.g. "Row 3: price 'abc' is not a number").

## 5. Location history, mandatory location, tea / lunch breaks
- **Location history (new page, Admin → Location history):** for Super Admin, Admin and Manager.
  - Pick any person and any previous day; a day strip shows which days have data, with days punched in without location in red.
  - The map shows the route, punch-in and punch-out points, stops of 10+ minutes, and tea / lunch break locations, with a slider to replay the day.
  - Alongside: distance, points, time on duty, break time, and a timeline.
  - The map library (Leaflet) is bundled in `crm/vendor/leaflet/`, so no outside CDN is needed.
- **Location is mandatory for punch in / punch out:**
  - The API refuses a punch without a location.
  - The page now waits up to 15 seconds for GPS (before, it gave up after 5 seconds and punched in without location).
  - If location is off or blocked, the employee sees how to turn it on.
- **Tracking from every page:** while punched in, a location point is recorded every 2 minutes from any CRM page. Before, this only happened while the Attendance page was open.
- **30 minutes in one place:** after 30 minutes within about 150 m, the employee hears a chime and gets **"Are you on a break?"** with three choices:
  - ☕ Tea break, or 🍽 Lunch break;
  - "No — I'm working here", which asks again after another hour.
  
  If they don't answer within 10 minutes, Super Admin is told.
- **Break button:** in the corner, "☕ Take a break" (tea or lunch) any time, and while on a break, a running timer with **End break**. Punching out ends any open break.
- **Location turned off while punched in:** a red banner tells the employee, and Super Admin is alerted (at most once per 30 minutes).
- **Super Admin alerts:** break started (and whether it came from the 30-minute prompt), stationary with "working here" or no answer, and location off. These appear as sound alerts and on the Alerts page.
- **Fixed:** Super Admin could not view an engineer's location trail (the check allowed only the "ADMIN" role).

## 6. Meetings & follow-ups: one page, same sidebar as everywhere
- **One version of the page:** clicking Meetings (or Reports or Alerts) in the sidebar now opens the same hand-coded page that a refresh shows. Before, the link opened the old built-in React page.
- **Back-links fixed:** the Check-in page's "back to meetings" links were fixed too.
- **Safety net:** any click inside the React app on a link to a hand-coded page now does a full page load.
- **Sidebar on hand-coded pages:** Meetings, Quotations and Payroll now show the CRM sidebar docked on the left on desktop, exactly like every other page. On phones they keep the Menu button.

## Notes
- **Breaks need the CRM open:** break detection and 2-minute tracking run in the browser, so they only work while the CRM is open on the employee's phone or laptop (it can be in the background). A browser can't track a closed app; that would need a native mobile app.
- **Fresh file names:** the React sidebar file is renamed again (`layout-3b9d61f0a47e2c85.js`), and so is the Check-in page file, so browsers can't keep serving old copies.
- **Download file names:** the API now exposes `Content-Disposition`, so downloads keep their proper file names across domains.

## Verification
- **API:** 220 checks. That includes 75 new ones for leave alerts, alert history, location-required punches, breaks, stationary and location-off logging, location history, all 7 new reports in all 3 formats, the 9 existing exports, backup export/import round-trip, and product import.
- **Browser:** 148 checks. The 45 new ones cover:
  - the calendar grid;
  - the Alerts page;
  - report downloads and backup import;
  - product import on the React page;
  - punch-in with location denied (help shown, nothing recorded) and allowed;
  - the 30-minute break prompt, tea break, End break and a manual lunch break;
  - Location history with the Super Admin break alert;
  - Meetings opening the hand-coded page, docked on desktop and with a drawer on mobile.

---

# Update — 3 Oct (c): sound alerts, completed task details, same menu and icons on every page

**Upload:** `api/` and `crm/`, then press **Ctrl+Shift+R** once. Nothing to run in the database.

### 1. Alerts with sound, on every page
A new site-wide script, `crm/crm-global.js`, is added to every page. While the CRM is open it checks for news every 30 seconds. When something arrives it plays a short **chime** and shows an alert in the **bottom-right** corner. The alert has an **Open →** link, and you can get a desktop notification if you allow them.

Who is alerted:

| Who | Gets alerted when |
|---|---|
| The person a task is assigned to | a task is **assigned** to them (with priority) |
| The admin who assigned it (Super Admin: every task) | a task is **completed**: who did it, how long it took, and the completion note |
| Super Admin / Admin | a new **price request** or **trial request** arrives, or a trial is **completed** |
| Engineers | their price request is **approved or rejected**, or their trial is **approved or rejected** |

Behaviour:
- **Sound:** browsers only allow sound after you click somewhere on the page once. Until then the alert says "Click anywhere on the page to turn on alert sounds".
- **Controls:** each alert bar has **Mute**, **Desktop alerts** and **Dismiss all** buttons.
- **Staying on screen:** "New task" alerts stay until you close them; the others close themselves after 20 seconds. At most 3 show at once ("+N more alerts — see all").
- **No repeats:** an alert is never shown twice. If several CRM tabs are open, only one tab checks for alerts.
- **When you were away:** alerts from the last 12 hours show the first time you open the CRM.
- **Auto-refresh:** the Tasks and Trials pages refresh themselves when a relevant alert arrives.

The server feed is `GET /api/alerts-feed` (`api/controllers/AlertFeedController.php`). It reads the existing tables; no new table is needed.

### 2. Completed task details (Tasks → **Completed** tab)
- **Filters:** Today, Last 7 days, This month, All time, or a custom date range. There's also a person filter (admins) and a search over task, customer and note.
- **Totals:** tasks completed, total time spent, average time per task, and on time vs late (against the due date). Admins also get a per-person breakdown.
- **Table:** completed time, task and customer, who did it, who assigned it, priority, time taken, due date with an on time or late badge, and the note.
- **Details:** click a row for the full timeline (assigned → started, with time waited in queue → completed), the time spent working (timer time, pauses excluded), the description and the full completion note.
- **Download CSV** of what's shown.
- The "Task completed" alert opens this tab (`/tasks/#completed`).

### 3. Tasks and Trials missing from the sidebar on older pages
There were two causes, both fixed:
- **Old cached copy of the React sidebar.** The React pages (Dashboard, Customers, Products…) were still running a cached copy of their sidebar file. That file kept the same name between builds, so browsers and Hostinger's cache never fetched the update. The patched sidebar is now saved under a new file name, `layout-c7e41a9d2b6f0358.js`, and all 39 page files point to it. The old file is kept too, so nothing breaks.
- **Some pages had no CRM sidebar at all.** Meetings, Quotations and all the Payroll pages use their own layouts. They now get a **Menu** button in the bottom-left that slides out the same CRM sidebar, with the same items and role rules. It's drawn in an isolated layer, so it can't disturb those pages' own styling.

### 4. Professional icons
Every sidebar item now has its own icon from the same lucide set the app already uses, identical in both sidebars. Before, Orders, Trials, Quotations and Payroll all shared one document icon, and Fuel expense shared Attendance's clock. New icons:

| Item | New icon |
|---|---|
| Orders | clipboard list |
| Trials | lab flask |
| Tasks | checklist |
| Fuel expense | fuel pump |
| Meetings & follow-ups | handshake |
| Payroll | wallet |
| HR | contact card |
| Activity logs | activity line |

### Verification
- **API:** 76 + 15 + 33 earlier checks, plus 21 new ones for the alert feed and completed history. They cover who gets which alert, no self-alerts, the completed list's date, person and search filters, the on-time / late counts, and per-person totals.
- **Browser:** 43 + 29 earlier checks, plus 28 new ones:
  - Tasks and Trials appear on a React page
  - identical icons in both sidebars
  - the Menu drawer on Meetings, Payroll and Quotations
  - an assigned task showing an alert *and* playing the chime, with no duplicates and the newest on top
  - the Completed tab, its row details and the CSV download

---

# Fix — 3 Oct (b): "This Page Does Not Exist" inside the Trials form

The form inside the Trials page was a single root-level file (`crm/trial-sheet.html`), and it wasn't found on the server, so Hostinger's 404 page appeared inside the form box. The form now lives in its own folder, **`crm/trial-sheet/index.html`** (opened at `/trial-sheet/`), the same layout as every other page that already works (`orders/`, `tasks/`).

If the form ever can't load, the Trials page now says exactly which file is missing, instead of showing a 404 inside the box.

**Make sure these are on the server after uploading `crm/`:**
- `crm/trial-sheet/index.html` (about 2 MB)
- `crm/trials/index.html`
- `crm/trials-app.js`
- `api/controllers/TrialController.php`, plus the updated `api/index.php`

The old `crm/trial-sheet.html` is no longer used and can be deleted.

---

# Update — 3 Oct: new Trials page (Sales → Trials, `/trials/`)

**Upload:** `api/` and `crm/` as usual, then press **Ctrl+Shift+R**. Nothing to run in the database; the API creates the `Trial` table on first use, matching your collation. `api/database/migration_trials.sql` is there if you'd rather run it by hand.

Your HTML tool ("Existing situation data analysis with cost savings") is used **as-is** for both forms. It is added as `crm/trial-sheet/index.html` (opened at `/trial-sheet/`) and opens inside the Trials page. Only a small bridge script is appended at the end of the file, so each trial's sheets are saved to the CRM database instead of the browser. Opened directly, the file still works exactly as before.

### How a trial works
1. **Raise a trial request:** the engineer clicks **+ New trial request** and fills the **Existing situation data analysis**. This is the same form as your HTML tool, including the cutting-data library, the Sheet preview and the PDF/Excel downloads.
   - Customer name and component name are required.
   - They can optionally link a CRM customer, which fills the customer name in the sheet.
   - The trial gets a number like `TR-2026-001`, which is also used as the sheet's report number.
2. **Approval and recommendation (Super Admin / Admin):**
   - Add one or more recommendations. Each has a category dropdown (**Cutter / Insert / Key / Drill / Tap**) and a **spec**, plus an optional quantity and notes.
   - If the category is **Insert**, a **Grade** field appears and **both spec and grade are required**.
   - Or **reject** with a reason. The engineer can then correct the existing data and resubmit it.
   - After approval the existing data is locked for engineers (admins can still correct it). Admins can also edit the recommendation later.
3. **Cost savings report (after the trial):** this opens once the trial is approved. It's the **Trial comparison / cost savings** form from your tool.
   - It's pre-filled from the existing data: customer, engineer, workpiece, material, production and machine.
   - The first tool column is the **existing tool** and the **recommended tools** are added as the next columns.
   - **Save draft** at any time. **Submit report & complete trial** marks the trial Completed.
   - The best tool and the saving per year (and %) are worked out by the tool's own cost calculation and shown in the trials list.

### Who sees what
- Engineers see their own trials. Super Admin, Admin and Manager see all trials.
- Only Super Admin and Admin can approve or reject.
- An engineer can delete their own request while it is pending or rejected.

### Verification
- **API:** 33 new checks on a `utf8mb4_general_ci` database:
  - required fields and trial numbering
  - who can see, approve and edit
  - the Insert-needs-grade rule and category validation
  - the existing data locking after approval
  - draft vs complete for the savings report, and reject → resubmit
- **Browser:** 28 new checks driving the real embedded sheet in Chromium:
  - raising a trial, including the CRM customer filling the sheet
  - the approval form (grade appears only for Insert)
  - the savings report pre-filled with existing and recommended tools
  - draft saving, completing, and the read-only view after approval
  - the HTML file still working on its own
- **Earlier suites:** 76 + 15 API checks and 43 browser checks, all still passing.

---

# Update — 2 Oct: Team live board + clearer price requests

**Upload:** `api/` and `crm/` (same as before; `api/.env` isn't included, so yours stays as it is), then press **Ctrl+Shift+R** on the Tasks page. Nothing to run in the database.

### Team live (Tasks → Team live) — Super Admin, Admin, Manager
- One card per person, people who are working right now first. Each card shows:
  - their state: **Working now / Paused / Not started / No tasks**
  - the task they're on and its **live timer**
  - **time today**, **tasks done today** and **tasks in queue**
- Tiles at the top filter the board: Everyone / Working now / Paused / Have tasks, not started.
- **Click a person** to see all their tasks, with start and finish times, completion notes and the time spent on each.
- Timers tick every second, and the board refreshes itself every 20 seconds.
- This is now the first tab admins see.
- "Time today" adds up the time on tasks finished today plus the current task's timer. A task started yesterday and finished today counts in full.

### Price requests — clearer
- A one-line "how it works" at the top, written separately for engineers and for admins.
- Tiles for **Waiting for decision / Approved / Rejected / All**, which also work as filters. Admins can also filter by engineer.
- Each request shows **List price → Price asked for → Approved price** side by side, each with **% below or above list price** and the **total for the quantity**.
- Each request also shows the engineer's reason, then a clear result:
  - "✓ Approved at ₹87", or "✕ Rejected" with the reason
  - who decided it, and when
- **Your decision** box for admins: as you type the price, it shows the discount and the total live.
- After approving or rejecting, a confirmation appears saying the engineer can see the answer.
- The engineer's form is numbered 1–5 and only the product is required. It shows the discount live as they type, and a confirmation after sending.

### Fixes in this round
- **Per-item procurement buttons on Orders:** your newer `orders-app.js` calls `/orders/:id/items/:itemId/procurement` and `/eta`, but `index.php` had no routes for them, so those buttons failed with a 404. The routes are now added.
- **Tasks link in the sidebar:** your latest upload had an older `app-shell.js` and sidebar file without the "Tasks" link. It's restored, and the service-worker revision has been bumped so browsers pick it up.

### Verification
- **API:** the 76 earlier checks plus 15 new ones, run on a `utf8mb4_general_ci` database like yours. The new ones cover:
  - who can see the board (engineers are blocked)
  - running / paused / waiting states and their order
  - today's totals and the price-request counts
  - the engineer filter
  - the per-item routes
- **Browser:** 43 checks in headless Chromium, including the Team live timers ticking, the filters, the per-person detail, and the live discount hints. They also cover the whole Orders flow on your newer `orders-app.js`.

---

# Orders fix + Tasks page + new Orders columns: patched build

Two folders, both drop-in replacements, same as before:

- `api/` → upload to **api.apjtech.in**
- `crm/` → upload to **crm.apjtech.in**

`api/.env` is **not** included, so your server's existing `.env` (database password, JWT secret) is left as it is.

---

## 1. Fixing the 500 error on the Orders page

**Cause:** `GET /api/orders` returned 500 because the `CustomerOrder` table didn't exist on the live database: `migration_orders.sql` hadn't been run, or it failed partway. I got exactly the same error locally:
`Table 'CustomerOrder' doesn't exist` → `{"success":false,"message":"Internal server error"}`.

**Fix:** the API now repairs this itself. When the Orders, Tasks or Price-request endpoints are used, the API checks the database and creates any missing table or column (`api/includes/SchemaGuard.php`). It only ever adds tables and columns and never drops or changes existing data. If the database user isn't allowed to create tables, the page shows a readable message naming the SQL file to run, not a bare "Internal server error".

If you'd rather run the SQL yourself, the files are safe to run more than once:

```bash
mysql -u <user> -p <database> < api/database/migration_orders_all.sql
mysql -u <user> -p <database> < api/database/migration_tasks_price_requests.sql
```

### Update: the 500 was still there after the first patch — cause found and fixed

Your live database's existing tables (`User`, `Customer`) use the **`utf8mb4_general_ci`** collation, while the orders migration hard-coded **`utf8mb4_unicode_ci`**. That mismatch:
1. made the original `migration_orders.sql` fail with *"Foreign key constraint is incorrectly formed"*, which is why the table was missing, and
2. once the table did get created, made every orders query fail with *"Illegal mix of collations"*, which still showed as "Internal server error".

`SchemaGuard.php` now creates the tables in the same collation as your `User` table. It also **automatically converts** the orders tables that the previous patch had already created with the wrong collation. **Just upload the new `api/` folder; there's nothing to run.**

Super Admin / Admin now also see the real cause of any future server error, shown next to "Internal server error". Other users still see only the generic message.

## 2. New: Tasks page (sidebar → Operations → Tasks, `/tasks/`)

**Task queue with timer**
- **Super Admin / Admin** assign tasks with **+ Assign task**. Each task has a title, the person, a priority, an optional due date, an optional customer and a description. A new task goes to the end of that person's queue.
- The assignee opens **My tasks**, which shows **Up next** → **▶ Start task & timer**. A live timer (hh:mm:ss) runs while they work, and they can **Pause / Resume** it.
- **Complete…** takes an optional note. **Complete & start next** finishes the task and starts the next one in the queue straight away.
- Tasks are done strictly in queue order, and each person can have only one task in progress at a time.
- The server keeps the time, so the timer is still correct after a page reload or on another phone.
- **All tasks** tab (Super Admin, Admin, Manager): everyone's queues, grouped by person, with live timers. Admins can reorder a queue (↑ ↓), edit and delete tasks. A task that hasn't been started yet can also be reassigned.

**Price requests** (tab on the same page)
- Any engineer can **+ Raise price request**. They pick a product from the catalogue (the list price fills in automatically) or type the item name. They can also add a customer, quantity, the price they want to offer and a note.
- **Super Admin / Admin** approve it with a final price (pre-filled with the price the engineer asked for) or reject it with a reason. The engineer sees the result on the same tab.
- A red counter on the tab shows how many requests are still pending.

## 3. Orders page: new columns and expandable rows

The list now has these columns: **Customer · Sales engineer · Type · Order date · Expected date · Price / proforma · Procurement · Delivery · Materials**

- **Price / proforma**: a dropdown, *Not confirmed / Confirmed*.
- **Delivery**: a dropdown, *Pending / Delivered / Partially delivered / Not delivered*.
- **Expected date**: admins set it straight in the table. It turns red when it has passed and the order still isn't delivered.
- **Materials**: shows how many items have been supplied, e.g. "2 / 3 supplied".
- **Click the sales engineer's name** (or anywhere on the row) to expand the order and see its materials. Tick the items that were supplied:
  - all ticked → **✓ Mark order complete**
  - some ticked → **Save as partially complete**, and a **reason is required**
  - none ticked → **Mark not delivered**, and a **reason is required**
- Picking *Partially delivered* or *Not delivered* in the dropdown opens this checklist for you to fill in.
- New filter for price / proforma, a **Clear filters** button, and summary counts for partially complete orders and confirmed proformas.
- The order's own engineer or admin-tier users can change these fields. Everyone else sees them read-only.

---

## Files changed

| File | |
|---|---|
| `api/includes/SchemaGuard.php` | **new**: auto-creates missing tables/columns (fixes the 500) |
| `api/controllers/TaskController.php` | **new**: task queue + timer |
| `api/controllers/PriceRequestController.php` | **new**: price requests |
| `api/controllers/OrderController.php` | + proforma, partial delivery, per-item supply, schema check |
| `api/index.php`, `api/includes/Auth.php` | admins see the real error on a 500; + `/api/tasks/*`, `/api/price-requests/*`, `PATCH /api/orders/:id/proforma`, `PATCH /api/orders/:id/supply` |
| `api/database/migration_orders_all.sql` | **new**: optional manual migration |
| `api/database/migration_tasks_price_requests.sql` | **new**: optional manual migration |
| `crm/orders-app.js` | new Orders list, expandable rows, materials checklist |
| `crm/tasks-app.js`, `crm/tasks/index.html` | **new**: Tasks page |
| `crm/app-shell.js`, `crm/_next/…/layout-5e2d23428c8316d2.js` | "Tasks" added to the sidebar |
| `crm/sw.js` | cache revision bumped so browsers load the new sidebar |

After uploading, **hard-refresh the browser (Ctrl+Shift+R)** once. The app caches its JavaScript, so without this you may still see the old page.

## Verification

- **API:** 76 checks against PHP 8.4 + MariaDB, starting from a database with **no** orders tables (your exact 500):
  - the schema repairs itself
  - proforma and supply rules work, including reason enforcement and who is allowed to change what
  - the task queue works: queue order, one task at a time, pause freezes the timer, complete & start next, reorder and reassign
  - price requests: raise, approve and reject rules
- **Browser:** 32 checks in headless Chromium against that API:
  - Orders: dropdowns, expanding rows and ticking materials, partial delivery with a reason, a read-only view for other engineers
  - Tasks: assigning tasks, the timer ticking and pausing, complete & start next
  - Price requests: raising one and approving it
  - the mobile layout
