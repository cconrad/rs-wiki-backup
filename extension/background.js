/* global importScripts, chrome, fetch, URLSearchParams */

importScripts("config.js", "lib/common.js");

const AUTH_STORAGE_KEY = "driveAuthState";
const common = self.RSWikiBackup;
const config = self.RSWikiBackupConfig;

function chromeCall(target, method, args) {
  return new Promise(function executor(resolve, reject) {
    target[method].apply(target, args.concat(function callback(result) {
      const lastError = chrome.runtime.lastError;
      if (lastError) {
        reject(new Error(lastError.message));
        return;
      }

      resolve(result);
    }));
  });
}

function getRedirectUri() {
  if (!chrome.identity || typeof chrome.identity.getRedirectURL !== "function") {
    return "";
  }

  return chrome.identity.getRedirectURL("oauth2");
}

function isDriveConfigured() {
  const googleConfig = config && config.google;
  return Boolean(
    googleConfig &&
    typeof googleConfig.clientId === "string" &&
    googleConfig.clientId &&
    googleConfig.clientId.indexOf("YOUR_GOOGLE_OAUTH_CLIENT_ID") === -1 &&
    typeof googleConfig.scope === "string" &&
    googleConfig.scope.indexOf("drive.appdata") !== -1
  );
}

function supportsDriveAuth() {
  return Boolean(
    chrome.identity &&
    typeof chrome.identity.launchWebAuthFlow === "function" &&
    typeof chrome.identity.getRedirectURL === "function"
  );
}

async function getStoredAuthState() {
  const result = await chromeCall(chrome.storage.local, "get", [AUTH_STORAGE_KEY]);
  return result[AUTH_STORAGE_KEY] || null;
}

async function setStoredAuthState(authState) {
  await chromeCall(chrome.storage.local, "set", [{
    [AUTH_STORAGE_KEY]: authState
  }]);
}

async function clearStoredAuthState() {
  await chromeCall(chrome.storage.local, "remove", [AUTH_STORAGE_KEY]);
}

async function getWikiTab() {
  const tabs = await chromeCall(chrome.tabs, "query", [{
    url: ["https://runescape.wiki/*"]
  }]);

  if (!tabs || tabs.length === 0) {
    throw new Error("Open runescape.wiki in a tab before using this action.");
  }

  return tabs[0];
}

async function executeOnWikiTab(func, args) {
  const tab = await getWikiTab();

  try {
    const mainWorld = await chromeCall(chrome.scripting, "executeScript", [{
      target: { tabId: tab.id },
      world: "MAIN",
      func: func,
      args: args || []
    }]);
    return mainWorld[0] && mainWorld[0].result;
  } catch (mainWorldError) {
    const fallback = await chromeCall(chrome.scripting, "executeScript", [{
      target: { tabId: tab.id },
      func: func,
      args: args || []
    }]);
    return fallback[0] && fallback[0].result;
  }
}

function pageCaptureStorage() {
  const excludedKeys = {
    "MediaWikiModuleStore:en_rswiki": true
  };
  const entries = {};

  for (let index = 0; index < window.localStorage.length; index += 1) {
    const key = window.localStorage.key(index);
    if (key !== null && !excludedKeys[key]) {
      entries[key] = window.localStorage.getItem(key) || "";
    }
  }

  return {
    href: window.location.href,
    entries: entries
  };
}

function pageApplyStorage(entries) {
  const common = window.RSWikiBackupPageCommon;

  Object.keys(entries).forEach(function applyEntry(key) {
    if (common.excludedKeys.indexOf(key) !== -1) {
      return;
    }
    const currentRaw = window.localStorage.getItem(key);
    const nextRaw = common.mergeLocalStorageValue(currentRaw, entries[key]);
    window.localStorage.setItem(key, nextRaw);
  });

  return {
    appliedKeys: Object.keys(entries).length
  };
}

function pageInstallCommon(serializedCommon) {
  if (!window.RSWikiBackupPageCommon) {
    window.RSWikiBackupPageCommon = new Function(serializedCommon)();
  }
}

