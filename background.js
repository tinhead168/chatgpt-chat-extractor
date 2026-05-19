// background.js v1.0.9.0
async function setBadge(text, color) {
  try { 
    await chrome.action.setBadgeText({ text });
    if (color) await chrome.action.setBadgeBackgroundColor({ color }); 
  } catch (e) { console.error(e); }
}

chrome.action.onClicked.addListener(async (tab) => {
  try {
    if (!tab || !tab.id || !tab.url) return;
    
    const ok = /^https:\/\/(chatgpt\.com)\b/.test(tab.url);
    if (!ok) { await setBadge("NA", "#777"); return; }

    await setBadge("RUN", "#0b82f0");

    await chrome.scripting.executeScript({ 
      target: { tabId: tab.id }, 
      files: ["content.js"] 
    });

    const response = await new Promise((resolve, reject) => {
      let done = false; 
      const timer = setTimeout(() => !done && reject(new Error("timeout")), 25000);
      
      chrome.tabs.sendMessage(tab.id, { type: "EXTRACT_CHATGPT_CHAT" }, (resp) => {
        done = true; 
        clearTimeout(timer);
        const err = chrome.runtime.lastError; 
        if (err) reject(err); 
        else resolve(resp);
      });
    });

    if (!response || !response.ok) throw new Error(response && response.error || "Unknown error");
    
    const { filename, jsonString } = response;
    // Note: URL.createObjectURL is not available in MV3 service workers.
    // data: URI is the correct approach here; practical limit ~2MB JSON before encoding.
    const url = "data:application/json;charset=utf-8," + encodeURIComponent(jsonString);

    await chrome.downloads.download({ 
      url, 
      filename: filename || "chatgpt_chat.json", 
      conflictAction: "uniquify", 
      saveAs: false 
    });

    await setBadge("OK", "#11a36a"); 
    setTimeout(() => chrome.action.setBadgeText({ text: "" }), 1200);

  } catch (err) {
    console.error("ChatGPT Chat Extractor error:", err);
    await setBadge("ERR", "#c0392b"); 
    setTimeout(() => chrome.action.setBadgeText({ text: "" }), 2000);
  }
});
