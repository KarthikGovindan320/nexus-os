let recording = false;
let metadata = [];
let recordingStartTime = 0;

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (msg.type === "start-recording") {
    startRecording();
    sendResponse({ ok: true });
  } else if (msg.type === "stop-recording") {
    stopRecording();
    sendResponse({ ok: true });
  } else if (msg.type === "get-status") {
    sendResponse({ recording, startTime: recordingStartTime, metadataCount: metadata.length });
  } else if (msg.type === "meet-event") {
    if (recording) {
      metadata.push({ ...msg.event, timestamp: Date.now() - recordingStartTime });
    }
    sendResponse({ ok: true });
  } else if (msg.type === "offscreen-audio-ready") {
    handleAudioReady(msg.audioBase64, msg.mimeType);
    sendResponse({ ok: true });
  }
  return true;
});

async function ensureOffscreenDocument() {
  const existing = await chrome.offscreen.hasDocument();
  if (!existing) {
    await chrome.offscreen.createDocument({
      url: "offscreen.html",
      reasons: ["USER_MEDIA"],
      justification: "MediaRecorder needs a document context to record tab audio",
    });
  }
}

async function startRecording() {
  try {
    const tab = await getCurrentMeetTab();
    if (!tab) {
      broadcastStatus("error", "No Google Meet tab found. Open a Meet first.");
      return;
    }

    const streamId = await chrome.tabCapture.getMediaStreamId({ targetTabId: tab.id });
    await ensureOffscreenDocument();

    metadata = [];
    recordingStartTime = Date.now();
    recording = true;

    chrome.runtime.sendMessage({ type: "offscreen-start", streamId });
    updateBadge("REC");
    broadcastStatus("recording");
  } catch (err) {
    console.error("Failed to start recording:", err);
    recording = false;
    broadcastStatus("error", err.message);
  }
}

function stopRecording() {
  recording = false;
  chrome.runtime.sendMessage({ type: "offscreen-stop" });
  updateBadge("");
  broadcastStatus("stopping");
}

function handleAudioReady(audioBase64, mimeType) {
  const timestamp = new Date().toISOString().replace(/[:.]/g, "-").slice(0, 19);

  // Download audio file
  const audioDataUrl = `data:${mimeType || "audio/webm"};base64,${audioBase64}`;
  chrome.downloads.download({
    url: audioDataUrl,
    filename: `nexus-recording-${timestamp}.webm`,
    saveAs: true,
  });

  // Download metadata file
  const metaBlob = JSON.stringify(metadata, null, 2);
  const metaDataUrl = "data:application/json;base64," + btoa(unescape(encodeURIComponent(metaBlob)));
  chrome.downloads.download({
    url: metaDataUrl,
    filename: `nexus-metadata-${timestamp}.json`,
    saveAs: false,
  });

  metadata = [];
  broadcastStatus("done");
}

async function getCurrentMeetTab() {
  const tabs = await chrome.tabs.query({ active: true, currentWindow: true, url: "https://meet.google.com/*" });
  return tabs[0] || null;
}

function updateBadge(text) {
  chrome.action.setBadgeText({ text });
  chrome.action.setBadgeBackgroundColor({ color: text === "REC" ? "#e53e3e" : "#333" });
}

function broadcastStatus(status, error) {
  chrome.runtime.sendMessage({ type: "recording-status", status, error }).catch(() => {});
}
