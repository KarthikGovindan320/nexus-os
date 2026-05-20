let mediaRecorder = null;
let chunks = [];

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (msg.type === "offscreen-start") {
    startRecording(msg.streamId);
    sendResponse({ ok: true });
  } else if (msg.type === "offscreen-stop") {
    stopRecording();
    sendResponse({ ok: true });
  }
  return true;
});

async function startRecording(streamId) {
  try {
    const stream = await navigator.mediaDevices.getUserMedia({
      audio: {
        mandatory: {
          chromeMediaSource: "tab",
          chromeMediaSourceId: streamId,
        },
      },
    });

    chunks = [];
    const mimeType = MediaRecorder.isTypeSupported("audio/webm;codecs=opus")
      ? "audio/webm;codecs=opus"
      : "audio/webm";

    mediaRecorder = new MediaRecorder(stream, { mimeType });

    mediaRecorder.ondataavailable = (e) => {
      if (e.data.size > 0) chunks.push(e.data);
    };

    mediaRecorder.onstop = async () => {
      const blob = new Blob(chunks, { type: mimeType });
      chunks = [];

      stream.getTracks().forEach((t) => t.stop());

      const reader = new FileReader();
      reader.onloadend = () => {
        const base64 = reader.result.split(",")[1];
        chrome.runtime.sendMessage({
          type: "offscreen-audio-ready",
          audioBase64: base64,
          mimeType,
        });
      };
      reader.readAsDataURL(blob);
    };

    mediaRecorder.start(1000);
  } catch (err) {
    console.error("Offscreen recording failed:", err);
  }
}

function stopRecording() {
  if (mediaRecorder && mediaRecorder.state !== "inactive") {
    mediaRecorder.stop();
  }
}
