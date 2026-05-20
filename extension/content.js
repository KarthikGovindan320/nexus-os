(() => {
  let knownAttendees = new Set();
  let activeSpeaker = null;
  let speakerStart = 0;
  let observer = null;

  function sendEvent(event) {
    chrome.runtime.sendMessage({ type: "meet-event", event }).catch(() => {});
  }

  function getAttendeeNames() {
    const names = new Set();
    // Participant tiles — each has a name label
    document.querySelectorAll('[data-self-name], [data-participant-id]').forEach((el) => {
      const nameEl = el.querySelector('[data-self-name]') || el;
      const name = nameEl.getAttribute('data-self-name') ||
                   nameEl.querySelector('.ZjFb7c')?.textContent?.trim() ||
                   nameEl.querySelector('[class*="name"]')?.textContent?.trim();
      if (name) names.add(name);
    });
    // Participant list panel
    document.querySelectorAll('[role="listitem"] .ZjFb7c, [role="listitem"] [data-self-name]').forEach((el) => {
      const name = el.getAttribute('data-self-name') || el.textContent?.trim();
      if (name) names.add(name);
    });
    // Fallback: name labels in the main grid
    document.querySelectorAll('.EY8ABd-OWXEXe-TAWMXe, .cS7aqe, .XEazBc .DVWBif').forEach((el) => {
      const name = el.textContent?.trim();
      if (name && name.length > 0 && name.length < 60) names.add(name);
    });
    return names;
  }

  function detectSpeaker() {
    // Google Meet highlights the active speaker with a blue/green border
    const speakingEl = document.querySelector('[data-participant-id].Gv1mTb-aTv5jf, .EPfOCf-LMgvRb-ZmdkE, [data-is-speaking="true"]');
    if (speakingEl) {
      const nameEl = speakingEl.querySelector('.ZjFb7c, [data-self-name], .XEazBc .DVWBif');
      return nameEl?.textContent?.trim() || nameEl?.getAttribute('data-self-name') || null;
    }
    // Fallback: look for the speaking indicator animation
    const indicators = document.querySelectorAll('.OwEaL-VJLmJe, .Gv1mTb-bj4pUb');
    for (const ind of indicators) {
      const parent = ind.closest('[data-participant-id]') || ind.closest('[data-requested-participant-id]');
      if (parent) {
        const nameEl = parent.querySelector('.ZjFb7c, [data-self-name]');
        if (nameEl) return nameEl.textContent?.trim() || nameEl.getAttribute('data-self-name');
      }
    }
    return null;
  }

  function readCaptions() {
    const captionContainer = document.querySelector('.a4cQT, [class*="caption"], .TBMuR');
    if (!captionContainer) return null;
    const speakerEl = captionContainer.querySelector('.zs7s8d, .KcIKyf, [class*="speaker"]');
    const textEl = captionContainer.querySelector('.iTTPOb, .bh44bd, [class*="text"]');
    if (textEl) {
      return {
        speaker: speakerEl?.textContent?.trim() || "Unknown",
        text: textEl.textContent?.trim() || "",
      };
    }
    return null;
  }

  function pollAttendees() {
    const current = getAttendeeNames();
    // Detect joins
    for (const name of current) {
      if (!knownAttendees.has(name)) {
        sendEvent({ type: "join", name });
      }
    }
    // Detect leaves
    for (const name of knownAttendees) {
      if (!current.has(name)) {
        sendEvent({ type: "leave", name });
      }
    }
    if (current.size !== knownAttendees.size || ![...current].every((n) => knownAttendees.has(n))) {
      sendEvent({ type: "attendees", list: [...current] });
    }
    knownAttendees = current;
  }

  function pollSpeaker() {
    const speaker = detectSpeaker();
    if (speaker !== activeSpeaker) {
      if (activeSpeaker) {
        sendEvent({ type: "speaking", name: activeSpeaker, startTime: speakerStart, endTime: Date.now() });
      }
      activeSpeaker = speaker;
      speakerStart = Date.now();
    }
  }

  function pollCaptions() {
    const caption = readCaptions();
    if (caption && caption.text) {
      sendEvent({ type: "caption", speaker: caption.speaker, text: caption.text });
    }
  }

  // Poll every 2 seconds for attendees, every 500ms for speaker
  setInterval(pollAttendees, 2000);
  setInterval(pollSpeaker, 500);
  setInterval(pollCaptions, 1000);

  // Also observe DOM mutations for faster detection
  observer = new MutationObserver(() => {
    pollAttendees();
    pollSpeaker();
  });

  function startObserving() {
    const target = document.querySelector('[data-meeting-title], .crqnQb, [jscontroller]') || document.body;
    observer.observe(target, { childList: true, subtree: true, attributes: true, attributeFilter: ["data-is-speaking", "class"] });
  }

  // Wait for Meet UI to load
  if (document.readyState === "complete") {
    startObserving();
    pollAttendees();
  } else {
    window.addEventListener("load", () => {
      startObserving();
      pollAttendees();
    });
  }

  // Initial attendee snapshot
  setTimeout(pollAttendees, 3000);
})();
