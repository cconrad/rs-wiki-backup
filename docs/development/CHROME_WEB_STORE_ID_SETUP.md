# Chrome Web Store ID Setup

Use this flow if you want the unpacked extension to keep the same ID as the Chrome Web Store item, which is required for Chrome-extension OAuth.

## Steps

1. Create the item in the Chrome Web Store Developer Dashboard.
2. Upload a draft package of the extension so the store assigns the item a stable extension ID.
3. In the dashboard Package tab, copy the extension public key.
4. Save that key into a local file:
   - `manifest.key`
5. Run the helper script from the repo root:

```bash
node scripts/apply-manifest-key.mjs
```

6. Reload the unpacked extension in your browser.
7. Confirm that the extension ID shown on the extensions page matches the Web Store item ID.
8. Use that extension ID in the authorized redirect URI for your Google OAuth `Web application` client:
   - `https://<extension-id>.chromiumapp.org/oauth2`
