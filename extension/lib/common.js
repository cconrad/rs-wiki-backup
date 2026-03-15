/* global self */

(function attachCommon(root) {
  const BACKUP_PREFIX = "rs-wiki-backup";
  const BACKUP_VERSION = 1;
  const TARGET_ORIGIN = "https://runescape.wiki";
  const EXCLUDED_KEYS = ["MediaWikiModuleStore:en_rswiki"];

  function pad(value) {
    return String(value).padStart(2, "0");
  }

  function formatTimestamp(date) {
    return [
      date.getFullYear(),
      pad(date.getMonth() + 1),
      pad(date.getDate())
    ].join("") + "-" + [
      pad(date.getHours()),
      pad(date.getMinutes()),
      pad(date.getSeconds())
    ].join("");
  }

  function buildFilename(date) {
    return BACKUP_PREFIX + "-" + formatTimestamp(date) + ".json";
  }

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

  function createBackupEnvelope(entries, createdAt) {
    const filteredEntries = {};

    Object.keys(entries).forEach(function filterEntry(key) {
      if (EXCLUDED_KEYS.indexOf(key) === -1) {
        filteredEntries[key] = entries[key];
      }
    });

    return {
      version: BACKUP_VERSION,
      origin: TARGET_ORIGIN,
      createdAt: createdAt,
      entries: filteredEntries
    };
  }

  function validateBackupEnvelope(raw) {
    if (!isPlainObject(raw)) {
      throw new Error("Backup payload must be a JSON object.");
    }

    if (raw.version !== BACKUP_VERSION) {
      throw new Error("Unsupported backup version.");
    }

    if (raw.origin !== TARGET_ORIGIN) {
      throw new Error("Backup origin does not match runescape.wiki.");
    }

    if (typeof raw.createdAt !== "string" || !raw.createdAt) {
      throw new Error("Backup is missing createdAt.");
    }

    if (!isPlainObject(raw.entries)) {
      throw new Error("Backup entries must be an object.");
    }

    const entries = {};

    Object.keys(raw.entries).forEach(function validateEntry(key) {
      if (typeof raw.entries[key] !== "string") {
        throw new Error("Backup entry values must be strings.");
      }

      entries[key] = raw.entries[key];
    });

    return createBackupEnvelope(entries, raw.createdAt);
  }

  function normalizeDriveFile(file) {
    return {
      id: file.id,
      name: file.name,
      createdTime: file.createdTime || "",
      modifiedTime: file.modifiedTime || ""
    };
  }

  function compareDriveFiles(a, b) {
    const aTime = Date.parse(a.createdTime || a.modifiedTime || "") || 0;
    const bTime = Date.parse(b.createdTime || b.modifiedTime || "") || 0;
    return bTime - aTime;
  }

  root.RSWikiBackup = {
    BACKUP_PREFIX: BACKUP_PREFIX,
    BACKUP_VERSION: BACKUP_VERSION,
    EXCLUDED_KEYS: EXCLUDED_KEYS.slice(),
    TARGET_ORIGIN: TARGET_ORIGIN,
    buildFilename: buildFilename,
    compareDriveFiles: compareDriveFiles,
    createBackupEnvelope: createBackupEnvelope,
    formatTimestamp: formatTimestamp,
    mergeLocalStorageValue: mergeLocalStorageValue,
    normalizeDriveFile: normalizeDriveFile,
    validateBackupEnvelope: validateBackupEnvelope
  };
})(typeof self !== "undefined" ? self : window);
