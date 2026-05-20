const $ = (id) => document.getElementById(id);

let timerInterval = null;
let eventPollInterval = null;

$("btn-record").addEventListener("click", () => {
  chrome.runtime.sendMessage({ type: "start-recording" }, (resp) => {
    if (chrome.runtime.lastError) {
      showError("Failed to start: " + chrome.runtime.lastError.message);
      return;
    }
  });
});

$("btn-stop").addEventListener("click", () => {
  chrome.runtime.sendMessage({ type: "stop-recording" });
});

chrome.runtime.onMessage.addListener((msg) => {
  if (msg.type === "recording-status") {
    switch (msg.status) {
      case "recording":
        setRecordingUI(true);
        break;
      case "stopping":
        setStatus("stopping", "Saving files...");
        setRecordingUI(false);
        break;
      case "done":
        setStatus("done", "Files downloaded!");
        $("hint-ready").style.display = "none";
        $("hint-done").style.display = "block";
        break;
      case "error":
        setStatus("error", "Error");
        showError(msg.error || "Unknown error");
        setRecordingUI(false);
        break;
    }
  }
});

// Check current state when popup opens
chrome.runtime.sendMessage({ type: "get-status" }, (resp) => {
  if (chrome.runtime.lastError) return;
  if (resp && resp.recording) {
    setRecordingUI(true, resp.startTime);
    $("event-count").textContent = `${resp.metadataCount} events captured`;
  }
});

function setRecordingUI(isRecording, startTime) {
  $("btn-record").disabled = isRecording;
  $("btn-stop").disabled = !isRecording;

  if (isRecording) {
    setStatus("recording", "Recording...");
    $("hint-ready").style.display = "none";
    $("hint-done").style.display = "none";
    hideError();

    const start = startTime || Date.now();
    clearInterval(timerInterval);
    timerInterval = setInterval(() => {
      const elapsed = Math.floor((Date.now() - start) / 1000);
      const m = String(Math.floor(elapsed / 60)).padStart(2, "0");
      const s = String(elapsed % 60).padStart(2, "0");
      $("timer").textContent = `${m}:${s}`;
    }, 500);

    clearInterval(eventPollInterval);
    eventPollInterval = setInterval(() => {
      chrome.runtime.sendMessage({ type: "get-status" }, (resp) => {
        if (resp) $("event-count").textContent = `${resp.metadataCount} events captured`;
      });
    }, 2000);
  } else {
    clearInterval(timerInterval);
    clearInterval(eventPollInterval);
    $("timer").textContent = "";
  }
}

function setStatus(state, text) {
  $("status-dot").className = "status-dot " + state;
  $("status-text").textContent = text;
}

function showError(msg) {
  $("error-section").style.display = "block";
  $("error-msg").textContent = msg;
}

function hideError() {
  $("error-section").style.display = "none";
}
