# RS Wiki Backup

In the [RuneScape Wiki](https://runescape.wiki), users are able to highlight table rows and make different other settings. Most of these are stored in the current browser's `localStorage` area, meaning they are lost when switching devices.

This extension for Google Chrome (and similar browsers, such as Brave, Edge, Vivaldi and Opera) simplifies backup and restore of user settings in the wiki. Users of the extension can save their current wiki settings to a JSON file (and restore from it) or use Google Drive.

Google Drive usage is entirely optional. If you grant access to it, the extension's permissions restrict it to its "app data" directory, which is hidden in Google Drive.

## Features

- Export the current runescape.wiki `localStorage` snapshot to a versioned JSON file.
- Restore a backup JSON file from disk.
- Upload backups to Google Drive's `appDataFolder`.
- Restore a selected backup from Google Drive.
- Clean up old Drive backups, keeping only the most recent 10.
- Highlighted table rows are merged during restore; if the row was not highlighted when the backup was taken, but is now, it will continue to be highlighted after the restore.

## Installation

1. [Install the extension](https://chromewebstore.google.com/detail/rs-wiki-backup/geofhhjkpefmakjomgclfcjmipnigfan?hl=en-GB) from the Google Chrome Web Store.
2. Open the [RuneScape Wiki](https://runescape.wiki) before using the extension.
3. Click the extension icon and select to backup or restore a file. Optionally, enable Google Drive integration.