const pageCommonFactorySource = "return (" + function buildPageCommon() {
  function isPlainObject(value) {
    return Boolean(value) && Object.prototype.toString.call(value) === "[object Object]";
  }

  function parseJsonObjectString(value) {
    if (typeof value !== "string") {
      return null;
    }

    try {
      const parsed = JSON.parse(value);
      return isPlainObject(parsed) ? parsed : null;
    } catch (error) {
      return null;
    }
  }

  function mergeLeafValues(currentValue, incomingValue) {
    if (
      Number.isInteger(currentValue) &&
      Number.isInteger(incomingValue) &&
      ((currentValue === 1 && incomingValue === 0) || (currentValue === 0 && incomingValue === 1))
    ) {
      return 1;
    }

    return incomingValue;
  }

  function mergeObjects(currentValue, incomingValue) {
    const result = {};
    const keys = new Set(Object.keys(currentValue).concat(Object.keys(incomingValue)));

    keys.forEach(function mergeKey(key) {
      const currentEntry = currentValue[key];
      const incomingEntry = incomingValue[key];

      if (!(key in incomingValue)) {
        result[key] = currentEntry;
        return;
      }

      if (!(key in currentValue)) {
        result[key] = incomingEntry;
        return;
      }

      if (isPlainObject(currentEntry) && isPlainObject(incomingEntry)) {
        result[key] = mergeObjects(currentEntry, incomingEntry);
        return;
      }

      result[key] = mergeLeafValues(currentEntry, incomingEntry);
    });

    return result;
  }

  function mergeLocalStorageValue(currentRaw, incomingRaw) {
    const currentObject = parseJsonObjectString(currentRaw);
    const incomingObject = parseJsonObjectString(incomingRaw);

    if (currentObject && incomingObject) {
      return JSON.stringify(mergeObjects(currentObject, incomingObject));
    }

    return incomingRaw;
  }

  return {
    excludedKeys: ["MediaWikiModuleStore:en_rswiki"],
    mergeLocalStorageValue: mergeLocalStorageValue
  };
}.toString() + ")();";

async function ensurePageCommon() {
  await executeOnWikiTab(pageInstallCommon, [pageCommonFactorySource]);
}

async function captureBackup() {
  const storageSnapshot = await executeOnWikiTab(pageCaptureStorage, []);
  const createdAt = new Date().toISOString();
  const backup = common.createBackupEnvelope(storageSnapshot.entries, createdAt);
  return {
    backup: backup,
    filename: common.buildFilename(new Date(createdAt)),
    href: storageSnapshot.href
  };
}

async function restoreBackup(backup) {
  const validated = common.validateBackupEnvelope(backup);
  await ensurePageCommon();
  const result = await executeOnWikiTab(pageApplyStorage, [validated.entries]);
  return {
    appliedKeys: result.appliedKeys,
    createdAt: validated.createdAt
  };
}

function buildAuthUrl(interactive) {
  const params = new URLSearchParams({
    client_id: config.google.clientId,
    redirect_uri: getRedirectUri(),
    response_type: "token",
    scope: config.google.scope,
    include_granted_scopes: "true"
  });

  params.set("prompt", interactive ? "select_account" : "none");

  return "https://accounts.google.com/o/oauth2/v2/auth?" + params.toString();
}

function parseAuthRedirect(redirectUri) {
  const hash = redirectUri.split("#")[1];
  if (!hash) {
    throw new Error("Google OAuth did not return an access token.");
  }

  const params = new URLSearchParams(hash);
  const accessToken = params.get("access_token");
  const expiresIn = Number(params.get("expires_in") || "0");
  const tokenType = params.get("token_type") || "Bearer";

  if (!accessToken) {
    throw new Error("Google OAuth response is missing access_token.");
  }

  return {
    accessToken: accessToken,
    tokenType: tokenType,
    expiresAt: Date.now() + Math.max(expiresIn - 60, 0) * 1000
  };
}

async function signInToDrive(interactive) {
  if (!isDriveConfigured()) {
    throw new Error("Google Drive is not configured. Update config.js first.");
  }

  if (!supportsDriveAuth()) {
    throw new Error("This browser does not support extension OAuth for Drive.");
  }

  const responseUrl = await chromeCall(chrome.identity, "launchWebAuthFlow", [{
    interactive: interactive,
    url: buildAuthUrl(interactive)
  }]);
  const authState = parseAuthRedirect(responseUrl);

  await setStoredAuthState(authState);
  return authState;
}

async function ensureDriveAuth(interactive) {
  if (!isDriveConfigured()) {
    throw new Error("Google Drive is not configured. Update config.js first.");
  }

  if (!supportsDriveAuth()) {
    throw new Error("This browser does not support extension OAuth for Drive.");
  }

  const stored = await getStoredAuthState();
  if (stored && stored.accessToken && stored.expiresAt > Date.now() + 30 * 1000) {
    return stored;
  }

  return signInToDrive(Boolean(interactive));
}

async function revokeToken(accessToken) {
  if (!accessToken) {
    return;
  }

  try {
    await fetch("https://oauth2.googleapis.com/revoke?token=" + encodeURIComponent(accessToken), {
      method: "POST"
    });
  } catch (error) {
    // Ignore revoke failures; local sign-out should still proceed.
  }
}

async function invalidateAuthState(accessToken) {
  await clearStoredAuthState();
}

