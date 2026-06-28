# Anton Vick OTA Knowledge Game PWA

A static, installable Progressive Web App for operating theatre assistant surgical setup knowledge training.

## Contents
- `index.html` — the game interface
- `app.js` — game logic, scoring, timer, and progress tracking
- `styles.css` — responsive layout for desktop, tablet and mobile
- `questions.json` — editable question bank generated from the supplied 800-question PDF
- `logo.png`, `icon-192.png`, `icon-512.png` — app branding
- `manifest.webmanifest`, `sw.js` — PWA install/offline support

## How to run locally
Open a terminal in this folder and run:

```bash
python -m http.server 8080
```

Then visit `http://localhost:8080` in a browser. A local web server is recommended because service workers and fetch requests may not work by double-clicking the HTML file.

## How to edit questions
To update questions manually, edit `questions.json`, save the file, then redeploy the PWA package.

Question edits are saved in the browser using `localStorage`. To publish your edited bank permanently, use **Export JSON**, rename the file to `questions.json`, and replace the existing `questions.json` in this folder before uploading the site.

## Publishing
Upload the folder contents to any HTTPS web host. HTTPS is required for full PWA install/offline capability on most browsers. The app is responsive and can be installed on Android, iOS/iPadOS and desktop browsers that support PWAs.
