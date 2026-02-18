# ChatGPT Chat Extractor (v1.0.7.5)

One-click, local-only export of your ChatGPT conversations to JSON (.json).

## What it does
- Exports the currently open chat into a downloadable file
- Runs locally in your browser (no server)

## Install (developer mode)
1) Open `chrome://extensions`
2) Enable **Developer mode**
3) Click **Load unpacked**
4) Select this folder

## Use
1) Open a ChatGPT chat
2) Click the extension icon
3) A file downloads automatically

## Permissions (why they exist)
- `activeTab`: read the current chat page you are viewing
- `scripting`: inject the extractor into the page
- `downloads`: save the exported file to your Downloads folder
- `storage` (if present): store your settings locally

## Privacy
- No accounts, no analytics
- No data leaves your machine
- Exports only what is already visible in the page

## License
MIT
