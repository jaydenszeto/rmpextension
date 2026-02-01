# Berkeley RMP Rating Display

A Chrome extension that displays Rate My Professor ratings next to professor names on UC Berkeley's CalCentral class search pages.

<img width="1194" height="809" alt="image" src="https://github.com/user-attachments/assets/b3baf2b8-8676-4f1b-a34c-7a62f057483e" />

## Features

- 🎯 **Automatic Detection**: Finds professor names on class search pages
- ⭐ **Rating Display**: Shows RMP rating and review count
- 🔗 **Direct Links**: Click rating badge to open professor's RMP page
- 🎨 **Color Coded**: Green (4+), Yellow (3-4), Red (<3)
- ⚡ **Real-time**: Updates as you search for different classes

## Installation

1. Download or clone this repository
2. Open Chrome and go to `chrome://extensions/`
3. Enable "Developer mode" (toggle in top right)
4. Click "Load unpacked"
5. Select the `rmpextension` folder
6. Navigate to [CalCentral Class Search](https://bcsweb.is.berkeley.edu/psc/bcsprd/EMPLOYEE/SA/c/CW_SR_MENU_ADMIN.CW_SSR_CLSRCH_FL.GBL)
7. Search for classes and see ratings appear!

## How It Works

1. **Content Script** (`content.js`) scans the page for professor names
2. **Background Worker** (`background.js`) queries RateMyProfessors GraphQL API
3. **Ratings** are displayed as clickable badges next to professor names

## Files

- `manifest.json` - Extension configuration
- `content.js` - Finds and processes professor names on the page
- `background.js` - Fetches rating data from RateMyProfessors
- `styles.css` - Rating badge styling

## Development

The extension uses:

- Chrome Extension Manifest V3
- RateMyProfessors GraphQL API
- Berkeley-specific school ID for accurate matching

## Privacy

This extension:

- Only runs on CalCentral class search pages
- Makes API requests to RateMyProfessors.com
- Does not collect or store any user data

## License

MIT License - Feel free to modify and use!
