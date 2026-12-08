# Kudahuvadhoo Online – Live Studio

TV-style graphics for a live stream, controlled from a second phone or computer.

- **Studio** (`index.html`): save people, headlines, news and adverts; preview them; put them on air.
- **Stream graphics** (`overlay.html`): a transparent page added to PRISM Live Studio as a web overlay.

## Use it

1. Open the studio page on the controller phone.
2. In **Setup**, copy the **Overlay link** and send it to the camera phone.
3. In PRISM: My Studio → Widget → Web → paste the link → stretch to full screen.
4. Prepare content in **News**, **People**, **Ads** and **Score**. Tap **Show** to put it on air.
5. **Clear screen** hides everything except the logo and LIVE badge.

After updating these files, remove the web overlay in PRISM and add it again so it loads the new version.

## Good to know

- Updates travel through [ntfy.sh](https://ntfy.sh), a free public service with usage limits.
  Anyone who has your studio or overlay link can change the stream, so keep the links private.
- Saved content stays in the controller's browser. Use **Setup → Download backup**.
- Uploaded advert pictures stay online for about 3 hours. The studio uploads them again when
  you next show them.

## Files

| File | What it does |
|---|---|
| `index.html`, `css/studio.css`, `js/studio.js` | Studio controls |
| `overlay.html`, `css/graphics.css`, `js/overlay.js` | Graphics on the stream |
| `js/shared.js` | Data shape and connection, used by both |
| `assets/` | Logo and Dhivehi fonts: Faruma (normal) and MV Waheed (bold), credits in `assets/FONTS.txt` |
