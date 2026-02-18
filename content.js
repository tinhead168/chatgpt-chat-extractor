// content.js - v1.0.7.5
(() => {
  if (window.__CHATGPT_EXTRACTOR_CTX_1075__) return;
  window.__CHATGPT_EXTRACTOR_CTX_1075__ = true;

  function stripEmoji(str) {
    if (!str) return "";
    str = str.replace(/(?:[#*0-9]\uFE0F?\u20E3)/g, "");
    str = str.replace(/\uD83C[\uDDE6-\uDDFF]\uD83C[\uDDE6-\uDDFF]/g, "");
    str = str.replace(/[\u200D\uFE0F\u20E3]/g, "");
    str = str.replace(/[\uD800-\uDBFF][\uDC00-\uDFFF]/g, "");
    str = str.replace(/[\u2600-\u27BF]/g, "");
    return str;
  }

  function sanitizeFilename(name) {
    let s = (name || "").toString();
    s = stripEmoji(s);
    s = s.replace(/[<>:"/\\|?*\u0000-\u001F]/g, " ");
    s = s.replace(/\s+/g, " ").trim();
    if (!s) s = "ChatGPT_Chat";
    if (s.length > 80) s = s.slice(0, 80).trim();
    s = s.replace(/ /g, "_");
    s = s.replace(/[\uD800-\uDFFF]/g, "");
    return s;
  }

  function stamp() {
    const d = new Date();
    const pad = (n) => String(n).padStart(2, "0");
    return (
      d.getFullYear() +
      pad(d.getMonth() + 1) +
      pad(d.getDate()) +
      "_" +
      pad(d.getHours()) +
      pad(d.getMinutes()) +
      pad(d.getSeconds())
    );
  }

  function visible(el) {
    if (!el) return false;
    const s = getComputedStyle(el);
    if (!s) return false;
    if (s.display === "none" || s.visibility === "hidden" || s.opacity === "0") {
      return false;
    }
    const r = el.getBoundingClientRect();
    return r.width > 0 && r.height > 0;
  }

  function dedupeElements(arr) {
    const seen = new Set();
    const out = [];
    for (const el of arr) {
      const key = (el.outerHTML || "").slice(0, 256);
      if (!seen.has(key)) {
        seen.add(key);
        out.push(el);
      }
    }
    return out;
  }

  function isCodexTaskPage() {
    try {
      const host = location.hostname || "";
      const path = location.pathname || "";
      return /chatgpt\.com$/i.test(host) && path.startsWith("/codex/tasks/");
    } catch (e) {
      return false;
    }
  }

  function getTitle() {
    const tries = [
      () => document.querySelector('[data-testid="conversation-title"]')?.textContent?.trim(),
      () => document.querySelector("header h1, main h1")?.textContent?.trim(),
      () => (document.title || "").replace(/\s*[-|]\s*ChatGPT.*$/i, "").trim()
    ];
    for (const fn of tries) {
      try {
        const t = fn();
        if (t && !/^New chat$/i.test(t)) return t;
      } catch (e) {}
    }
    return "ChatGPT Chat";
  }

  function findCodexElements() {
    const main = document.querySelector("main") || document.body;
    let nodes = Array.from(main.querySelectorAll(
      ["article", "section", "[data-testid*='task']", "[class*='prose']", "[class*='markdown']", ".wham-task-turn-grouping"].join(",")
    )).filter(visible);

    if (!nodes.length) {
      nodes = Array.from(main.querySelectorAll("h1,h2,h3,h4,p,li,pre,code,blockquote")).filter(visible);
    }
    if (!nodes.length) nodes = [main];
    return { els: dedupeElements(nodes), method: "codex_task" };
  }

  function findChatElements() {
    let els = Array.from(document.querySelectorAll("[data-message-author-role]")).filter(visible);
    if (els.length) {
      els = els.filter(el => !el.parentElement || !el.parentElement.closest("[data-message-author-role]"));
      return { els, method: "role_attr" };
    }

    let c = Array.from(document.querySelectorAll(".conversation-turn, [data-testid*='conversation-turn']")).filter(visible);
    if (c.length) return { els: dedupeElements(c), method: "conversation_turn" };

    let m = Array.from(document.querySelectorAll("main .markdown, main .prose, main article")).filter(visible);
    if (m.length) return { els: dedupeElements(m), method: "markdown_prose" };

    let any = Array.from(document.querySelectorAll("main div, main p")).filter(visible).filter((el) => {
      const t = (el.innerText || "").trim();
      return t.length > 30 && t.length < 15000 && !/^(New chat|View plans|Search chats)\s*$/i.test(t);
    });
    return { els: dedupeElements(any), method: "aggressive_text" };
  }

  function findMessageElements() {
    if (isCodexTaskPage()) return findCodexElements();
    return findChatElements();
  }

  function extractFromElement(el) {
    let role = el.getAttribute("data-message-author-role") || "assistant";
    const className = (el.className || "").toString().toLowerCase();
    if (role === "assistant" && className.includes("user")) role = "user";

    let scope = el.querySelector(".whitespace-pre-wrap, [class*='message-content'], [class*='markdown'], [class*='prose'], [data-testid*='content'], article") || el;

    const text = (scope.innerText || "").replace(/\u00A0/g, " ").replace(/Copy code/g, "").trim();
    const html = scope.innerHTML || "";
    const attachments = Array.from(scope.querySelectorAll("img[src]"))
      .filter((im) => !(im.src || "").startsWith("data:"))
      .map((im) => ({ src: im.src, alt: im.alt || "" }));
    const codeBlocks = Array.from(scope.querySelectorAll("pre, code")).map((cb) => cb.textContent || "");

    return { role, text, html, attachments, codeBlocks };
  }

  function buildPayload() {
    const { els, method } = findMessageElements();
    const messages = [];
    els.forEach((el) => {
      const m = extractFromElement(el);
      if (m.text || (m.attachments && m.attachments.length)) messages.push(m);
    });

    const title = getTitle();
    const filename = `${sanitizeFilename(title)}_${stamp()}.json`;
    const payload = {
      app: "ChatGPT",
      exported_at: new Date().toISOString(),
      source_url: location.href,
      title,
      selection_method: method,
      total_messages: messages.length,
      messages
    };
    return { filename, jsonString: JSON.stringify(payload, null, 2) };
  }

  chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
    if (!msg || msg.type !== "EXTRACT_CHATGPT_CHAT") return;
    try {
      const { filename, jsonString } = buildPayload();
      sendResponse({ ok: true, filename, jsonString });
    } catch (e) {
      console.error("Extractor buildPayload error:", e);
      sendResponse({ ok: false, error: String(e && e.message ? e.message : e) });
    }
    return true;
  });
})();