async function driveRequest(path, options, retriedAfterRefresh) {
  const authState = await ensureDriveAuth(true);
  const requestOptions = Object.assign({}, options || {});
  requestOptions.headers = Object.assign({}, requestOptions.headers || {}, {
    Authorization: "Bearer " + authState.accessToken
  });

  const response = await fetch("https://www.googleapis.com" + path, requestOptions);

  if (response.status === 401) {
    await invalidateAuthState(authState.token);
    if (!retriedAfterRefresh) {
      return driveRequest(path, options, true);
    }
    throw new Error("Drive session expired. Sign in again.");
  }

  if (!response.ok) {
    const errorText = await response.text();
    throw new Error("Drive API error: " + errorText);
  }

  return response;
}

async function listDriveBackups() {
  const query = new URLSearchParams({
    spaces: "appDataFolder",
    q: "trashed=false and name contains '" + common.BACKUP_PREFIX + "'",
    orderBy: "createdTime desc",
    pageSize: "100",
    fields: "files(id,name,createdTime,modifiedTime)"
  });
  const response = await driveRequest("/drive/v3/files?" + query.toString());
  const payload = await response.json();
  return (payload.files || []).map(common.normalizeDriveFile).sort(common.compareDriveFiles);
}

async function uploadDriveBackup(backup, filename) {
  common.validateBackupEnvelope(backup);
  const metadata = {
    name: filename,
    parents: ["appDataFolder"],
    mimeType: "application/json"
  };
  const boundary = "rswikibackupboundary";
  const body = [
    "--" + boundary,
    "Content-Type: application/json; charset=UTF-8",
    "",
    JSON.stringify(metadata),
    "--" + boundary,
    "Content-Type: application/json; charset=UTF-8",
    "",
    JSON.stringify(backup),
    "--" + boundary + "--"
  ].join("\r\n");

  const response = await driveRequest("/upload/drive/v3/files?uploadType=multipart&fields=id,name,createdTime", {
    method: "POST",
    headers: {
      "Content-Type": "multipart/related; boundary=" + boundary
    },
    body: body
  });
  return response.json();
}

async function downloadDriveBackup(fileId) {
  const response = await driveRequest("/drive/v3/files/" + encodeURIComponent(fileId) + "?alt=media");
  const payload = await response.json();
  return common.validateBackupEnvelope(payload);
}

async function cleanupDriveBackups() {
  const files = await listDriveBackups();
  const staleFiles = files.slice(10);

  for (let index = 0; index < staleFiles.length; index += 1) {
    await driveRequest("/drive/v3/files/" + encodeURIComponent(staleFiles[index].id), {
      method: "DELETE"
    });
  }

  return {
    deletedCount: staleFiles.length,
    remainingCount: Math.min(files.length, 10)
  };
}

async function getAppState() {
  const tabs = await chromeCall(chrome.tabs, "query", [{
    url: ["https://runescape.wiki/*"]
  }]);
  const authState = await getStoredAuthState();

  return {
    driveConfigured: isDriveConfigured(),
    driveSupported: supportsDriveAuth(),
    driveSignedIn: Boolean(authState && authState.accessToken && authState.expiresAt > Date.now()),
    wikiTabOpen: tabs.length > 0
  };
}

chrome.runtime.onMessage.addListener(function onMessage(message, sender, sendResponse) {
  (async function run() {
    switch (message.type) {
      case "GET_APP_STATE":
        return getAppState();
      case "CAPTURE_BACKUP":
        return captureBackup();
      case "RESTORE_BACKUP":
        return restoreBackup(message.backup);
      case "DRIVE_SIGN_IN":
        await signInToDrive(true);
        return getAppState();
      case "DRIVE_SIGN_OUT": {
        const authState = await getStoredAuthState();
        await invalidateAuthState(authState && authState.accessToken);
        await revokeToken(authState && authState.accessToken);
        return getAppState();
      }
      case "DRIVE_UPLOAD": {
        const capture = await captureBackup();
        const driveFile = await uploadDriveBackup(capture.backup, capture.filename);
        return {
          file: common.normalizeDriveFile(driveFile),
          filename: capture.filename
        };
      }
      case "DRIVE_LIST":
        return {
          files: await listDriveBackups()
        };
      case "DRIVE_RESTORE": {
        const backup = await downloadDriveBackup(message.fileId);
        const restoreResult = await restoreBackup(backup);
        return {
          fileId: message.fileId,
          restoreResult: restoreResult
        };
      }
      case "DRIVE_CLEANUP":
        return cleanupDriveBackups();
      default:
        throw new Error("Unsupported message type: " + message.type);
    }
  })().then(function onSuccess(result) {
    sendResponse({ ok: true, result: result });
  }).catch(function onError(error) {
    sendResponse({ ok: false, error: error.message || String(error) });
  });

  return true;
});
