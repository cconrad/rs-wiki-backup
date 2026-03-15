/* global chrome, URL, document, window */

(function initPopup() {
  const common = window.RSWikiBackup;
  const activityNode = document.getElementById("activity");
  const restoreSuccessNode = document.getElementById("restore-success");
  const wikiStatusNode = document.getElementById("wiki-status");
  const driveStatusNode = document.getElementById("drive-status");
  const driveHelpNode = document.getElementById("drive-help");
  const fileInput = document.getElementById("file-input");
  const driveFilesNode = document.getElementById("drive-files");
  const buttons = {
    exportFile: document.getElementById("export-file"),
    importFile: document.getElementById("import-file"),
    driveSignIn: document.getElementById("drive-sign-in"),
    driveSignOut: document.getElementById("drive-sign-out"),
    driveUpload: document.getElementById("drive-upload"),
    driveRefresh: document.getElementById("drive-refresh"),
    driveRestore: document.getElementById("drive-restore"),
    driveClean: document.getElementById("drive-clean")
  };

  let appState = null;
  let driveFiles = [];
  let busy = false;
  let restoreSuccessTimer = 0;

  function setActivity(message, isError) {
    activityNode.textContent = message;
    activityNode.style.color = isError ? "#ffd1c2" : "";
  }

  function setStatus(node, text, tone) {
    node.textContent = text;
    node.dataset.tone = tone;
  }

  function hideRestoreSuccess() {
    if (restoreSuccessTimer) {
      window.clearTimeout(restoreSuccessTimer);
      restoreSuccessTimer = 0;
    }
    restoreSuccessNode.classList.add("hidden");
  }

  function showRestoreSuccess() {
    hideRestoreSuccess();
    restoreSuccessNode.classList.remove("hidden");
    restoreSuccessTimer = window.setTimeout(function autoHideRestoreSuccess() {
      restoreSuccessNode.classList.add("hidden");
      restoreSuccessTimer = 0;
    }, 10000);
  }

  function sendMessage(message) {
    return new Promise(function executor(resolve, reject) {
      chrome.runtime.sendMessage(message, function onResponse(response) {
        const lastError = chrome.runtime.lastError;
        if (lastError) {
          reject(new Error(lastError.message));
          return;
        }

        if (!response) {
          reject(new Error("No response from extension background."));
          return;
        }

        if (!response.ok) {
          reject(new Error(response.error || "Unknown extension error."));
          return;
        }

        resolve(response.result);
      });
    });
  }

  function setBusy(nextBusy) {
    busy = nextBusy;
    render();
  }

  function formatDriveFile(file) {
    const when = file.createdTime ? new Date(file.createdTime) : null;
    return file.name + (when ? "  (" + when.toLocaleString() + ")" : "");
  }

  function renderDriveFiles() {
    driveFilesNode.innerHTML = "";

    if (driveFiles.length === 0) {
      const option = document.createElement("option");
      option.textContent = "No Drive backups found";
      option.disabled = true;
      driveFilesNode.appendChild(option);
      return;
    }

    driveFiles.forEach(function appendFile(file, index) {
      const option = document.createElement("option");
      option.value = file.id;
      option.textContent = formatDriveFile(file);
      if (index === 0) {
        option.selected = true;
      }
      driveFilesNode.appendChild(option);
    });
  }

  function render() {
    const wikiReady = Boolean(appState && appState.wikiTabOpen);
    const driveConfigured = Boolean(appState && appState.driveConfigured);
    const driveSupported = Boolean(appState && appState.driveSupported);
    const driveSignedIn = Boolean(appState && appState.driveSignedIn);
    const hasSelection = Boolean(driveFilesNode.value);
    const driveReady = driveConfigured && driveSupported && driveSignedIn;

    setStatus(wikiStatusNode, wikiReady ? "Wiki tab ready" : "Open runescape.wiki", wikiReady ? "ok" : "warn");
    wikiStatusNode.disabled = false;
    wikiStatusNode.dataset.clickable = wikiReady ? "false" : "true";

    if (!driveConfigured) {
      setStatus(driveStatusNode, "OAuth not configured", "warn");
      driveHelpNode.textContent = "Update config.js with your Google web-application OAuth client ID before using Drive backups.";
      driveHelpNode.classList.remove("hidden");
    } else if (!driveSupported) {
      setStatus(driveStatusNode, "Drive auth unsupported", "warn");
      driveHelpNode.textContent = "This browser does not expose the extension OAuth flow needed for Drive.";
      driveHelpNode.classList.remove("hidden");
    } else if (driveSignedIn) {
      setStatus(driveStatusNode, "Signed in", "ok");
      driveHelpNode.classList.add("hidden");
    } else {
      setStatus(driveStatusNode, "Signed out", "warn");
      driveHelpNode.textContent = "Sign in to Google Drive to access the app-specific backup folder.";
      driveHelpNode.classList.remove("hidden");
    }

    buttons.exportFile.disabled = busy || !wikiReady;
    buttons.importFile.disabled = busy || !wikiReady;
    buttons.driveSignIn.disabled = busy || !driveConfigured || !driveSupported || driveSignedIn;
    buttons.driveSignOut.disabled = busy || !driveConfigured || !driveSupported || !driveSignedIn;
    buttons.driveUpload.disabled = busy || !wikiReady || !driveReady;
    buttons.driveRefresh.disabled = busy || !driveReady;
    buttons.driveRestore.disabled = busy || !wikiReady || !driveReady || !hasSelection || driveFiles.length === 0;
    buttons.driveClean.disabled = busy || !driveReady || driveFiles.length <= 10;
    driveFilesNode.disabled = busy || !driveReady;
  }

  async function refreshState() {
    appState = await sendMessage({ type: "GET_APP_STATE" });
    render();
  }

  async function refreshDriveFiles() {
    const payload = await sendMessage({ type: "DRIVE_LIST" });
    driveFiles = payload.files || [];
    renderDriveFiles();
    render();
  }

  function triggerDownload(filename, text) {
    const blob = new Blob([text], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    chrome.downloads.download({
      url: url,
      filename: filename,
      saveAs: true
    }, function onDownload() {
      window.setTimeout(function revoke() {
        URL.revokeObjectURL(url);
      }, 2000);
    });
  }

  async function handleExportFile() {
    const payload = await sendMessage({ type: "CAPTURE_BACKUP" });
    triggerDownload(payload.filename, JSON.stringify(payload.backup, null, 2));
    setActivity("Exported backup to " + payload.filename + ".", false);
  }

  async function handleImportFile(file) {
    const text = await file.text();
    const backup = common.validateBackupEnvelope(JSON.parse(text));
    const result = await sendMessage({
      type: "RESTORE_BACKUP",
      backup: backup
    });
    showRestoreSuccess();
    setActivity("Restored " + result.appliedKeys + " keys from " + backup.createdAt + ".", false);
  }

  async function handleDriveUpload() {
    const payload = await sendMessage({ type: "DRIVE_UPLOAD" });
    setActivity("Uploaded " + payload.filename + " to Drive.", false);
    await refreshDriveFiles();
  }

  async function handleDriveRestore() {
    const fileId = driveFilesNode.value;
    if (!fileId) {
      throw new Error("Select a Drive backup first.");
    }

    const result = await sendMessage({
      type: "DRIVE_RESTORE",
      fileId: fileId
    });
    setActivity("Restored " + result.restoreResult.appliedKeys + " keys from Drive.", false);
  }

  async function handleDriveCleanup() {
    const result = await sendMessage({ type: "DRIVE_CLEANUP" });
    setActivity("Deleted " + result.deletedCount + " old Drive backups.", false);
    await refreshDriveFiles();
  }

  async function runAction(action, successRefresh) {
    setBusy(true);
    try {
      await action();
      await refreshState();
      if (successRefresh) {
        await successRefresh();
      }
    } catch (error) {
      setActivity(error.message || String(error), true);
    } finally {
      setBusy(false);
    }
  }

  buttons.exportFile.addEventListener("click", function onExport() {
    runAction(handleExportFile);
  });

  wikiStatusNode.addEventListener("click", function onWikiStatusClick() {
    if (!appState || appState.wikiTabOpen) {
      return;
    }

    chrome.tabs.create({
      url: "https://runescape.wiki/"
    });
    window.close();
  });

  buttons.importFile.addEventListener("click", function onImport() {
    fileInput.value = "";
    fileInput.click();
  });

  fileInput.addEventListener("change", function onFileChange(event) {
    const file = event.target.files && event.target.files[0];
    if (!file) {
      return;
    }

    runAction(function restoreFile() {
      return handleImportFile(file);
    });
  });

  buttons.driveSignIn.addEventListener("click", function onDriveSignIn() {
    runAction(async function signIn() {
      await sendMessage({ type: "DRIVE_SIGN_IN" });
      setActivity("Signed in to Google Drive.", false);
      await refreshDriveFiles();
    });
  });

  buttons.driveSignOut.addEventListener("click", function onDriveSignOut() {
    runAction(async function signOut() {
      await sendMessage({ type: "DRIVE_SIGN_OUT" });
      driveFiles = [];
      renderDriveFiles();
      setActivity("Signed out from Google Drive.", false);
    });
  });

  buttons.driveUpload.addEventListener("click", function onDriveUpload() {
    runAction(handleDriveUpload);
  });

  buttons.driveRefresh.addEventListener("click", function onDriveRefresh() {
    runAction(async function refresh() {
      await refreshDriveFiles();
      setActivity("Refreshed Drive backups.", false);
    });
  });

  buttons.driveRestore.addEventListener("click", function onDriveRestore() {
    runAction(handleDriveRestore);
  });

  buttons.driveClean.addEventListener("click", function onDriveClean() {
    runAction(handleDriveCleanup);
  });

  driveFilesNode.addEventListener("change", render);

  renderDriveFiles();
  runAction(async function initialLoad() {
    await refreshState();
    if (appState.driveConfigured && appState.driveSupported && appState.driveSignedIn) {
      await refreshDriveFiles();
    } else {
      setActivity("Ready.", false);
    }
  });
})();
