// content.js - v1.0.9.2
(() => {
  if (window.__CHATGPT_EXTRACTOR_CTX_1092__) return;
  window.__CHATGPT_EXTRACTOR_CTX_1092__ = true;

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
    if (s.display === "none" || s.visibility === "hidden" || s.opacity === "0") return false;
    const r = el.getBoundingClientRect();
    return r.width > 0 && r.height > 0;
  }

  function sleep(ms) {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }

  async function waitFor(fn, timeout = 4000, interval = 80) {
    const start = Date.now();
    while (Date.now() - start < timeout) {
      try {
        const value = fn();
        if (value) return value;
      } catch (e) {}
      await sleep(interval);
    }
    return null;
  }

  function normalizeText(text) {
    return (text || "")
      .replace(/\r/g, "")
      .replace(/\u00A0/g, " ")
      .replace(/[ \t]+\n/g, "\n")
      .replace(/\n{3,}/g, "\n\n")
      .trim();
  }

  function isCodexTaskPage() {
    try {
      return /chatgpt\.com$/i.test(location.hostname) && /^\/codex\/(cloud\/)?tasks\//i.test(location.pathname);
    } catch (e) {
      return false;
    }
  }

  function getTitle() {
    const tries = [
      () => document.querySelector('[data-testid="conversation-title"]')?.textContent?.trim(),
      () => document.querySelector("header h1, main h1")?.textContent?.trim(),
      () => (document.title || "").replace(/\s*[-|]\s*ChatGPT.*$/i, "").trim(),
    ];
    for (const fn of tries) {
      try {
        const t = fn();
        if (t && !/^New chat$/i.test(t)) return t;
      } catch (e) {}
    }
    return "ChatGPT Chat";
  }

  function getBodyText() {
    return normalizeText(document.body.innerText || "");
  }

  function findExactButtons(regex) {
    return Array.from(document.querySelectorAll("button, [role='tab'], a"))
      .filter(visible)
      .filter((el) => regex.test((el.innerText || el.textContent || "").trim()));
  }

  function getButtonByExactText(text) {
    return findExactButtons(new RegExp(`^${text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}$`, "i"))[0] || null;
  }

  async function clickButtonAndWait(button, waitPredicate) {
    if (!button) return false;
    const before = getBodyText();
    button.click();
    await sleep(50);
    const done = await waitFor(() => {
      if (waitPredicate && waitPredicate()) return true;
      return getBodyText() !== before;
    }, 5000, 100);
    await sleep(120);
    return !!done;
  }

  function parseRepo(lines) {
    const NAV = new Set(["Conversation", "Diff", "Logs", "Copy"]);
    const isRepo = (s) => s && /^[a-z0-9][a-z0-9-]*[a-z0-9]$/i.test(s) && s.includes("-") && !NAV.has(s) && !/^Version \d+$/i.test(s);
    for (let i = 1; i < Math.min(lines.length, 12); i++) {
      const candidate = lines[i].trim();
      if (NAV.has(candidate)) break;
      if (isRepo(candidate)) return candidate;
    }
    return (lines[1] || "").trim() || null;
  }

  function countWorkedFor(text) {
    return (text.match(/Worked for \d+m \d+s/g) || []).length;
  }

  function splitTurnFromText(text) {
    const lines = normalizeText(text).split("\n");
    const workedIdx = lines.findIndex((l) => /^Worked for \d+m \d+s$/i.test(l.trim()));
    if (workedIdx === -1) return null;
    let promptEnd = workedIdx;
    while (promptEnd > 0 && lines[promptEnd - 1].trim() === "Copy") promptEnd--;
    const prompt = normalizeText(lines.slice(0, promptEnd).join("\n"));
    const duration = lines[workedIdx].trim();
    const response = normalizeText(lines.slice(workedIdx + 1).join("\n"));
    return {
      prompt: prompt || null,
      duration: duration || null,
      response: response || null,
      raw: normalizeText(text),
    };
  }

  function getCodexConversationRoot() {
    const userBubbles = Array.from(
      document.querySelectorAll("div.self-end.bg-token-bg-tertiary, div[class*='self-end'][class*='bg-token-bg-tertiary']")
    ).filter(visible);
    if (!userBubbles.length) return null;

    const byAncestor = new Map();
    for (const bubble of userBubbles) {
      let node = bubble;
      for (let i = 0; i < 8 && node; i++, node = node.parentElement) {
        const text = normalizeText(node?.innerText || "");
        if (!text) continue;
        if (/Worked for \d+m \d+s/i.test(text) && /Summary/i.test(text)) {
          byAncestor.set(node, (byAncestor.get(node) || 0) + 1);
        }
      }
    }
    const ranked = Array.from(byAncestor.entries()).sort((a, b) => b[1] - a[1]);
    return ranked[0]?.[0] || null;
  }

  function parseConversationFromStructuredCodexDom() {
    const root = getCodexConversationRoot();
    if (!root) return null;

    const users = Array.from(
      root.querySelectorAll("div.self-end.bg-token-bg-tertiary, div[class*='self-end'][class*='bg-token-bg-tertiary']")
    ).filter(visible);
    const assistants = Array.from(
      root.querySelectorAll("div[class*='markdown'][class*='prose'], div[class*='p-0!'][class*='markdown']")
    ).filter(visible);

    const candidates = [...users, ...assistants].sort((a, b) => {
      const pos = a.compareDocumentPosition(b);
      if (pos & Node.DOCUMENT_POSITION_PRECEDING) return 1;
      if (pos & Node.DOCUMENT_POSITION_FOLLOWING) return -1;
      return 0;
    });

    const messages = [];
    for (const el of candidates) {
      const cls = (el.className || "").toString();
      const text = normalizeText(el.innerText || "");
      if (!text) continue;

      if (/self-end/.test(cls) && /bg-token-bg-tertiary/.test(cls)) {
        const promptText = normalizeText(
          el.querySelector(".px-4.text-sm.break-words.whitespace-pre-wrap")?.innerText ||
          el.querySelector("[role='button']")?.innerText ||
          text
        );
        if (promptText) messages.push({ role: "user", text: promptText });
        continue;
      }

      if (/markdown/.test(cls) || /prose/.test(cls) || /p-0!/.test(cls)) {
        let duration = null;
        const block = el.closest("div.flex.flex-col.gap-4") || el.parentElement;
        const btns = Array.from((block || document).querySelectorAll("button"));
        for (const btn of btns) {
          const dt = normalizeText(btn.innerText || "");
          if (/^Worked for \d+m \d+s$/i.test(dt)) {
            duration = dt;
            break;
          }
        }
        messages.push({ role: "assistant", text, duration });
      }
    }

    const userCount = messages.filter((m) => m.role === "user").length;
    const assistantCount = messages.filter((m) => m.role === "assistant").length;
    const turnCount = Math.min(userCount, assistantCount);
    if (!messages.length) return null;

    return {
      source: "structured_codex_dom",
      turn_count: turnCount,
      prompt: turnCount === 1 ? messages.find((m) => m.role === "user")?.text || null : null,
      duration: turnCount === 1 ? messages.find((m) => m.role === "assistant")?.duration || null : null,
      total_messages: messages.length,
      messages,
      raw_conversation: normalizeText(root.innerText || ""),
    };
  }

  function findTurnContainers() {
    const root = getCodexConversationRoot() || document.body;
    const all = Array.from(root.querySelectorAll("*")).filter(visible);
    const candidates = [];
    for (const el of all) {
      const text = normalizeText(el.innerText || "");
      if (!text) continue;
      const workedMatches = text.match(/Worked for \d+m \d+s/g) || [];
      if (workedMatches.length !== 1) continue;
      if (text.length < 120 || text.length > 50000) continue;
      if (!(/\bCopy\b/.test(text) || /\bSummary\b/.test(text) || /\bConfirmed[:]?\b/.test(text) || /\bFiles \(\d+\)\b/.test(text))) continue;
      candidates.push(el);
    }
    candidates.sort((a, b) => {
      const pos = a.compareDocumentPosition(b);
      if (pos & Node.DOCUMENT_POSITION_PRECEDING) return 1;
      if (pos & Node.DOCUMENT_POSITION_FOLLOWING) return -1;
      return 0;
    });

    const accepted = [];
    for (const el of candidates) {
      if (accepted.some((other) => other.contains(el))) continue;
      accepted.push(el);
    }

    const unique = [];
    const seen = new Set();
    for (const el of accepted) {
      const text = normalizeText(el.innerText || "");
      const key = text.slice(0, 1000);
      if (seen.has(key)) continue;
      seen.add(key);
      unique.push(text);
    }
    return unique;
  }

  function parseConversationFromDomOrBody() {
    const structured = parseConversationFromStructuredCodexDom();
    if (structured && structured.total_messages > 0) return structured;

    const root = getCodexConversationRoot() || document.body;
    const contentText = normalizeText(root.innerText || "");
    const containerTexts = findTurnContainers();
    if (containerTexts.length > 0) {
      const turns = containerTexts.map(splitTurnFromText).filter(Boolean);
      if (turns.length > 0) {
        const messages = [];
        for (const turn of turns) {
          if (turn.prompt) messages.push({ role: "user", text: turn.prompt });
          if (turn.response || turn.duration) {
            messages.push({ role: "assistant", text: turn.response || "", duration: turn.duration || null });
          }
        }
        return {
          source: "dom_turn_container",
          turn_count: turns.length,
          prompt: turns.length === 1 ? turns[0].prompt : null,
          duration: turns.length === 1 ? turns[0].duration : null,
          total_messages: messages.length,
          messages,
          raw_conversation: contentText,
        };
      }
    }

    const workedMatches = [...contentText.matchAll(/Worked for \d+m \d+s/g)];
    if (workedMatches.length > 0) {
      const firstWorked = workedMatches[0];
      const before = contentText.slice(0, firstWorked.index).replace(/\n?Copy\s*$/i, "").trim();
      const after = contentText.slice(firstWorked.index + firstWorked[0].length).trim();
      const messages = [];
      if (before) messages.push({ role: "user", text: before });
      if (after) {
        const assistant = { role: "assistant", text: after, duration: firstWorked[0] || null };
        if (workedMatches.length > 1) assistant.note = "multi_turn_fallback_concat";
        messages.push(assistant);
      }
      return {
        source: "body_worked_for_fallback",
        turn_count: workedMatches.length,
        prompt: workedMatches.length === 1 ? before || null : null,
        duration: workedMatches.length === 1 ? firstWorked[0] : null,
        total_messages: messages.length,
        messages,
        raw_conversation: contentText,
      };
    }

    return {
      source: "body_raw_only",
      turn_count: 0,
      prompt: null,
      duration: null,
      total_messages: 0,
      messages: [],
      raw_conversation: contentText || null,
    };
  }

  async function ensureConversationTab() {
    const structured = parseConversationFromStructuredCodexDom();
    if (structured && structured.total_messages > 0) return true;
    const button = Array.from(document.querySelectorAll("button, [role='tab']")).find((el) =>
      /conversation/i.test((el.getAttribute("aria-label") || "") + " " + (el.innerText || el.textContent || ""))
    );
    if (!button) return false;
    await clickButtonAndWait(button, () => {
      const parsed = parseConversationFromStructuredCodexDom();
      return !!(parsed && parsed.total_messages > 0);
    });
    const parsed = parseConversationFromStructuredCodexDom();
    return !!(parsed && parsed.total_messages > 0);
  }

  async function extractAllVersionsIfPresent() {
    const versionButtons = findExactButtons(/^Version \d+$/i);
    if (versionButtons.length === 0) return null;

    const versions = [];
    const seenLabels = new Set();
    for (const btn of versionButtons) {
      const label = (btn.innerText || btn.textContent || "").trim();
      if (!label || seenLabels.has(label)) continue;
      seenLabels.add(label);
      await clickButtonAndWait(btn, () => true);
      const parsed = parseConversationFromDomOrBody();
      versions.push({
        label,
        turn_count: parsed.turn_count,
        prompt: parsed.prompt,
        duration: parsed.duration,
        total_messages: parsed.total_messages,
        messages: parsed.messages,
        raw_conversation: parsed.raw_conversation,
      });
    }

    const activeVersion = versions[0]?.label || null;
    const sharedPrompt = versions[0]?.messages?.find((m) => m.role === "user")?.text || versions[0]?.prompt || null;

    return { versions, active_version: activeVersion, shared_prompt: sharedPrompt };
  }

  async function buildCodexPayload() {
    await ensureConversationTab();

    const title = getTitle();
    const bodyText = getBodyText();
    const lines = bodyText.split("\n");
    const repo = parseRepo(lines);

    // Extract receipt summary: text between "Summary" and "Diff" after "Worked for"
    let receipt_summary = null;
    const workedForIdx = bodyText.indexOf('Worked for ');
    if (workedForIdx > -1) {
      const summaryMarker = '\nSummary\n\n';
      const summaryStart = bodyText.indexOf(summaryMarker, workedForIdx);
      const diffMarker = '\nDiff\n';
      const diffIdx = bodyText.indexOf(diffMarker, workedForIdx);
      if (summaryStart > -1) {
        const contentStart = summaryStart + summaryMarker.length;
        const contentEnd = diffIdx > summaryStart ? diffIdx : bodyText.length;
        const raw = bodyText.slice(contentStart, contentEnd).trim();
        if (raw) receipt_summary = raw;
      }
    }

    const versionData = await extractAllVersionsIfPresent();
    let conversation = parseConversationFromDomOrBody();

    if (versionData && versionData.versions.length > 0) {
      const active = versionData.versions.find((v) => v.label === versionData.active_version) || versionData.versions[0];
      return {
        app: "Codex",
        exported_at: new Date().toISOString(),
        source_url: location.href,
        title,
        repo: repo || null,
        receipt_summary,
        selection_method: "codex_dom_navigation",
        active_tab: "Conversation",
        turn_count: active?.turn_count || 0,
        prompt: active?.prompt || null,
        duration: active?.duration || null,
        total_messages: active?.total_messages || 0,
        messages: active?.messages || [],
        versions: versionData.versions,
        active_version: versionData.active_version,
        raw_conversation: active?.raw_conversation || null,
      };
    }

    return {
      app: "Codex",
      exported_at: new Date().toISOString(),
      source_url: location.href,
      title,
      repo: repo || null,
      receipt_summary,
      selection_method: conversation.source === "structured_codex_dom" ? "codex_structured_dom" : (conversation.source === "dom_turn_container" ? "codex_dom_turn_container" : "codex_body_fallback"),
      active_tab: "Conversation",
      turn_count: conversation.turn_count,
      prompt: conversation.prompt,
      duration: conversation.duration,
      total_messages: conversation.total_messages,
      messages: conversation.messages,
      raw_conversation: conversation.raw_conversation || null,
    };
  }

  function dedupeElements(arr) {
    const seen = new Set();
    const out = [];
    for (const el of arr) {
      const key = (el.outerHTML || "").slice(0, 256);
      if (!seen.has(key)) { seen.add(key); out.push(el); }
    }
    return out;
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
    let any = Array.from(document.querySelectorAll("main div, main p")).filter(visible).filter(el => {
      const t = (el.innerText || "").trim();
      return t.length > 30 && t.length < 15000 && !/^(New chat|View plans|Search chats)\s*$/i.test(t);
    });
    return { els: dedupeElements(any), method: "aggressive_text" };
  }

  function extractFromChatElement(el) {
    let role = el.getAttribute("data-message-author-role") || "assistant";
    const className = (el.className || "").toString().toLowerCase();
    if (role === "assistant" && className.includes("user")) role = "user";
    let scope = el.querySelector(
      ".whitespace-pre-wrap, [class*='message-content'], [class*='markdown'], [class*='prose'], [data-testid*='content'], article"
    ) || el;
    const text = (scope.innerText || "").replace(/\u00A0/g, " ").replace(/Copy code/g, "").trim();
    const html = scope.innerHTML || "";
    const attachments = Array.from(scope.querySelectorAll("img[src]"))
      .filter(im => !(im.src || "").startsWith("data:"))
      .map(im => ({ src: im.src, alt: im.alt || "" }));
    const codeBlocks = Array.from(scope.querySelectorAll("pre code"))
      .map(cb => (cb.textContent || "").trim())
      .filter(Boolean);
    return { role, text, html, attachments, codeBlocks };
  }

  function buildChatPayload() {
    const { els, method } = findChatElements();
    const messages = [];
    els.forEach(el => {
      const m = extractFromChatElement(el);
      if (m.text || (m.attachments && m.attachments.length)) messages.push(m);
    });
    const title = getTitle();
    return {
      app: "ChatGPT",
      exported_at: new Date().toISOString(),
      source_url: location.href,
      title,
      selection_method: method,
      total_messages: messages.length,
      messages
    };
  }

  async function buildPayload() {
    const payload = isCodexTaskPage() ? await buildCodexPayload() : buildChatPayload();
    const title = payload.title || "export";
    const filename = `${sanitizeFilename(title)}_${stamp()}.json`;
    return { filename, jsonString: JSON.stringify(payload, null, 2) };
  }

  chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
    if (!msg || msg.type !== "EXTRACT_CHATGPT_CHAT") return;
    (async () => {
      try {
        const { filename, jsonString } = await buildPayload();
        sendResponse({ ok: true, filename, jsonString });
      } catch (e) {
        console.error("Extractor buildPayload error:", e);
        sendResponse({ ok: false, error: String(e && e.message ? e.message : e) });
      }
    })();
    return true;
  });
})();
