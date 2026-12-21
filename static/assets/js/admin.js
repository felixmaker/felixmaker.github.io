/* Felix 668 — GitHub Token Admin Mode & Client-Side AES-GCM Encrypted Blocks */
(function () {
  "use strict";

  const AUTH_KEY = "felix668_gh_auth_v1";
  const REPO = window.__FELIX_REPO__ || {
    owner: "felixmaker",
    repo: "felixmaker.github.io",
    branch: "main",
    author: "小学生菲利克斯",
    avatar: "/images/avatar.png",
  };
  const API_BASE = `https://api.github.com/repos/${REPO.owner}/${REPO.repo}`;
  const ACTIONS_URL = `https://github.com/${REPO.owner}/${REPO.repo}/actions`;

  // ---------- Helpers ----------
  function toast(msg, ms = 2800) {
    let container = document.getElementById("toast-container");
    if (!container) {
      container = document.createElement("div");
      container.id = "toast-container";
      container.className = "toast-container";
      document.body.appendChild(container);
    }
    const el = document.createElement("div");
    el.className = "toast-msg";
    el.textContent = msg;
    container.appendChild(el);
    requestAnimationFrame(() => el.classList.add("show"));
    setTimeout(() => {
      el.classList.remove("show");
      setTimeout(() => el.remove(), 240);
    }, ms);
  }

  function esc(s) {
    return String(s || "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function getAuth() {
    try {
      const raw = localStorage.getItem(AUTH_KEY);
      return raw ? JSON.parse(raw) : null;
    } catch {
      return null;
    }
  }

  function setAuth(data) {
    if (data) {
      localStorage.setItem(AUTH_KEY, JSON.stringify(data));
      document.body.classList.add("is-admin");
      const label = document.getElementById("admin-user-label");
      if (label) label.textContent = data.login || "已登录";
    } else {
      localStorage.removeItem(AUTH_KEY);
      document.body.classList.remove("is-admin");
    }
  }

  function utf8ToB64(str) {
    const bytes = new TextEncoder().encode(str);
    let bin = "";
    for (let i = 0; i < bytes.length; i += 0x8000) {
      bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
    }
    return btoa(bin);
  }

  function b64ToUtf8(b64) {
    const clean = (b64 || "").replace(/\s/g, "");
    const bin = atob(clean);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return new TextDecoder().decode(bytes);
  }

  function bufToB64(buf) {
    const bytes = new Uint8Array(buf);
    let bin = "";
    for (let i = 0; i < bytes.length; i += 0x8000) {
      bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
    }
    return btoa(bin);
  }

  function b64ToBuf(b64) {
    const bin = atob(b64);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return bytes;
  }

  function nowIsoCN() {
    const d = new Date(Date.now() + 8 * 3600 * 1000);
    return d.toISOString().slice(0, 19) + "+08:00";
  }

  function formatDisplayDate(d = new Date()) {
    const months = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
    const day = d.getDate();
    const suf = (day % 10 === 1 && day !== 11) ? "st" : (day % 10 === 2 && day !== 12) ? "nd" : (day % 10 === 3 && day !== 13) ? "rd" : "th";
    let h = d.getHours();
    const ampm = h >= 12 ? "pm" : "am";
    h = h % 12 || 12;
    const min = String(d.getMinutes()).padStart(2, "0");
    return `${months[d.getMonth()]} ${day}${suf}, ${d.getFullYear()} at ${String(h).padStart(2, "0")}:${min} ${ampm}`;
  }

  function textToHtml(text) {
    // Convert plain text with optional Markdown images/links to clean HTML
    const lines = String(text || "").split(/\n+/);
    return lines
      .map((line) => {
        let s = esc(line);
        s = s.replace(/!\[([^\]]*)\]\(([^)]+)\)/g, '<img src="$2" alt="$1" loading="lazy">');
        s = s.replace(/\[([^\]]+)\]\((https?:\/\/[^)]+)\)/g, '<a href="$2" target="_blank" rel="noopener noreferrer">$1</a>');
        return `<p>${s}</p>`;
      })
      .join("");
  }

  // ---------- GitHub Contents API ----------
  async function ghRequest(url, opts = {}) {
    const auth = getAuth();
    if (!auth || !auth.token) throw new Error("请先登录 GitHub Token");
    const headers = Object.assign(
      {
        Authorization: `Bearer ${auth.token}`,
        Accept: "application/vnd.github+json",
      },
      opts.headers || {}
    );
    const res = await fetch(url, Object.assign({}, opts, { headers }));
    if (!res.ok) {
      let msg = `GitHub API 错误 (${res.status})`;
      try {
        const j = await res.json();
        if (j && j.message) msg += `: ${j.message}`;
      } catch { /* ignore */ }
      throw new Error(msg);
    }
    return res.status === 204 ? null : res.json();
  }

  async function ghGetFile(path) {
    const data = await ghRequest(`${API_BASE}/contents/${encodeURI(path)}?ref=${encodeURIComponent(REPO.branch)}&_=${Date.now()}`);
    return {
      sha: data.sha,
      content: b64ToUtf8(data.content),
    };
  }

  async function ghPutFile(path, contentStr, message, sha) {
    const body = {
      message,
      content: utf8ToB64(contentStr),
      branch: REPO.branch,
    };
    if (sha) body.sha = sha;
    return ghRequest(`${API_BASE}/contents/${encodeURI(path)}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
  }

  async function ghDeleteFile(path, message, sha) {
    return ghRequest(`${API_BASE}/contents/${encodeURI(path)}`, {
      method: "DELETE",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ message, sha, branch: REPO.branch }),
    });
  }

  async function ghUploadImage(file) {
    const safeName = (file.name || "image.png").replace(/[^a-zA-Z0-9._-]/g, "_");
    const relPath = `static/images/uploads/${Date.now()}-${safeName}`;
    const arrBuf = await file.arrayBuffer();
    await ghRequest(`${API_BASE}/contents/${encodeURI(relPath)}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        message: `Upload image ${safeName}`,
        content: bufToB64(arrBuf),
        branch: REPO.branch,
      }),
    });
    return `/images/uploads/${relPath.split("/").pop()}`;
  }

  // ---------- Simple YAML Front Matter Parser/Builder ----------
  function splitFrontMatter(raw) {
    const m = raw.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n?([\s\S]*)$/);
    if (!m) return { fmRaw: "", fm: {}, body: raw };
    const fmRaw = m[1];
    const body = m[2].replace(/^\r?\n/, "");
    const fm = { category: [], tag: [] };
    let listKey = null;
    for (const line of fmRaw.split(/\r?\n/)) {
      const lm = line.match(/^\s*-\s+(.*)$/);
      if (lm && listKey) {
        const val = lm[1].trim().replace(/^["']|["']$/g, "");
        if (!Array.isArray(fm[listKey])) fm[listKey] = [];
        fm[listKey].push(val);
        continue;
      }
      const km = line.match(/^([a-zA-Z0-9_]+):\s*(.*)$/);
      if (km) {
        const key = km[1];
        const rest = km[2].trim();
        if (rest === "" || rest === "[]") {
          listKey = key;
          if (rest === "[]") fm[key] = [];
        } else {
          listKey = null;
          let v = rest.replace(/^["']|["']$/g, "");
          if (v === "true") v = true;
          else if (v === "false") v = false;
          fm[key] = v;
        }
      }
    }
    return { fmRaw, fm, body };
  }

  function yamlQuote(s) {
    return JSON.stringify(String(s || ""));
  }

  function buildFrontMatter(fm) {
    const lines = ["---"];
    lines.push(`title: ${yamlQuote(fm.title)}`);
    if (fm.cid) lines.push(`cid: ${fm.cid}`);
    lines.push(`date: ${yamlQuote(fm.date)}`);
    lines.push(`lastmod: ${yamlQuote(fm.lastmod || nowIsoCN())}`);
    if (fm.url) lines.push(`url: ${yamlQuote(fm.url)}`);
    if (fm.layout) lines.push(`layout: ${yamlQuote(fm.layout)}`);
    if (fm.type) lines.push(`type: ${yamlQuote(fm.type)}`);
    lines.push(`author: ${yamlQuote(fm.author || REPO.author)}`);
    if (Array.isArray(fm.category) && fm.category.length) {
      lines.push("category:");
      fm.category.forEach((c) => lines.push(`  - ${yamlQuote(c)}`));
    }
    if (Array.isArray(fm.tag) && fm.tag.length) {
      lines.push("tag:");
      fm.tag.forEach((t) => lines.push(`  - ${yamlQuote(t)}`));
    } else if (fm.url && fm.url.startsWith("/archives/")) {
      lines.push("tag: []");
    }
    lines.push(`summary: ${yamlQuote(fm.summary || "")}`);
    lines.push(`views: ${Number(fm.views || 0)}`);
    lines.push(`likes: ${Number(fm.likes || 0)}`);
    lines.push(`math: ${fm.math ? "true" : "false"}`);
    lines.push(`comments_count: ${Number(fm.comments_count || 0)}`);
    lines.push("---");
    return lines.join("\n");
  }

  // ---------- Lightweight Markdown Preview ----------
  function renderPreviewHtml(md) {
    let html = String(md || "");
    // Keep HTML blocks like encrypted-block intact for preview display
    const encryptedStubs = [];
    html = html.replace(/<div class="encrypted-block"[\s\S]*?<\/div>/g, (m) => {
      encryptedStubs.push(m);
      return `%%ENC_${encryptedStubs.length - 1}%%`;
    });
    if (/^\s*</.test(html) && /<\/(p|div|h\d|ul|ol|table|pre)>/i.test(html)) {
      return html.replace(/%%ENC_(\d+)%%/g, () => '<div class="encrypted-block"><p class="encrypted-lock-title">🔒 [加密内容块]</p></div>');
    }
    html = esc(html)
      .replace(/^### (.+)$/gm, "<h3>$1</h3>")
      .replace(/^## (.+)$/gm, "<h2>$1</h2>")
      .replace(/^# (.+)$/gm, "<h1>$1</h1>")
      .replace(/```([a-zA-Z0-9_-]*)\n([\s\S]*?)```/g, '<pre><code class="language-$1">$2</code></pre>')
      .replace(/`([^`]+)`/g, "<code>$1</code>")
      .replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>")
      .replace(/\*([^*]+)\*/g, "<em>$1</em>")
      .replace(/!\[([^\]]*)\]\(([^)]+)\)/g, '<img src="$2" alt="$1">')
      .replace(/\[([^\]]+)\]\(([^)]+)\)/g, '<a href="$2" target="_blank" rel="noopener">$1</a>')
      .replace(/\n{2,}/g, "</p><p>")
      .replace(/\n/g, "<br>");
    html = `<p>${html}</p>`.replace(/%%ENC_(\d+)%%/g, () => '<div class="encrypted-block"><p class="encrypted-lock-title">🔒 [加密内容块]</p></div>');
    return html;
  }

  // ---------- Web Crypto AES-256-GCM Encryption / Decryption ----------
  async function encryptText(plainText, password) {
    if (!window.crypto || !window.crypto.subtle) {
      throw new Error("当前浏览器不支持 Web Crypto 加密（请使用 HTTPS 或 localhost）");
    }
    const enc = new TextEncoder();
    const salt = crypto.getRandomValues(new Uint8Array(16));
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const keyMat = await crypto.subtle.importKey("raw", enc.encode(password), "PBKDF2", false, ["deriveKey"]);
    const key = await crypto.subtle.deriveKey(
      { name: "PBKDF2", salt, iterations: 100000, hash: "SHA-256" },
      keyMat,
      { name: "AES-GCM", length: 256 },
      false,
      ["encrypt"]
    );
    const cipherBuf = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, enc.encode(plainText));
    return {
      salt: bufToB64(salt),
      iv: bufToB64(iv),
      cipher: bufToB64(cipherBuf),
    };
  }

  async function decryptText(saltB64, ivB64, cipherB64, password) {
    const enc = new TextEncoder();
    const salt = b64ToBuf(saltB64);
    const iv = b64ToBuf(ivB64);
    const cipher = b64ToBuf(cipherB64);
    const keyMat = await crypto.subtle.importKey("raw", enc.encode(password), "PBKDF2", false, ["deriveKey"]);
    const key = await crypto.subtle.deriveKey(
      { name: "PBKDF2", salt, iterations: 100000, hash: "SHA-256" },
      keyMat,
      { name: "AES-GCM", length: 256 },
      false,
      ["decrypt"]
    );
    const plainBuf = await crypto.subtle.decrypt({ name: "AES-GCM", iv }, key, cipher);
    return new TextDecoder().decode(plainBuf);
  }

  function initEncryptedBlocks() {
    document.querySelectorAll(".encrypted-block[data-cipher]").forEach((block) => {
      if (block.dataset.bound === "1") return;
      block.dataset.bound = "1";
      const salt = block.dataset.salt;
      const iv = block.dataset.iv;
      const cipher = block.dataset.cipher;
      block.innerHTML = `<p class="encrypted-lock-title">🔒 此内容已加密，请输入密码查看</p>
        <form class="encrypted-unlock-form">
          <input type="password" class="form-input" placeholder="输入解密密码" required>
          <button type="submit" class="btn-submit-comment" style="white-space:nowrap;">解锁</button>
        </form>
        <div class="encrypted-error hidden"></div>`;
      const form = block.querySelector("form");
      const input = block.querySelector("input");
      const errEl = block.querySelector(".encrypted-error");
      form.addEventListener("submit", async (e) => {
        e.preventDefault();
        errEl.classList.add("hidden");
        try {
          const plain = await decryptText(salt, iv, cipher, input.value);
          block.innerHTML = `<span class="encrypted-unlocked-badge">🔓 已解密</span><div class="encrypted-plain">${renderPreviewHtml(plain)}</div>`;
        } catch {
          errEl.textContent = "密码错误或内容已损坏，请重试";
          errEl.classList.remove("hidden");
        }
      });
    });
  }

  // ---------- Modal Factory ----------
  function openModal(title, bodyHtml, footHtml, small = false) {
    closeModal();
    const overlay = document.createElement("div");
    overlay.id = "admin-modal-overlay";
    overlay.className = "admin-modal-overlay";
    overlay.innerHTML = `<div class="admin-modal${small ? " admin-modal-sm" : ""}" role="dialog" aria-modal="true">
      <div class="admin-modal-head">
        <span>${esc(title)}</span>
        <button type="button" class="admin-modal-close" aria-label="关闭">&times;</button>
      </div>
      <div class="admin-modal-body">${bodyHtml}</div>
      <div class="admin-modal-foot">${footHtml || ""}</div>
    </div>`;
    document.body.appendChild(overlay);
    overlay.querySelector(".admin-modal-close").addEventListener("click", closeModal);
    overlay.addEventListener("click", (e) => {
      if (e.target === overlay) closeModal();
    });
    return overlay;
  }

  function closeModal() {
    document.getElementById("admin-modal-overlay")?.remove();
  }

  // ---------- Post / Page Editor Modal ----------
  async function openPostEditor(sourcePath) {
    const isEdit = !!sourcePath;
    let fileSha = null;
    let fm = {
      title: "",
      date: nowIsoCN(),
      category: ["note"],
      tag: [],
      summary: "",
      math: false,
      author: REPO.author,
      views: 0,
      likes: 0,
      comments_count: 0,
    };
    let bodyText = "";

    const bodyHtml = `
      <div class="admin-grid-2">
        <div class="form-field">
          <label>标题 *</label>
          <input id="ed-title" class="form-input" type="text" placeholder="文章标题">
        </div>
        <div class="form-field">
          <label>发布时间</label>
          <input id="ed-date" class="form-input" type="text" placeholder="2026-12-21T12:00:00+08:00">
        </div>
      </div>
      <div class="admin-grid-2">
        <div class="form-field">
          <label>分类</label>
          <div class="admin-cat-checks">
            <label><input type="checkbox" class="ed-cat" value="tutorial"> 教程</label>
            <label><input type="checkbox" class="ed-cat" value="pain"> 生活</label>
            <label><input type="checkbox" class="ed-cat" value="note"> 记录</label>
          </div>
        </div>
        <div class="form-field">
          <label>标签（逗号分隔）</label>
          <input id="ed-tags" class="form-input" type="text" placeholder="Rust, Windows">
        </div>
      </div>
      <div class="form-field" style="margin-bottom:8px;">
        <label>摘要（选填）</label>
        <input id="ed-summary" class="form-input" type="text" placeholder="简短摘要，显示在首页卡片">
      </div>
      <div class="admin-editor-tabs">
        <div class="admin-tab-group">
          <button type="button" id="ed-tab-write" class="active">编辑</button>
          <button type="button" id="ed-tab-preview">预览</button>
        </div>
        <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;">
          <label style="font-size:12.5px;display:inline-flex;align-items:center;gap:4px;"><input id="ed-math" type="checkbox"> MathJax</label>
          <input id="ed-file-input" type="file" accept="image/*" class="hidden">
          <button type="button" id="ed-upload-btn" class="admin-sec-btn" style="height:30px;font-size:12px;">📷 上传图片</button>
          <button type="button" id="ed-encrypt-btn" class="admin-sec-btn" style="height:30px;font-size:12px;">🔒 插入加密内容</button>
        </div>
      </div>
      <textarea id="ed-body" class="form-textarea admin-editor-textarea" placeholder="在此撰写 Markdown 或 HTML 内容……"></textarea>
      <div id="ed-preview" class="admin-preview-pane entry-content hidden"></div>
    `;
    const footHtml = `
      <span id="ed-status" style="font-size:12px;color:var(--text-muted);">${isEdit ? esc(sourcePath) : "将自动创建新的 /archives/<cid>/"}</span>
      <div style="display:flex;gap:8px;">
        <button type="button" class="admin-sec-btn" id="ed-cancel-btn">取消</button>
        <button type="button" class="btn-submit-comment" id="ed-save-btn">${isEdit ? "保存并提交" : "发布新文章"}</button>
      </div>
    `;
    const modal = openModal(isEdit ? "在线编辑文章" : "撰写新文章", bodyHtml, footHtml);
    const statusEl = modal.querySelector("#ed-status");
    const titleEl = modal.querySelector("#ed-title");
    const dateEl = modal.querySelector("#ed-date");
    const tagsEl = modal.querySelector("#ed-tags");
    const sumEl = modal.querySelector("#ed-summary");
    const mathEl = modal.querySelector("#ed-math");
    const bodyEl = modal.querySelector("#ed-body");
    const previewEl = modal.querySelector("#ed-preview");
    const saveBtn = modal.querySelector("#ed-save-btn");

    modal.querySelector("#ed-cancel-btn").addEventListener("click", closeModal);

    // Tab switching
    const tabWrite = modal.querySelector("#ed-tab-write");
    const tabPreview = modal.querySelector("#ed-tab-preview");
    tabWrite.addEventListener("click", () => {
      tabWrite.classList.add("active");
      tabPreview.classList.remove("active");
      bodyEl.classList.remove("hidden");
      previewEl.classList.add("hidden");
    });
    tabPreview.addEventListener("click", () => {
      tabPreview.classList.add("active");
      tabWrite.classList.remove("active");
      previewEl.innerHTML = renderPreviewHtml(bodyEl.value);
      bodyEl.classList.add("hidden");
      previewEl.classList.remove("hidden");
    });

    // Image upload
    const fileInput = modal.querySelector("#ed-file-input");
    modal.querySelector("#ed-upload-btn").addEventListener("click", () => fileInput.click());
    fileInput.addEventListener("change", async () => {
      const f = fileInput.files?.[0];
      if (!f) return;
      try {
        statusEl.textContent = "正在上传图片到仓库……";
        const url = await ghUploadImage(f);
        bodyEl.value += `\n\n![${f.name}](${url})\n`;
        statusEl.textContent = "图片已上传并插入";
        toast("图片上传成功");
      } catch (err) {
        statusEl.textContent = err.message;
        toast(err.message, 4000);
      }
      fileInput.value = "";
    });

    // Encrypt block helper
    modal.querySelector("#ed-encrypt-btn").addEventListener("click", async () => {
      const secretText = prompt("请输入要加密的正文内容：");
      if (!secretText) return;
      const pwd = prompt("请设置访问密码（仅持有密码者可解密）：");
      if (!pwd) return;
      try {
        const res = await encryptText(secretText, pwd);
        const snippet = `\n\n<div class="encrypted-block" data-salt="${res.salt}" data-iv="${res.iv}" data-cipher="${res.cipher}"></div>\n`;
        bodyEl.value += snippet;
        toast("加密内容块已插入（AES-256-GCM）");
      } catch (err) {
        toast(err.message, 4000);
      }
    });

    // Load existing file if editing
    if (isEdit) {
      saveBtn.disabled = true;
      statusEl.textContent = "正在从 GitHub 拉取最新原文……";
      try {
        const file = await ghGetFile(sourcePath);
        fileSha = file.sha;
        const parsed = splitFrontMatter(file.content);
        fm = Object.assign(fm, parsed.fm);
        bodyText = parsed.body;
        statusEl.textContent = `已加载 ${sourcePath}`;
      } catch (err) {
        statusEl.textContent = `加载失败：${err.message}`;
        toast(err.message, 4000);
        return;
      } finally {
        saveBtn.disabled = false;
      }
    }

    titleEl.value = fm.title || "";
    dateEl.value = fm.date || nowIsoCN();
    tagsEl.value = Array.isArray(fm.tag) ? fm.tag.join(", ") : "";
    sumEl.value = fm.summary || "";
    mathEl.checked = !!fm.math;
    bodyEl.value = bodyText;
    const cats = Array.isArray(fm.category) ? fm.category : [];
    modal.querySelectorAll(".ed-cat").forEach((cb) => {
      cb.checked = cats.includes(cb.value);
    });

    saveBtn.addEventListener("click", async () => {
      const title = titleEl.value.trim();
      if (!title) return toast("请输入文章标题");
      saveBtn.disabled = true;
      saveBtn.textContent = "提交中……";
      try {
        let targetPath = sourcePath;
        if (!isEdit) {
          statusEl.textContent = "正在计算新文章 CID……";
          const list = await ghRequest(`${API_BASE}/contents/content/posts?ref=${encodeURIComponent(REPO.branch)}`);
          let maxCid = 146;
          for (const item of list || []) {
            const m = (item.name || "").match(/^(\d+)\.md$/);
            if (m) maxCid = Math.max(maxCid, parseInt(m[1], 10));
          }
          const nextCid = maxCid + 1;
          fm.cid = nextCid;
          fm.url = `/archives/${nextCid}/`;
          targetPath = `content/posts/${nextCid}.md`;
        }
        fm.title = title;
        fm.date = dateEl.value.trim() || nowIsoCN();
        fm.lastmod = nowIsoCN();
        fm.category = Array.from(modal.querySelectorAll(".ed-cat:checked")).map((cb) => cb.value);
        fm.tag = tagsEl.value.split(/[,，]/).map((t) => t.trim()).filter(Boolean);
        fm.summary = sumEl.value.trim();
        fm.math = mathEl.checked;
        const fullMd = `${buildFrontMatter(fm)}\n\n${bodyEl.value.trim()}\n`;
        await ghPutFile(targetPath, fullMd, `${isEdit ? "Update" : "Add"} post: ${title}`, fileSha);
        toast(isEdit ? "文章已提交更新，GitHub Actions 部署中（约 1 分钟生效）" : "新文章已发布，GitHub Actions 部署中（约 1 分钟生效）", 5000);
        statusEl.innerHTML = `✅ 已提交！<a href="${ACTIONS_URL}" target="_blank" rel="noopener" style="color:var(--accent-info);">查看部署进度 →</a>`;
        setTimeout(closeModal, 1200);
      } catch (err) {
        statusEl.textContent = err.message;
        toast(err.message, 4500);
        saveBtn.disabled = false;
        saveBtn.textContent = isEdit ? "保存并提交" : "发布新文章";
      }
    });
  }

  async function deleteCurrentPost(sourcePath, postTitle) {
    if (!sourcePath) return;
    if (!confirm(`确定要从 GitHub 仓库永久删除「${postTitle}」吗？\n文件：${sourcePath}`)) return;
    try {
      const file = await ghGetFile(sourcePath);
      await ghDeleteFile(sourcePath, `Delete post: ${postTitle}`, file.sha);
      toast("文章已删除，GitHub Actions 重新构建中……", 4000);
      setTimeout(() => { window.location.href = "/"; }, 1200);
    } catch (err) {
      toast(err.message, 4500);
    }
  }

  // ---------- Time Machine CRUD ----------
  async function publishSaying({ text, tagsStr, device, statusEl }) {
    const cleanText = (text || "").trim();
    if (!cleanText) throw new Error("请输入说说内容");
    if (statusEl) statusEl.textContent = "正在提交到 data/cross.json……";
    const file = await ghGetFile("data/cross.json");
    const json = JSON.parse(file.content);
    const items = Array.isArray(json.items) ? json.items : [];
    const maxCoid = items.reduce((m, it) => Math.max(m, Number(it.coid || 0)), 0);
    const nextCoid = maxCoid + 1;
    const tags = (tagsStr || "").split(/[,，]/).map((t) => t.trim()).filter(Boolean);
    const newItem = {
      id: `comment-${nextCoid}`,
      coid: nextCoid,
      author: REPO.author,
      author_url: "/",
      avatar: REPO.avatar,
      date: formatDisplayDate(new Date()),
      datetime: nowIsoCN(),
      content_html: textToHtml(cleanText),
      raw_text: cleanText,
      likes: 0,
      device: (device || "发自Web").trim(),
      tags: tags.length ? tags : ["未分类"],
      replies: [],
    };
    items.unshift(newItem);
    json.items = items;
    json.total_count = items.length;
    await ghPutFile("data/cross.json", JSON.stringify(json, null, 2) + "\n", `Add Time Machine saying #${nextCoid}`, file.sha);
    return newItem;
  }

  function prependSayingToDOM(item) {
    const timeline = document.getElementById("tm-timeline");
    if (!timeline) return;
    const art = document.createElement("article");
    art.className = "tm-entry";
    art.id = item.id;
    art.dataset.coid = String(item.coid);
    art.dataset.tags = (item.tags || []).join(",");
    art.dataset.text = item.raw_text || "";
    art.innerHTML = `<img src="${esc(REPO.avatar)}" alt="${esc(item.author)}" class="tm-avatar">
      <div class="tm-card">
        <div class="tm-card-head">
          <a href="/" class="tm-author">${esc(item.author)}</a>
          <a href="#${esc(item.id)}" class="tm-date">${esc(item.date)}</a>
        </div>
        <div class="tm-card-body">${item.content_html}</div>
        <div class="tm-card-foot">
          <span class="tm-device-label">${esc(item.device)}</span>
          <span class="tm-admin-actions admin-only">
            <button type="button" class="tm-action-btn admin-cross-edit-btn" data-coid="${item.coid}">✏️ 编辑</button>
            <button type="button" class="tm-action-btn admin-danger admin-cross-delete-btn" data-coid="${item.coid}">🗑 删除</button>
          </span>
        </div>
      </div>`;
    timeline.prepend(art);
    bindCrossAdminButtons(art);
    const cnt = document.getElementById("cross-total-count");
    if (cnt) cnt.textContent = String(parseInt(cnt.textContent || "0", 10) + 1);
  }

  function openQuickCrossModal() {
    const bodyHtml = `
      <div class="form-field" style="margin-bottom:10px;">
        <label>说说内容 *</label>
        <textarea id="qc-text" class="form-textarea" rows="4" placeholder="做自己想做的事……"></textarea>
      </div>
      <div class="admin-grid-2">
        <div class="form-field">
          <label>标签（逗号分隔）</label>
          <input id="qc-tags" class="form-input" type="text" placeholder="留空默认未分类">
        </div>
        <div class="form-field">
          <label>设备标识</label>
          <input id="qc-device" class="form-input" type="text" value="发自Web">
        </div>
      </div>
    `;
    const footHtml = `
      <span id="qc-status" style="font-size:12px;color:var(--text-muted);"></span>
      <div style="display:flex;gap:8px;">
        <button type="button" class="admin-sec-btn" id="qc-cancel">取消</button>
        <button type="button" class="btn-submit-comment" id="qc-submit">发表新鲜事</button>
      </div>
    `;
    const modal = openModal("发表时光机说说", bodyHtml, footHtml, true);
    modal.querySelector("#qc-cancel").addEventListener("click", closeModal);
    const btn = modal.querySelector("#qc-submit");
    const statusEl = modal.querySelector("#qc-status");
    btn.addEventListener("click", async () => {
      btn.disabled = true;
      try {
        const item = await publishSaying({
          text: modal.querySelector("#qc-text").value,
          tagsStr: modal.querySelector("#qc-tags").value,
          device: modal.querySelector("#qc-device").value,
          statusEl,
        });
        prependSayingToDOM(item);
        toast("说说已发布，GitHub Actions 自动构建中……", 4000);
        closeModal();
      } catch (err) {
        statusEl.textContent = err.message;
        toast(err.message, 4000);
        btn.disabled = false;
      }
    });
  }

  async function openEditCrossModal(coid) {
    try {
      const file = await ghGetFile("data/cross.json");
      const json = JSON.parse(file.content);
      const target = (json.items || []).find((it) => Number(it.coid) === Number(coid));
      if (!target) return toast("未找到该条说说");

      const bodyHtml = `
        <div class="form-field" style="margin-bottom:10px;">
          <label>内容 *</label>
          <textarea id="ec-text" class="form-textarea" rows="4">${esc(target.raw_text)}</textarea>
        </div>
        <div class="admin-grid-2">
          <div class="form-field">
            <label>标签（逗号分隔）</label>
            <input id="ec-tags" class="form-input" type="text" value="${esc((target.tags || []).join(", "))}">
          </div>
          <div class="form-field">
            <label>设备标识</label>
            <input id="ec-device" class="form-input" type="text" value="${esc(target.device || "")}">
          </div>
        </div>
      `;
      const footHtml = `
        <span id="ec-status" style="font-size:12px;color:var(--text-muted);"></span>
        <div style="display:flex;gap:8px;">
          <button type="button" class="admin-sec-btn" id="ec-cancel">取消</button>
          <button type="button" class="btn-submit-comment" id="ec-save">保存修改</button>
        </div>
      `;
      const modal = openModal(`编辑说说 #${coid}`, bodyHtml, footHtml, true);
      modal.querySelector("#ec-cancel").addEventListener("click", closeModal);
      modal.querySelector("#ec-save").addEventListener("click", async () => {
        const newText = modal.querySelector("#ec-text").value.trim();
        if (!newText) return toast("内容不能为空");
        const tags = modal.querySelector("#ec-tags").value.split(/[,，]/).map((t) => t.trim()).filter(Boolean);
        target.raw_text = newText;
        target.content_html = textToHtml(newText);
        target.tags = tags.length ? tags : ["未分类"];
        target.device = modal.querySelector("#ec-device").value.trim();
        await ghPutFile("data/cross.json", JSON.stringify(json, null, 2) + "\n", `Edit Time Machine saying #${coid}`, file.sha);
        const card = document.getElementById(`comment-${coid}`);
        if (card) {
          card.dataset.text = target.raw_text;
          card.dataset.tags = target.tags.join(",");
          const body = card.querySelector(".tm-card-body");
          if (body) body.innerHTML = target.content_html;
        }
        toast("说说已更新，GitHub Actions 构建中……");
        closeModal();
      });
    } catch (err) {
      toast(err.message, 4000);
    }
  }

  async function deleteCrossSaying(coid) {
    if (!confirm("确认删除该条时光机说说吗？提交后将从仓库移除。")) return;
    try {
      const file = await ghGetFile("data/cross.json");
      const json = JSON.parse(file.content);
      json.items = (json.items || []).filter((it) => Number(it.coid) !== Number(coid));
      json.total_count = json.items.length;
      await ghPutFile("data/cross.json", JSON.stringify(json, null, 2) + "\n", `Delete Time Machine saying #${coid}`, file.sha);
      document.getElementById(`comment-${coid}`)?.remove();
      const cnt = document.getElementById("cross-total-count");
      if (cnt) cnt.textContent = String(json.total_count);
      toast("已删除该条说说");
    } catch (err) {
      toast(err.message, 4000);
    }
  }

  function bindCrossAdminButtons(scope = document) {
    scope.querySelectorAll(".admin-cross-edit-btn").forEach((btn) => {
      if (btn.dataset.bound === "1") return;
      btn.dataset.bound = "1";
      btn.addEventListener("click", () => openEditCrossModal(btn.dataset.coid));
    });
    scope.querySelectorAll(".admin-cross-delete-btn").forEach((btn) => {
      if (btn.dataset.bound === "1") return;
      btn.dataset.bound = "1";
      btn.addEventListener("click", () => deleteCrossSaying(btn.dataset.coid));
    });
  }

  async function openManageCrossTagsModal() {
    try {
      const file = await ghGetFile("data/cross.json");
      const json = JSON.parse(file.content);
      const tagMap = {};
      (json.items || []).forEach((it) => {
        (it.tags || ["未分类"]).forEach((t) => { tagMap[t] = (tagMap[t] || 0) + 1; });
      });
      const tags = Object.entries(tagMap);
      const rows = tags.map(([name, cnt]) => `<div class="admin-tag-row">
        <span style="flex:1;font-size:14px;">${esc(name)} <span class="nav-badge">${cnt}</span></span>
        <button type="button" class="admin-mini-btn" data-rename-tag="${esc(name)}">重命名</button>
        <button type="button" class="admin-mini-btn admin-danger" data-delete-tag="${esc(name)}">移除</button>
      </div>`).join("");
      const modal = openModal("管理时光机标签", rows || "<p>暂无标签</p>", `<span style="font-size:12px;color:var(--text-muted);">重命名或移除将同步更新 data/cross.json</span>`, true);
      modal.querySelectorAll("[data-rename-tag]").forEach((btn) => {
        btn.addEventListener("click", async () => {
          const oldName = btn.dataset.renameTag;
          const newName = prompt(`将标签「${oldName}」重命名为：`, oldName);
          if (!newName || newName.trim() === oldName) return;
          const target = newName.trim();
          (json.items || []).forEach((it) => {
            it.tags = Array.from(new Set((it.tags || []).map((t) => (t === oldName ? target : t))));
          });
          await ghPutFile("data/cross.json", JSON.stringify(json, null, 2) + "\n", `Rename cross tag ${oldName} -> ${target}`, file.sha);
          toast("标签已更新，重新构建后生效");
          closeModal();
        });
      });
      modal.querySelectorAll("[data-delete-tag]").forEach((btn) => {
        btn.addEventListener("click", async () => {
          const name = btn.dataset.deleteTag;
          if (!confirm(`确定从所有说说中移除标签「${name}」吗？`)) return;
          (json.items || []).forEach((it) => {
            const next = (it.tags || []).filter((t) => t !== name);
            it.tags = next.length ? next : ["未分类"];
          });
          await ghPutFile("data/cross.json", JSON.stringify(json, null, 2) + "\n", `Remove cross tag ${name}`, file.sha);
          toast("标签已移除");
          closeModal();
        });
      });
    } catch (err) {
      toast(err.message, 4000);
    }
  }

  // ---------- Site Meta (Announcement & Friends) Modal ----------
  async function openSiteMetaModal() {
    try {
      const file = await ghGetFile("data/site_meta.json");
      const meta = JSON.parse(file.content);
      const friends = Array.isArray(meta.friends) ? meta.friends : [];
      const crossMeta = meta.cross_meta || {};

      function renderFriends(list) {
        return list.map((f, i) => `<div class="admin-friend-row" data-idx="${i}">
          <input class="form-input fr-name" value="${esc(f.name)}" placeholder="名称">
          <input class="form-input fr-url" value="${esc(f.url)}" placeholder="https://...">
          <input class="form-input fr-desc" value="${esc(f.desc)}" placeholder="描述">
          <button type="button" class="admin-mini-btn admin-danger fr-del">删除</button>
        </div>`).join("");
      }

      const bodyHtml = `
        <div class="form-field" style="margin-bottom:12px;">
          <label>首页公告</label>
          <input id="sm-announcement" class="form-input" value="${esc(meta.announcement || "")}">
        </div>
        <div class="form-field" style="margin-bottom:12px;">
          <label>友链列表 <button type="button" id="sm-add-friend" class="admin-mini-btn" style="margin-left:6px;">+ 添加友链</button></label>
          <div id="sm-friends-list">${renderFriends(friends)}</div>
        </div>
        <div class="admin-grid-2">
          <div class="form-field">
            <label>时光机 Email</label>
            <input id="sm-email" class="form-input" value="${esc(crossMeta.email || "")}">
          </div>
          <div class="form-field">
            <label>时光机 QQ</label>
            <input id="sm-qq" class="form-input" value="${esc(crossMeta.qq || "")}">
          </div>
        </div>
        <div class="form-field">
          <label>关于我简介</label>
          <textarea id="sm-about" class="form-textarea" rows="2">${esc(crossMeta.about_me || "")}</textarea>
        </div>
      `;
      const footHtml = `
        <span style="font-size:12px;color:var(--text-muted);">将提交至 data/site_meta.json</span>
        <div style="display:flex;gap:8px;">
          <button type="button" class="admin-sec-btn" id="sm-cancel">取消</button>
          <button type="button" class="btn-submit-comment" id="sm-save">保存配置</button>
        </div>
      `;
      const modal = openModal("公告与友链管理", bodyHtml, footHtml);
      const listEl = modal.querySelector("#sm-friends-list");

      function bindDel() {
        listEl.querySelectorAll(".fr-del").forEach((b) => {
          b.onclick = () => b.closest(".admin-friend-row")?.remove();
        });
      }
      bindDel();

      modal.querySelector("#sm-add-friend").addEventListener("click", () => {
        const div = document.createElement("div");
        div.className = "admin-friend-row";
        div.innerHTML = `<input class="form-input fr-name" placeholder="名称">
          <input class="form-input fr-url" placeholder="https://...">
          <input class="form-input fr-desc" placeholder="描述">
          <button type="button" class="admin-mini-btn admin-danger fr-del">删除</button>`;
        listEl.appendChild(div);
        bindDel();
      });
      modal.querySelector("#sm-cancel").addEventListener("click", closeModal);
      modal.querySelector("#sm-save").addEventListener("click", async () => {
        const nextFriends = [];
        listEl.querySelectorAll(".admin-friend-row").forEach((row) => {
          const name = row.querySelector(".fr-name").value.trim();
          const url = row.querySelector(".fr-url").value.trim();
          const desc = row.querySelector(".fr-desc").value.trim();
          if (name && url) nextFriends.push({ name, url, desc: desc || name });
        });
        meta.announcement = modal.querySelector("#sm-announcement").value.trim();
        meta.friends = nextFriends;
        meta.cross_meta = Object.assign({}, crossMeta, {
          email: modal.querySelector("#sm-email").value.trim(),
          qq: modal.querySelector("#sm-qq").value.trim(),
          about_me: modal.querySelector("#sm-about").value.trim(),
        });
        await ghPutFile("data/site_meta.json", JSON.stringify(meta, null, 2) + "\n", "Update site_meta.json (announcement & friends)", file.sha);
        toast("站点配置已保存，GitHub Actions 构建中……", 4000);
        closeModal();
      });
    } catch (err) {
      toast(err.message, 4000);
    }
  }

  // ---------- Init ----------
  function initAdmin() {
    // Always initialize client-side decryptor for encrypted blocks
    initEncryptedBlocks();

    // Restore auth state
    const existing = getAuth();
    if (existing && existing.token) {
      setAuth(existing);
    }

    // Login form
    const loginForm = document.getElementById("admin-login-form");
    if (loginForm) {
      loginForm.addEventListener("submit", async (e) => {
        e.preventDefault();
        const input = document.getElementById("admin-token-input");
        const btn = document.getElementById("admin-login-submit");
        const token = (input?.value || "").trim();
        if (!token) return;
        btn.disabled = true;
        btn.textContent = "验证中……";
        try {
          const uRes = await fetch("https://api.github.com/user", {
            headers: { Authorization: `Bearer ${token}`, Accept: "application/vnd.github+json" },
          });
          if (!uRes.ok) throw new Error("Token 无效或已过期");
          const user = await uRes.json();

          const rRes = await fetch(API_BASE, {
            headers: { Authorization: `Bearer ${token}`, Accept: "application/vnd.github+json" },
          });
          if (!rRes.ok) throw new Error("无法访问目标仓库，请确认 Token 授权范围");
          const repo = await rRes.json();
          if (repo.permissions && repo.permissions.push === false) {
            throw new Error("该 Token 没有仓库写入权限（需要 Contents: Read and write）");
          }

          setAuth({ token, login: user.login || REPO.owner, avatar: user.avatar_url || REPO.avatar });
          input.value = "";
          toast(`欢迎回来，${user.login || "博主"}！已解锁管理模式`);
        } catch (err) {
          toast(err.message, 4000);
        } finally {
          btn.disabled = false;
          btn.textContent = "登录";
        }
      });
    }

    // Logout
    document.getElementById("btn-admin-logout")?.addEventListener("click", () => {
      setAuth(null);
      toast("已退出管理模式并清除本地 Token");
    });

    // Header admin menu actions
    document.getElementById("btn-open-new-post")?.addEventListener("click", () => {
      document.getElementById("info-popover")?.classList.add("hidden");
      openPostEditor(null);
    });
    document.getElementById("btn-open-new-cross")?.addEventListener("click", () => {
      document.getElementById("info-popover")?.classList.add("hidden");
      openQuickCrossModal();
    });
    document.getElementById("btn-open-site-meta")?.addEventListener("click", () => {
      document.getElementById("info-popover")?.classList.add("hidden");
      openSiteMetaModal();
    });

    // Article edit / delete buttons
    const articleEl = document.querySelector("article[data-source-path]");
    if (articleEl) {
      const sourcePath = articleEl.dataset.sourcePath;
      const postTitle = articleEl.dataset.postTitle || "";
      document.getElementById("btn-admin-edit-post")?.addEventListener("click", () => openPostEditor(sourcePath));
      document.getElementById("btn-admin-delete-post")?.addEventListener("click", () => deleteCurrentPost(sourcePath, postTitle));
    }

    // Cross page inline composer
    const crossForm = document.getElementById("admin-cross-form");
    if (crossForm) {
      const textEl = document.getElementById("admin-cross-text");
      const tagsEl = document.getElementById("admin-cross-tags");
      const devEl = document.getElementById("admin-cross-device");
      const fileEl = document.getElementById("admin-cross-file");
      const submitBtn = document.getElementById("admin-cross-submit");
      if (devEl && !devEl.value) {
        devEl.value = /Android/i.test(navigator.userAgent) ? "发自Android" : /Win/i.test(navigator.userAgent) ? "发自Windows" : "发自Web";
      }
      document.getElementById("admin-cross-upload-btn")?.addEventListener("click", () => fileEl.click());
      fileEl?.addEventListener("change", async () => {
        const f = fileEl.files?.[0];
        if (!f) return;
        try {
          toast("正在上传图片……");
          const url = await ghUploadImage(f);
          textEl.value += (textEl.value ? "\n" : "") + `![${f.name}](${url})`;
          toast("图片上传成功");
        } catch (err) {
          toast(err.message, 4000);
        }
        fileEl.value = "";
      });
      crossForm.addEventListener("submit", async (e) => {
        e.preventDefault();
        submitBtn.disabled = true;
        try {
          const item = await publishSaying({
            text: textEl.value,
            tagsStr: tagsEl.value,
            device: devEl.value,
          });
          prependSayingToDOM(item);
          textEl.value = "";
          tagsEl.value = "";
          toast("说说已发布，GitHub Actions 构建中……", 4000);
        } catch (err) {
          toast(err.message, 4000);
        } finally {
          submitBtn.disabled = false;
        }
      });
    }

    bindCrossAdminButtons(document);
    document.getElementById("btn-admin-manage-cross-tags")?.addEventListener("click", openManageCrossTagsModal);

    // Expose tiny helper for testing/debugging encryption without logging secrets
    window.__FELIX_CRYPTO__ = { encryptText, decryptText };
  }

  document.addEventListener("DOMContentLoaded", initAdmin);
})();
