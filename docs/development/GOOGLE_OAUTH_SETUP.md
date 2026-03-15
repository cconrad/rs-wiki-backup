# Google OAuth Setup

Google Drive support is disabled until you set the correct web-application OAuth client ID in [config.js](/Users/claus/Sites/rs-wiki-synchronizer/extension/config.js).

## Recommended setup

1. Create or upload the extension in the Chrome Web Store dashboard and pin the Web Store ID locally by following [CHROME_WEB_STORE_ID_SETUP.md](docs/CHROME_WEB_STORE_ID_SETUP.md).
2. In Google Cloud Console, create an OAuth client using the `Web application` application type.
3. Add this authorized redirect URI exactly:
   - `https://geofhhjkpefmakjomgclfcjmipnigfan.chromiumapp.org/oauth2`
4. Copy the generated client ID into [config.js](extension/config.js).
5. Keep the Drive `appDataFolder` scope in the extension config:
   - `https://www.googleapis.com/auth/drive.appdata`
6. Reload the extension.

## Notes

- The extension only requests Drive access to its hidden app-specific folder.
- The Drive sign-in flow uses `chrome.identity.launchWebAuthFlow()` plus the extension redirect URI returned by `chrome.identity.getRedirectURL("oauth2")`.
- Without a pinned manifest `key`, the unpacked-extension ID can differ from the Web Store ID, which breaks the configured redirect URI.
