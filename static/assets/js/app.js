/* Felix 668 — Interactive Client-Side Features */
(function () {
  "use strict";

  const STORAGE_KEY_SETTINGS = "felix668_settings_v1";
  const STORAGE_KEY_LIKES = "felix668_likes_v1";
  const STORAGE_KEY_LOCAL_COMMENTS = "felix668_local_comments_v1";
  const STORAGE_KEY_LOCAL_CROSS_REPLIES = "felix668_cross_replies_v1";
  const STORAGE_KEY_NOTICE = "felix668_notice_dismissed_v1";
  const STORAGE_KEY_TM_READ = "felix668_tm_read_ts";

  const DEFAULT_SETTINGS = {
    headerFix: true,
    asideFix: true,
    asideFolded: false,
    asideDock: true,
    containerBox: true,
    darkMode: "auto", // "light" | "dark" | "auto"
  };

  let searchCache = null;
  let searchLoading = null;
  let statsCache = null;
  let echartsLoaded = false;
  let chartInstances = [];
  let speechState = { active: false, utterance: null };
  let fontStep = 0; // 0:16, 1:18, 2:20, 3:14
  const fontSizes = ["16px", "18px", "20px", "14px"];

  const RANDOM_NAMES = [
    "路过的旅人", "熬夜小能手", "山海间", "咖啡加冰", "星河漫步",
    "代码搬运工", "午后阳光", "云端纸飞机", "海边拾贝", "秋日私语",
    "睡不醒的猫", "旧书摊常客", "晚风吹过", "静听雨声", "追光少年",
  ];
  const EMOJI_LIST = [
    "😀", "😄", "😁", "🤣", "😊", "😇", "🥰", "😍",
    "🤔", "🤗", "😎", "🥳", "😭", "😅", "😴", "🤯",
    "👍", "👏", "🎉", "🔥", "❤️", "💙", "🌟", "✨",
    "☕", "🍵", "🌸", "🌊", "🌙", "📚", "💻", "🎵",
  ];

  // ---------- Utility ----------
  function showToast(msg, ms = 2200) {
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

  function loadJSON(key, fallback) {
    try {
      const raw = localStorage.getItem(key);
      return raw ? JSON.parse(raw) : fallback;
    } catch {
      return fallback;
    }
  }

  function saveJSON(key, val) {
    try {
      localStorage.setItem(key, JSON.stringify(val));
    } catch { /* ignore quota */ }
  }

  function escapeHtml(s) {
    return String(s || "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function escapeRegex(s) {
    return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  }

  function highlightText(text, query) {
    const safe = escapeHtml(text || "");
    if (!query) return safe;
    const parts = query.trim().split(/\s+/).filter(Boolean).map(escapeRegex);
    if (!parts.length) return safe;
    const re = new RegExp("(" + parts.join("|") + ")", "gi");
    return safe.replace(re, '<mark class="text_match">$1</mark>');
  }

  function makeColor(name) {
    const palette = ["#6772E5", "#23B7E5", "#27C24C", "#FF9E0F", "#FA755A", "#9B59B6", "#1ABC9C", "#3498DB"];
    let h = 0;
    for (let i = 0; i < (name || "").length; i++) h = (h * 31 + name.charCodeAt(i)) >>> 0;
    return palette[h % palette.length];
  }

  function loadScript(src) {
    return new Promise((resolve, reject) => {
      const existing = document.querySelector(`script[src="${src}"]`);
      if (existing) {
        if (existing.dataset.loaded === "1") return resolve();
        existing.addEventListener("load", resolve, { once: true });
        existing.addEventListener("error", reject, { once: true });
        return;
      }
      const s = document.createElement("script");
      s.src = src;
      s.async = true;
      s.addEventListener("load", () => { s.dataset.loaded = "1"; resolve(); }, { once: true });
      s.addEventListener("error", reject, { once: true });
      document.head.appendChild(s);
    });
  }

  // ---------- Settings & Dark Mode ----------
  function getSettings() {
    return Object.assign({}, DEFAULT_SETTINGS, loadJSON(STORAGE_KEY_SETTINGS, {}));
  }

  function isDarkResolved(mode) {
    if (mode === "dark") return true;
    if (mode === "light") return false;
    return window.matchMedia && window.matchMedia("(prefers-color-scheme: dark)").matches;
  }

  function applySettings(s) {
    const body = document.body;
    body.classList.toggle("header-fixed", !!s.headerFix);
    body.classList.toggle("aside-fix", !!s.asideFix);
    body.classList.toggle("aside-folded", !!s.asideFolded);
    body.classList.toggle("aside-dock", !!s.asideDock);
    body.classList.toggle("container-box", !!s.containerBox);

    const dark = isDarkResolved(s.darkMode);
    document.documentElement.classList.toggle("dark", dark);

    // Sync Highlight.js theme link
    const hljsLink = document.getElementById("hljs-theme");
    if (hljsLink) {
      const target = dark
        ? "https://cdn.jsdelivr.net/gh/highlightjs/cdn-release@11.9.0/build/styles/github-dark.min.css"
        : "https://cdn.jsdelivr.net/gh/highlightjs/cdn-release@11.9.0/build/styles/github.min.css";
      if (hljsLink.href !== target) hljsLink.href = target;
    }

    // Sync drawer controls
    document.querySelectorAll("[data-setting]").forEach((el) => {
      const key = el.dataset.setting;
      if (el.type === "checkbox") el.checked = !!s[key];
    });
    document.querySelectorAll("[data-dark-choice]").forEach((btn) => {
      btn.classList.toggle("active", btn.dataset.darkChoice === s.darkMode);
    });

    // Sync Giscus iframe theme
    const giscusFrame = document.querySelector("iframe.giscus-frame");
    if (giscusFrame && giscusFrame.contentWindow) {
      giscusFrame.contentWindow.postMessage(
        { giscus: { setConfig: { theme: dark ? "dark" : "light" } } },
        "https://giscus.app"
      );
    }

    // Re-render ECharts if open
    const drawer = document.getElementById("stats-drawer");
    if (drawer && !drawer.classList.contains("hidden") && statsCache && window.echarts) {
      renderAllCharts(statsCache);
    }
  }

  function initSettings() {
    let s = getSettings();
    applySettings(s);

    const toggleBtn = document.getElementById("settings-toggle-btn");
    const drawer = document.getElementById("settings-drawer");
    if (toggleBtn && drawer) {
      toggleBtn.addEventListener("click", (e) => {
        e.stopPropagation();
        drawer.classList.toggle("hidden");
      });
      drawer.addEventListener("click", (e) => e.stopPropagation());
    }

    document.querySelectorAll("[data-setting]").forEach((el) => {
      el.addEventListener("change", () => {
        s = getSettings();
        s[el.dataset.setting] = el.checked;
        saveJSON(STORAGE_KEY_SETTINGS, s);
        applySettings(s);
      });
    });

    document.querySelectorAll("[data-dark-choice]").forEach((btn) => {
      btn.addEventListener("click", () => {
        s = getSettings();
        s.darkMode = btn.dataset.darkChoice;
        saveJSON(STORAGE_KEY_SETTINGS, s);
        applySettings(s);
      });
    });

    const resetBtn = document.getElementById("settings-reset-btn");
    if (resetBtn) {
      resetBtn.addEventListener("click", () => {
        s = Object.assign({}, DEFAULT_SETTINGS);
        saveJSON(STORAGE_KEY_SETTINGS, s);
        applySettings(s);
        showToast("已恢复默认界面设置");
      });
    }

    const quickThemeBtn = document.getElementById("quick-theme-btn");
    if (quickThemeBtn) {
      quickThemeBtn.addEventListener("click", () => {
        s = getSettings();
        const currentlyDark = isDarkResolved(s.darkMode);
        s.darkMode = currentlyDark ? "light" : "dark";
        saveJSON(STORAGE_KEY_SETTINGS, s);
        applySettings(s);
      });
    }

    if (window.matchMedia) {
      const mq = window.matchMedia("(prefers-color-scheme: dark)");
      mq.addEventListener?.("change", () => {
        if (getSettings().darkMode === "auto") applySettings(getSettings());
      });
    }
  }

  // ---------- Dynamic Greeting & Blog Info ----------
  function initGreetingAndBlogInfo() {
    const greetEl = document.getElementById("nav-greeting");
    if (greetEl) {
      const h = new Date().getHours();
      let g = "早上好";
      if (h >= 12 && h < 14) g = "中午好";
      else if (h >= 14 && h < 18) g = "下午好";
      else if (h >= 18 && h < 23) g = "晚上好";
      else if (h >= 23 || h < 5) g = "夜深了";
      greetEl.textContent = g + "，永远年轻，永远热泪盈眶";
    }

    const runEl = document.getElementById("blog-running-days");
    if (runEl && runEl.dataset.launch) {
      const launch = new Date(runEl.dataset.launch + "T00:00:00+08:00");
      const now = new Date();
      const diffDays = Math.max(0, Math.floor((now - launch) / 86400000));
      const years = Math.floor(diffDays / 365);
      const rem = diffDays % 365;
      runEl.textContent = years > 0 ? `${years}年${rem}天` : `${rem}天`;
    }

    const actEl = document.getElementById("blog-last-activity");
    if (actEl && actEl.dataset.latest) {
      const dt = new Date(actEl.dataset.latest);
      if (!isNaN(dt.getTime())) {
        const diffDays = Math.max(0, Math.floor((Date.now() - dt.getTime()) / 86400000));
        if (diffDays === 0) actEl.textContent = "今天";
        else if (diffDays < 30) actEl.textContent = `${diffDays} 天前`;
        else if (diffDays < 365) actEl.textContent = `${Math.floor(diffDays / 30)} 个月前`;
        else actEl.textContent = `${Math.floor(diffDays / 365)} 年前`;
      }
    }
  }

  // ---------- Search Index ----------
  function ensureSearchIndex() {
    if (searchCache) return Promise.resolve(searchCache);
    if (searchLoading) return searchLoading;
    searchLoading = fetch("/search.json")
      .then((r) => r.json())
      .then((data) => {
        searchCache = Array.isArray(data) ? data : [];
        return searchCache;
      })
      .catch(() => {
        searchCache = [];
        return searchCache;
      });
    return searchLoading;
  }

  function queryItems(data, q, typeFilter) {
    const terms = q.trim().toLowerCase().split(/\s+/).filter(Boolean);
    if (!terms.length) return [];
    const results = [];
    for (const item of data) {
      if (typeFilter === "post" && item.type === "cross") continue;
      if (typeFilter === "cross" && item.type !== "cross") continue;
      const title = (item.title || "").toLowerCase();
      const summary = (item.summary || "").toLowerCase();
      const content = (item.content || "").toLowerCase();
      const tags = (item.tags || []).join(" ").toLowerCase();
      let score = 0;
      let ok = true;
      for (const t of terms) {
        let hit = false;
        if (title.includes(t)) { score += 10; hit = true; }
        if (tags.includes(t)) { score += 6; hit = true; }
        if (summary.includes(t)) { score += 4; hit = true; }
        if (content.includes(t)) { score += 1; hit = true; }
        if (!hit) { ok = false; break; }
      }
      if (ok) results.push({ item, score });
    }
    results.sort((a, b) => b.score - a.score || (b.item.date || "").localeCompare(a.item.date || ""));
    return results.map((r) => r.item);
  }

  function makeSnippet(item, q) {
    const base = item.summary || item.content || "";
    const lower = base.toLowerCase();
    const first = q.trim().toLowerCase().split(/\s+/).filter(Boolean)[0];
    if (first) {
      const idx = lower.indexOf(first);
      if (idx > 40) {
        return "..." + base.slice(idx - 30, idx + 90);
      }
    }
    return base.slice(0, 120);
  }

  function initHeaderSearch() {
    const input = document.getElementById("search-input");
    const drop = document.getElementById("search-dropdown");
    const list = document.getElementById("search-drop-list");
    const form = document.getElementById("search-form");
    const footerLink = document.getElementById("search-drop-more");
    if (!input || !drop || !list) return;

    let activeType = "post";
    let selectedIdx = -1;

    async function render() {
      const q = input.value.trim();
      if (!q) {
        drop.classList.add("hidden");
        return;
      }
      drop.classList.remove("hidden");
      list.innerHTML = '<li class="search-drop-empty">正在搜索……</li>';
      const data = await ensureSearchIndex();
      const hits = queryItems(data, q, activeType);
      const top = hits.slice(0, 12);
      selectedIdx = -1;
      if (!top.length) {
        list.innerHTML = `<li class="search-drop-empty">未找到与「${escapeHtml(q)}」相关的${activeType === "cross" ? "时光机" : "文章"}</li>`;
      } else {
        list.innerHTML = top
          .map((item) => {
            const snippet = makeSnippet(item, q);
            const dateStr = (item.date || "").slice(0, 10);
            return `<li class="search-drop-item">
              <a href="${escapeHtml(item.url)}">
                <div class="search-drop-title">${highlightText(item.title || "时光机", q)}</div>
                <div class="search-drop-snippet">${highlightText(snippet, q)}</div>
                <div class="search-drop-meta">${escapeHtml(dateStr)}${item.type === "cross" ? " · 时光机" : item.category_name ? " · " + escapeHtml(item.category_name) : ""}</div>
              </a>
            </li>`;
          })
          .join("");
      }
      if (footerLink) {
        footerLink.href = `/search/?s=${encodeURIComponent(q)}`;
        footerLink.textContent = hits.length > 12 ? `查看全部 ${hits.length} 条结果 →` : "前往完整搜索页 →";
      }
    }

    let timer = null;
    input.addEventListener("input", () => {
      clearTimeout(timer);
      timer = setTimeout(render, 120);
    });
    input.addEventListener("focus", () => {
      ensureSearchIndex();
      if (input.value.trim()) drop.classList.remove("hidden");
    });
    input.addEventListener("keydown", (e) => {
      const items = list.querySelectorAll(".search-drop-item");
      if (e.key === "ArrowDown" && items.length) {
        e.preventDefault();
        selectedIdx = (selectedIdx + 1) % items.length;
        items.forEach((el, i) => el.classList.toggle("is-selected", i === selectedIdx));
      } else if (e.key === "ArrowUp" && items.length) {
        e.preventDefault();
        selectedIdx = (selectedIdx - 1 + items.length) % items.length;
        items.forEach((el, i) => el.classList.toggle("is-selected", i === selectedIdx));
      } else if (e.key === "Enter" && selectedIdx >= 0 && items[selectedIdx]) {
        e.preventDefault();
        const a = items[selectedIdx].querySelector("a");
        if (a) window.location.href = a.href;
      } else if (e.key === "Escape") {
        drop.classList.add("hidden");
        input.blur();
      }
    });

    if (form) {
      form.addEventListener("submit", (e) => {
        e.preventDefault();
        const q = input.value.trim();
        if (q) window.location.href = `/search/?s=${encodeURIComponent(q)}`;
      });
    }

    drop.querySelectorAll(".search-drop-tab").forEach((tab) => {
      tab.addEventListener("click", (e) => {
        e.stopPropagation();
        activeType = tab.dataset.type;
        drop.querySelectorAll(".search-drop-tab").forEach((t) => t.classList.toggle("active", t === tab));
        render();
      });
    });

    document.addEventListener("keydown", (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        input.focus();
        input.select();
      }
    });

    drop.addEventListener("click", (e) => e.stopPropagation());
    input.addEventListener("click", (e) => e.stopPropagation());
  }

  // ---------- Full Search Page ----------
  function initSearchPage() {
    const input = document.getElementById("full-search-input");
    const form = document.getElementById("full-search-form");
    const resultsEl = document.getElementById("full-search-results");
    const countEl = document.getElementById("full-search-count");
    if (!input || !resultsEl) return;

    let activeType = "all";
    const params = new URLSearchParams(window.location.search);
    const initialQ = params.get("s") || "";
    input.value = initialQ;

    async function runSearch() {
      const q = input.value.trim();
      if (!q) {
        countEl.textContent = "请输入关键词开始搜索。";
        resultsEl.innerHTML = "";
        return;
      }
      const data = await ensureSearchIndex();
      const hits = queryItems(data, q, activeType);
      countEl.textContent = `找到 ${hits.length} 条与「${q}」相关的结果`;
      if (!hits.length) {
        resultsEl.innerHTML = '<div class="search-result-card"><p>没有匹配的结果，换个关键词试试吧。</p></div>';
        return;
      }
      resultsEl.innerHTML = hits
        .map((item) => {
          const typeLabel = item.type === "cross" ? "时光机" : item.type === "page" ? "页面" : (item.category_name || "文章");
          return `<div class="search-result-card">
            <h3><a href="${escapeHtml(item.url)}">${highlightText(item.title || "时光机动态", q)}</a></h3>
            <p>${highlightText(makeSnippet(item, q), q)}</p>
            <div class="search-drop-meta">${escapeHtml((item.date || "").slice(0, 10))} · ${escapeHtml(typeLabel)}</div>
          </div>`;
        })
        .join("");
    }

    document.querySelectorAll(".search-page-tab").forEach((btn) => {
      btn.addEventListener("click", () => {
        activeType = btn.dataset.type;
        document.querySelectorAll(".search-page-tab").forEach((b) => b.classList.toggle("active", b === btn));
        runSearch();
      });
    });

    if (form) {
      form.addEventListener("submit", (e) => {
        e.preventDefault();
        const url = new URL(window.location.href);
        url.searchParams.set("s", input.value.trim());
        window.history.replaceState({}, "", url.toString());
        runSearch();
      });
    }

    input.addEventListener("input", () => runSearch());
    if (initialQ) runSearch();
  }

  // ---------- ECharts 5 Statistics Drawer ----------
  function disposeCharts() {
    chartInstances.forEach((c) => { try { c.dispose(); } catch {} });
    chartInstances = [];
  }

  function renderAllCharts(data) {
    if (!window.echarts) return;
    disposeCharts();
    const dark = document.documentElement.classList.contains("dark");
    const theme = dark ? "dark" : undefined;
    const bg = "transparent";
    const textColor = dark ? "#DDD6CB" : "#3A352E";
    const axisColor = dark ? "#5C5347" : "#C7B299";
    const splitLineColor = dark ? "#332E28" : "#ECE5D8";
    const heatColors = dark
      ? ["#2A2621", "#4A3A2A", "#7A5836", "#A67748", "#D2A679"]
      : ["#F2EDE2", "#E6D5BC", "#CFA982", "#A97849", "#7D532B"];

    // 1. Calendar Heatmap
    const calEl = document.getElementById("post-calendar");
    if (calEl && data.post_calendar) {
      const c = echarts.init(calEl, theme);
      const series = data.post_calendar.series || [];
      const range = data.post_calendar.range || (series.length ? [series[0][0], series[series.length - 1][0]] : undefined);
      c.setOption({
        backgroundColor: bg,
        tooltip: {
          position: "top",
          formatter: (p) => `${p.data[0]}<br/>动态数：<b>${p.data[1]}</b>`,
        },
        visualMap: {
          min: 0, max: 4, show: false,
          inRange: { color: heatColors },
        },
        calendar: {
          top: 32, left: 32, right: 16, bottom: 16,
          cellSize: ["auto", 15],
          range: range,
          itemStyle: { borderWidth: 2, borderColor: dark ? "#221F1B" : "#FAF8F3" },
          splitLine: { lineStyle: { color: dark ? "#4A4339" : "#DFD6C5", width: 1 } },
          yearLabel: { show: false },
          monthLabel: { nameMap: "cn", color: textColor },
          dayLabel: { nameMap: "cn", firstDay: 1, color: textColor },
        },
        series: [{ type: "heatmap", coordinateSystem: "calendar", data: series }],
      });
      chartInstances.push(c);
    }

    // 2. Category Radar
    const radarEl = document.getElementById("category-radar");
    if (radarEl && data.category_radar) {
      const c = echarts.init(radarEl, theme);
      c.setOption({
        backgroundColor: bg,
        tooltip: {},
        radar: {
          indicator: data.category_radar.indicator,
          radius: "66%",
          axisName: { color: textColor },
          splitArea: { areaStyle: { color: dark ? ["rgba(200,155,110,0.06)", "rgba(200,155,110,0.02)"] : ["rgba(140,98,57,0.06)", "rgba(255,254,250,0.6)"] } },
        },
        series: [{
          type: "radar",
          data: [{
            value: data.category_radar.series,
            name: "文章分类",
            areaStyle: { color: dark ? "rgba(200,155,110,0.32)" : "rgba(140,98,57,0.28)" },
            lineStyle: { color: dark ? "#C89B6E" : "#8C6239", width: 2 },
            itemStyle: { color: dark ? "#C89B6E" : "#8C6239" },
          }],
        }],
      });
      chartInstances.push(c);
    }

    // 3. Monthly Posts Line Chart
    const postsEl = document.getElementById("posts-chart");
    if (postsEl && data.post_chart) {
      const c = echarts.init(postsEl, theme);
      c.setOption({
        backgroundColor: bg,
        tooltip: { trigger: "axis" },
        grid: { top: 24, right: 16, bottom: 28, left: 36 },
        xAxis: {
          type: "category",
          data: data.post_chart.xAxis,
          axisLine: { lineStyle: { color: axisColor } },
          axisLabel: { color: textColor, fontSize: 11 },
        },
        yAxis: {
          type: "value",
          minInterval: 1,
          axisLabel: { color: textColor },
          splitLine: { lineStyle: { color: splitLineColor } },
        },
        series: [{
          name: "文章数",
          type: "line",
          smooth: true,
          data: data.post_chart.series,
          lineStyle: { color: dark ? "#7FA392" : "#4A6B5D", width: 2.5 },
          itemStyle: { color: dark ? "#7FA392" : "#4A6B5D" },
          areaStyle: {
            color: new echarts.graphic.LinearGradient(0, 0, 0, 1, [
              { offset: 0, color: dark ? "rgba(127,163,146,0.35)" : "rgba(74,107,93,0.28)" },
              { offset: 1, color: "rgba(74,107,93,0.02)" },
            ]),
          },
        }],
      });
      chartInstances.push(c);
    }

    // 4. Categories Pie Chart
    const catsEl = document.getElementById("categories-chart");
    if (catsEl && data.categories_chart) {
      const c = echarts.init(catsEl, theme);
      c.setOption({
        backgroundColor: bg,
        color: ["#4A6B5D", "#8C6239", "#B87B3B"],
        tooltip: { trigger: "item", formatter: "{b}：{c} 篇 ({d}%)" },
        legend: { bottom: 0, textStyle: { color: textColor, fontSize: 12 } },
        series: [{
          name: "分类",
          type: "pie",
          radius: ["40%", "68%"],
          center: ["50%", "44%"],
          label: { color: textColor, formatter: "{b}\n{c}篇" },
          data: data.categories_chart.indicator,
        }],
      });
      chartInstances.push(c);
    }

    // 5. Top Tags Bar Chart
    const tagsEl = document.getElementById("tags-chart");
    if (tagsEl && data.tags_chart) {
      const c = echarts.init(tagsEl, theme);
      c.setOption({
        backgroundColor: bg,
        tooltip: { trigger: "axis", axisPointer: { type: "shadow" } },
        grid: { top: 20, right: 16, bottom: 48, left: 36 },
        xAxis: {
          type: "category",
          data: data.tags_chart.indicator,
          axisLine: { lineStyle: { color: axisColor } },
          axisLabel: { color: textColor, fontSize: 11, rotate: 28 },
        },
        yAxis: {
          type: "value",
          minInterval: 1,
          axisLabel: { color: textColor },
          splitLine: { lineStyle: { color: splitLineColor } },
        },
        series: [{
          name: "文章数",
          type: "bar",
          barMaxWidth: 28,
          data: data.tags_chart.series,
          itemStyle: {
            borderRadius: [4, 4, 0, 0],
            color: (p) => ["#8C6239", "#4A6B5D", "#A67C52", "#6B8073", "#B87B3B", "#7C6450", "#5C7667", "#9C7A5B", "#A64B41", "#8E8272"][p.dataIndex % 10],
          },
        }],
      });
      chartInstances.push(c);
    }
  }

  function initStatsDrawer() {
    const btn = document.getElementById("statistic-pane-btn");
    const drawer = document.getElementById("stats-drawer");
    const closeBtn = document.getElementById("stats-close-btn");
    if (!btn || !drawer) return;

    async function open() {
      drawer.classList.remove("hidden");
      btn.classList.add("active");
      try {
        if (!statsCache) {
          const r = await fetch("/stats.json");
          statsCache = await r.json();
        }
        if (!echartsLoaded) {
          await loadScript("https://cdn.jsdelivr.net/npm/echarts@5/dist/echarts.min.js");
          echartsLoaded = true;
        }
        renderAllCharts(statsCache);
      } catch {
        drawer.querySelectorAll(".chart-box").forEach((el) => {
          el.textContent = "图表加载失败，请检查网络连接";
        });
      }
    }

    function close() {
      drawer.classList.add("hidden");
      btn.classList.remove("active");
    }

    btn.addEventListener("click", (e) => {
      e.stopPropagation();
      if (drawer.classList.contains("hidden")) open();
      else close();
    });
    if (closeBtn) closeBtn.addEventListener("click", close);

    window.addEventListener("resize", () => {
      chartInstances.forEach((c) => { try { c.resize(); } catch {} });
    });
  }

  // ---------- Header Popovers & Mobile Nav ----------
  function closeAllPopovers() {
    document.querySelectorAll(".header-popover, #search-dropdown, #settings-drawer").forEach((el) => el.classList.add("hidden"));
  }

  function initPopoversAndNav() {
    document.querySelectorAll("[data-popover-target]").forEach((btn) => {
      btn.addEventListener("click", (e) => {
        e.stopPropagation();
        const target = document.getElementById(btn.dataset.popoverTarget);
        if (!target) return;
        const willOpen = target.classList.contains("hidden");
        closeAllPopovers();
        if (willOpen) {
          target.classList.remove("hidden");
          if (btn.id === "tm-popover-btn") {
            const badge = document.getElementById("tm-new-badge");
            if (badge) {
              badge.classList.add("hidden");
              localStorage.setItem(STORAGE_KEY_TM_READ, btn.dataset.latestTs || String(Date.now()));
            }
          }
        }
      });
    });

    // Hide "新" badge if already viewed latest saying
    const tmBtn = document.getElementById("tm-popover-btn");
    const badge = document.getElementById("tm-new-badge");
    if (tmBtn && badge) {
      const readTs = localStorage.getItem(STORAGE_KEY_TM_READ);
      if (readTs && readTs === tmBtn.dataset.latestTs) badge.classList.add("hidden");
    }

    document.querySelectorAll(".header-popover").forEach((p) => p.addEventListener("click", (e) => e.stopPropagation()));
    document.addEventListener("click", closeAllPopovers);

    // Mobile menu toggle
    const mobileBtn = document.getElementById("mobile-menu-btn");
    if (mobileBtn) {
      mobileBtn.addEventListener("click", (e) => {
        e.stopPropagation();
        document.body.classList.toggle("mobile-nav-open");
      });
    }

    // Submenu accordion clicks
    document.querySelectorAll(".nav-item.has-sub > .nav-link").forEach((trigger) => {
      trigger.addEventListener("click", (e) => {
        const isMobile = window.innerWidth <= 768;
        const isLeft = !document.body.classList.contains("aside-dock");
        if (isMobile || isLeft) {
          e.preventDefault();
          trigger.parentElement.classList.toggle("open");
        }
      });
    });
  }

  // ---------- Notice Banner ----------
  function initNoticeBanner() {
    const banner = document.getElementById("notice-banner");
    const closeBtn = document.getElementById("notice-close-btn");
    if (!banner) return;
    if (localStorage.getItem(STORAGE_KEY_NOTICE) === banner.dataset.noticeKey) {
      banner.classList.add("hidden");
      return;
    }
    if (closeBtn) {
      closeBtn.addEventListener("click", () => {
        banner.classList.add("hidden");
        localStorage.setItem(STORAGE_KEY_NOTICE, banner.dataset.noticeKey || "1");
      });
    }
  }

  // ---------- Right Sidebar Tabs & Random Posts ----------
  function initSidebarWidgets() {
    const tabBtns = document.querySelectorAll(".sidebar-tab-btn");
    tabBtns.forEach((btn) => {
      btn.addEventListener("click", () => {
        const targetId = btn.dataset.tabTarget;
        const card = btn.closest(".sidebar-card");
        card.querySelectorAll(".sidebar-tab-btn").forEach((b) => b.classList.toggle("active", b === btn));
        card.querySelectorAll(".sidebar-tab-pane").forEach((p) => p.classList.toggle("active", p.id === targetId));
        if (targetId === "tab-random") shuffleRandomPosts();
      });
    });

    const shuffleBtn = document.getElementById("shuffle-random-btn");
    if (shuffleBtn) shuffleBtn.addEventListener("click", () => shuffleRandomPosts(true));
  }

  async function shuffleRandomPosts(force) {
    const list = document.getElementById("random-posts-list");
    if (!list) return;
    if (!force && list.dataset.loaded === "1") return;
    const data = await ensureSearchIndex();
    const posts = data.filter((d) => d.type === "post");
    if (!posts.length) return;
    const copy = posts.slice();
    for (let i = copy.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [copy[i], copy[j]] = [copy[j], copy[i]];
    }
    list.innerHTML = copy.slice(0, 5).map((p, idx) => {
      const num = String(idx + 1).padStart(2, "0");
      return `<li>
        <span class="rank-num">${num}</span>
        <div class="rank-body">
          <a href="${escapeHtml(p.url)}" class="rank-title">${escapeHtml(p.title)}</a>
          <div class="rank-meta">${p.comments_count || 0} 条评论</div>
        </div>
      </li>`;
    }).join("");
    list.dataset.loaded = "1";
  }

  // ---------- Scroll to Top ----------
  function initScrollTop() {
    const btn = document.getElementById("scroll-top-btn");
    if (!btn) return;
    btn.addEventListener("click", () => window.scrollTo({ top: 0, behavior: "smooth" }));
    window.addEventListener("scroll", () => {
      btn.style.opacity = window.scrollY > 240 ? "1" : "0.4";
    }, { passive: true });
  }

  // ---------- Article TOC & Scroll-Spy ----------
  function initTOC() {
    const content = document.getElementById("post-content");
    const tocCard = document.getElementById("toc-card");
    const tocContainer = document.getElementById("toc-container");
    if (!content || !tocCard || !tocContainer) return;

    const headings = Array.from(content.querySelectorAll("h1, h2, h3, h4")).filter((h) => h.textContent.trim().length > 0 && !h.closest(".collapse-panel"));
    if (!headings.length) {
      tocCard.classList.add("hidden");
      return;
    }

    const used = new Set();
    headings.forEach((h, i) => {
      if (!h.id || used.has(h.id)) {
        h.id = `heading-${i + 1}`;
      }
      used.add(h.id);
    });

    const minLevel = Math.min(...headings.map((h) => parseInt(h.tagName.substring(1), 10)));
    const ul = document.createElement("ul");
    ul.className = "toc-list";
    headings.forEach((h) => {
      const level = parseInt(h.tagName.substring(1), 10) - minLevel + 1;
      const li = document.createElement("li");
      li.className = `toc-level-${level}`;
      const a = document.createElement("a");
      a.href = `#${h.id}`;
      a.textContent = h.textContent.trim();
      li.appendChild(a);
      ul.appendChild(li);
    });
    tocContainer.innerHTML = "";
    tocContainer.appendChild(ul);
    tocCard.classList.remove("hidden");

    const links = Array.from(ul.querySelectorAll("a"));
    if ("IntersectionObserver" in window) {
      const io = new IntersectionObserver((entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            links.forEach((a) => a.classList.toggle("active", a.getAttribute("href") === `#${entry.target.id}`));
          }
        }
      }, { rootMargin: "-10% 0px -75% 0px" });
      headings.forEach((h) => io.observe(h));
    }
  }

  // ---------- Collapsible Panels ----------
  function initCollapsePanels() {
    document.querySelectorAll(".collapse-panel .panel-heading").forEach((heading) => {
      heading.addEventListener("click", () => {
        const panel = heading.closest(".collapse-panel");
        if (!panel) return;
        const willOpen = !panel.classList.contains("is-open");
        panel.classList.toggle("is-open", willOpen);
        heading.setAttribute("aria-expanded", willOpen ? "true" : "false");
        const content = panel.querySelector(".collapse-content");
        if (content) content.classList.toggle("in", willOpen);
      });
    });
  }

  // ---------- Code Blocks & Highlight.js ----------
  function initCodeBlocks() {
    const content = document.getElementById("post-content");
    if (!content) return;
    const pres = content.querySelectorAll("pre");
    if (!pres.length) return;

    pres.forEach((pre) => {
      if (pre.closest(".code-block-wrap")) return;
      const code = pre.querySelector("code");
      let lang = "code";
      if (code) {
        const m = (code.className || "").match(/(?:language|lang)-([a-zA-Z0-9_+#-]+)/);
        if (m) lang = m[1];
      }
      const wrap = document.createElement("div");
      wrap.className = "code-block-wrap";
      const header = document.createElement("div");
      header.className = "code-block-header";
      header.innerHTML = `<span class="code-mac-dots"><span class="dot-r"></span><span class="dot-y"></span><span class="dot-g"></span></span>
        <span class="code-lang-label">${escapeHtml(lang)}</span>
        <button type="button" class="code-copy-btn">复制</button>`;
      pre.parentNode.insertBefore(wrap, pre);
      wrap.appendChild(header);
      wrap.appendChild(pre);

      const copyBtn = header.querySelector(".code-copy-btn");
      copyBtn.addEventListener("click", () => {
        const text = (code || pre).innerText;
        navigator.clipboard?.writeText(text).then(() => {
          copyBtn.textContent = "已复制";
          showToast("代码已复制到剪贴板");
          setTimeout(() => (copyBtn.textContent = "复制"), 1600);
        }).catch(() => showToast("复制失败，请手动选中复制"));
      });
    });

    // Also wrap bare tables for mobile scroll
    content.querySelectorAll("table").forEach((tbl) => {
      if (!tbl.closest(".table-scroll")) {
        const div = document.createElement("div");
        div.className = "table-scroll";
        tbl.parentNode.insertBefore(div, tbl);
        div.appendChild(tbl);
      }
    });

    // Load highlight.js dynamically if code exists
    if (window.hljs) {
      content.querySelectorAll("pre code").forEach((el) => window.hljs.highlightElement(el));
    } else {
      loadScript("https://cdn.jsdelivr.net/gh/highlightjs/cdn-release@11.9.0/build/highlight.min.js")
        .then(() => {
          if (window.hljs) content.querySelectorAll("pre code").forEach((el) => window.hljs.highlightElement(el));
        })
        .catch(() => {});
    }
  }

  // ---------- Image Lightbox & Captions ----------
  function initLightbox() {
    let overlay = document.getElementById("lightbox-overlay");
    if (!overlay) {
      overlay = document.createElement("div");
      overlay.id = "lightbox-overlay";
      overlay.className = "lightbox-overlay hidden";
      overlay.innerHTML = `<button type="button" class="lightbox-close" aria-label="关闭">&times;</button>
        <img alt="" src="">
        <div class="lightbox-caption"></div>`;
      document.body.appendChild(overlay);
      overlay.addEventListener("click", () => overlay.classList.add("hidden"));
      document.addEventListener("keydown", (e) => {
        if (e.key === "Escape") overlay.classList.add("hidden");
      });
    }
    const imgEl = overlay.querySelector("img");
    const capEl = overlay.querySelector(".lightbox-caption");

    document.querySelectorAll("#post-content img, .tm-card-body img").forEach((img) => {
      if (img.alt && img.closest("#post-content") && !img.nextElementSibling?.classList.contains("img-caption")) {
        const cap = document.createElement("div");
        cap.className = "img-caption";
        cap.textContent = img.alt;
        img.insertAdjacentElement("afterend", cap);
      }
      img.addEventListener("click", () => {
        imgEl.src = img.currentSrc || img.src;
        capEl.textContent = img.alt || "";
        overlay.classList.remove("hidden");
      });
    });
  }

  // ---------- Article Toolbar: Font Size, TTS, Reading Mode ----------
  function initArticleTools() {
    const fontBtn = document.getElementById("btn-font-size");
    if (fontBtn) {
      fontBtn.addEventListener("click", () => {
        fontStep = (fontStep + 1) % fontSizes.length;
        document.documentElement.style.setProperty("--article-font-size", fontSizes[fontStep]);
        showToast(`正文字号已切换为 ${fontSizes[fontStep]}`);
      });
    }

    const speechBtn = document.getElementById("btn-speech");
    if (speechBtn) {
      speechBtn.addEventListener("click", () => {
        if (!("speechSynthesis" in window)) {
          return showToast("当前浏览器不支持语音朗读");
        }
        if (speechState.active) {
          window.speechSynthesis.cancel();
          speechState.active = false;
          speechBtn.classList.remove("active");
          showToast("已停止朗读");
          return;
        }
        const content = document.getElementById("post-content");
        const title = document.querySelector(".essay-title, .article-title");
        if (!content) return;
        const text = ((title ? title.childNodes[0]?.textContent : "") + "。" + content.innerText).slice(0, 8000);
        const u = new SpeechSynthesisUtterance(text);
        u.lang = "zh-CN";
        u.onend = () => {
          speechState.active = false;
          speechBtn.classList.remove("active");
        };
        window.speechSynthesis.cancel();
        window.speechSynthesis.speak(u);
        speechState.active = true;
        speechBtn.classList.add("active");
        showToast("开始朗读文章（再次点击停止）");
      });
    }

    const readBtn = document.getElementById("btn-read-mode");
    if (readBtn) {
      readBtn.addEventListener("click", () => {
        const content = document.getElementById("post-content");
        const title = document.querySelector(".essay-title, .article-title");
        if (!content) return;
        let overlay = document.getElementById("reading-mode-overlay");
        if (!overlay) {
          overlay = document.createElement("div");
          overlay.id = "reading-mode-overlay";
          overlay.className = "reading-mode-overlay";
          overlay.innerHTML = `<button type="button" class="reading-mode-close">退出阅读模式 (ESC)</button>
            <div class="reading-mode-inner entry-content"></div>`;
          document.body.appendChild(overlay);
          overlay.querySelector(".reading-mode-close").addEventListener("click", () => overlay.classList.add("hidden"));
          document.addEventListener("keydown", (e) => {
            if (e.key === "Escape") overlay.classList.add("hidden");
          });
        }
        const inner = overlay.querySelector(".reading-mode-inner");
        const titleText = title ? title.childNodes[0]?.textContent?.trim() : "";
        inner.innerHTML = `<h1>${escapeHtml(titleText)}</h1>${content.innerHTML}`;
        overlay.classList.remove("hidden");
      });
    }
  }

  // ---------- Share Buttons ----------
  function initShareButtons() {
    document.querySelectorAll("[data-share]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const kind = btn.dataset.share;
        const url = window.location.href;
        const title = document.title;
        if (kind === "copy") {
          navigator.clipboard?.writeText(url).then(() => showToast("文章链接已复制")).catch(() => showToast(url));
        } else if (kind === "weibo") {
          window.open(`https://service.weibo.com/share/share.php?url=${encodeURIComponent(url)}&title=${encodeURIComponent(title)}`, "_blank", "noopener");
        } else if (kind === "qzone") {
          window.open(`https://sns.qzone.qq.com/cgi-bin/qzshare/cgi_qzshare_onekey?url=${encodeURIComponent(url)}&title=${encodeURIComponent(title)}`, "_blank", "noopener");
        }
      });
    });
  }

  // ---------- Like Buttons ----------
  function initLikes() {
    const likesMap = loadJSON(STORAGE_KEY_LIKES, {});

    document.querySelectorAll("[data-like-key]").forEach((btn) => {
      const key = btn.dataset.likeKey;
      const base = parseInt(btn.dataset.baseCount || "0", 10) || 0;
      const countEl = btn.querySelector(".like-count-val");

      function update() {
        const liked = !!likesMap[key];
        btn.classList.toggle("is-liked", liked);
        if (countEl) countEl.textContent = String(base + (liked ? 1 : 0));
      }
      update();

      btn.addEventListener("click", () => {
        likesMap[key] = !likesMap[key];
        saveJSON(STORAGE_KEY_LIKES, likesMap);
        update();
        showToast(likesMap[key] ? "点赞成功 ❤️" : "已取消点赞");
      });
    });
  }

  // ---------- Comments Composer & Local Persistence ----------
  function initComments() {
    const form = document.getElementById("local-comment-form");
    if (!form) return;

    const postUrl = form.dataset.postUrl || window.location.pathname;
    const textarea = document.getElementById("comment-textarea");
    const authorInput = document.getElementById("comment-author");
    const emailInput = document.getElementById("comment-email");
    const urlInput = document.getElementById("comment-url");
    const parentInput = document.getElementById("comment-parent-id");
    const replyTitle = document.getElementById("reply-target-label");
    const cancelReplyBtn = document.getElementById("cancel-reply-btn");
    const emojiBtn = document.getElementById("emoji-toggle-btn");
    const emojiPicker = document.getElementById("emoji-picker");
    const diceBtn = document.getElementById("random-nick-btn");
    const listEl = document.getElementById("comments-list");

    // Populate emoji picker
    if (emojiPicker) {
      emojiPicker.innerHTML = EMOJI_LIST.map((em) => `<button type="button" data-emoji="${em}">${em}</button>`).join("");
      emojiPicker.querySelectorAll("button").forEach((b) => {
        b.addEventListener("click", () => {
          textarea.value += b.dataset.emoji;
          textarea.focus();
          emojiPicker.classList.add("hidden");
        });
      });
    }
    if (emojiBtn && emojiPicker) {
      emojiBtn.addEventListener("click", (e) => {
        e.stopPropagation();
        emojiPicker.classList.toggle("hidden");
      });
      document.addEventListener("click", () => emojiPicker.classList.add("hidden"));
      emojiPicker.addEventListener("click", (e) => e.stopPropagation());
    }

    if (diceBtn && authorInput) {
      diceBtn.addEventListener("click", () => {
        authorInput.value = RANDOM_NAMES[Math.floor(Math.random() * RANDOM_NAMES.length)];
      });
    }

    // Restore commenter profile
    const savedProfile = loadJSON("felix668_commenter", {});
    if (savedProfile.author && authorInput) authorInput.value = savedProfile.author;
    if (savedProfile.email && emailInput) emailInput.value = savedProfile.email;
    if (savedProfile.url && urlInput) urlInput.value = savedProfile.url;

    // Wire reply buttons
    function bindReplyButtons(scope) {
      scope.querySelectorAll(".reply-btn[data-reply-id]").forEach((btn) => {
        btn.addEventListener("click", () => {
          parentInput.value = btn.dataset.replyId;
          replyTitle.textContent = `回复 ${btn.dataset.replyAuthor}：`;
          cancelReplyBtn.classList.remove("hidden");
          textarea.focus();
          form.scrollIntoView({ behavior: "smooth", block: "center" });
        });
      });
    }
    bindReplyButtons(document);

    if (cancelReplyBtn) {
      cancelReplyBtn.addEventListener("click", () => {
        parentInput.value = "";
        replyTitle.textContent = "发表评论";
        cancelReplyBtn.classList.add("hidden");
      });
    }

    // Render locally submitted comments
    function renderLocalComment(c) {
      const li = document.createElement("li");
      li.className = "comment-item";
      li.id = c.id;
      const initial = (c.author || "友").charAt(0);
      li.innerHTML = `<div class="comment-row">
        <div class="comment-avatar-wrap" style="background:${makeColor(c.author)}">${escapeHtml(initial)}</div>
        <div class="comment-main">
          <div class="comment-header">
            <span class="comment-author">${c.url ? `<a href="${escapeHtml(c.url)}" target="_blank" rel="noopener nofollow">${escapeHtml(c.author)}</a>` : escapeHtml(c.author)}</span>
            <span class="local-badge">本地</span>
          </div>
          <div class="comment-time">${escapeHtml(c.date)}</div>
          <div class="comment-body-text"><p>${escapeHtml(c.text).replace(/\n/g, "<br>")}</p></div>
        </div>
      </div>`;

      if (c.parentId) {
        const parentLi = document.getElementById(c.parentId);
        if (parentLi) {
          let childUl = parentLi.querySelector(":scope > ul.comment-children-list");
          if (!childUl) {
            childUl = document.createElement("ul");
            childUl.className = "comment-children-list";
            parentLi.appendChild(childUl);
          }
          childUl.appendChild(li);
          return;
        }
      }
      if (listEl) listEl.appendChild(li);
    }

    const allLocal = loadJSON(STORAGE_KEY_LOCAL_COMMENTS, {});
    const pageLocals = allLocal[postUrl] || [];
    pageLocals.forEach(renderLocalComment);

    form.addEventListener("submit", (e) => {
      e.preventDefault();
      const text = textarea.value.trim();
      const author = authorInput.value.trim();
      const email = emailInput.value.trim();
      const url = urlInput.value.trim();
      if (!text) return showToast("必须填写评论内容");
      if (!author) return showToast("必须填写昵称或姓名");
      if (!email) return showToast("必须填写电子邮箱地址");

      saveJSON("felix668_commenter", { author, email, url });
      const now = new Date();
      const dateStr = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")} ${String(now.getHours()).padStart(2, "0")}:${String(now.getMinutes()).padStart(2, "0")}`;
      const newComment = {
        id: "local-comment-" + Date.now(),
        parentId: parentInput.value || "",
        author,
        email,
        url,
        text,
        date: dateStr,
      };
      allLocal[postUrl] = allLocal[postUrl] || [];
      allLocal[postUrl].push(newComment);
      saveJSON(STORAGE_KEY_LOCAL_COMMENTS, allLocal);
      renderLocalComment(newComment);

      textarea.value = "";
      parentInput.value = "";
      replyTitle.textContent = "发表评论";
      cancelReplyBtn.classList.add("hidden");
      showToast("评论已发布（当前静态模式保存在本地浏览器）");
    });
  }

  // ---------- Cross (Time Machine) Interactive Filter & Replies ----------
  function initCrossPage() {
    const timeline = document.getElementById("tm-timeline");
    if (!timeline) return;

    const entries = Array.from(timeline.querySelectorAll(".tm-entry"));
    const searchInput = document.getElementById("cross-filter-input");
    const tagBtns = document.querySelectorAll(".cross-tag-item");

    let activeTag = "__all__";
    function filterEntries() {
      const q = (searchInput?.value || "").trim().toLowerCase();
      entries.forEach((el) => {
        const text = (el.dataset.text || "").toLowerCase();
        const tags = (el.dataset.tags || "").split(",");
        const tagOk = activeTag === "__all__" || (activeTag === "__private__" ? el.dataset.private === "1" : tags.includes(activeTag));
        const qOk = !q || text.includes(q);
        el.classList.toggle("hidden", !(tagOk && qOk));
      });
    }

    if (searchInput) searchInput.addEventListener("input", filterEntries);
    tagBtns.forEach((btn) => {
      btn.addEventListener("click", () => {
        activeTag = btn.dataset.tag;
        tagBtns.forEach((b) => b.classList.toggle("active", b === btn));
        filterEntries();
      });
    });

    // Local replies on sayings
    const repliesMap = loadJSON(STORAGE_KEY_LOCAL_CROSS_REPLIES, {});
    entries.forEach((el) => {
      const coid = el.dataset.coid;
      const list = el.querySelector(".tm-replies-list");
      const toggleBtn = el.querySelector(".tm-reply-toggle");
      const box = el.querySelector(".tm-reply-box");
      const form = el.querySelector(".tm-reply-form");

      function renderReplies() {
        const items = repliesMap[coid] || [];
        if (list) {
          list.innerHTML = items.map((r) => `<li><b>${escapeHtml(r.author)}</b>：${escapeHtml(r.text)} <span class="tm-date">${escapeHtml(r.date)}</span></li>`).join("");
        }
      }
      renderReplies();

      if (toggleBtn && box) {
        toggleBtn.addEventListener("click", () => {
          box.classList.toggle("hidden");
          if (!box.classList.contains("hidden")) {
            box.querySelector("input")?.focus();
          }
        });
      }
      if (form) {
        form.addEventListener("submit", (e) => {
          e.preventDefault();
          const input = form.querySelector('input[name="reply_text"]');
          const text = (input?.value || "").trim();
          if (!text) return;
          const now = new Date();
          const dateStr = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
          repliesMap[coid] = repliesMap[coid] || [];
          repliesMap[coid].push({ author: "访客", text, date: dateStr });
          saveJSON(STORAGE_KEY_LOCAL_CROSS_REPLIES, repliesMap);
          input.value = "";
          renderReplies();
          showToast("回应已保存（本地浏览器）");
        });
      }
    });
  }

  // ---------- Avatar Fallback ----------
  function initAvatarFallbacks() {
    document.querySelectorAll("img[data-fallback-name]").forEach((img) => {
      img.addEventListener("error", () => {
        const name = img.dataset.fallbackName || "友";
        const parent = img.parentElement;
        if (parent) {
          parent.style.background = makeColor(name);
          parent.textContent = name.charAt(0);
        }
      }, { once: true });
    });
  }

  // ---------- Boot ----------
  document.addEventListener("DOMContentLoaded", () => {
    initSettings();
    initGreetingAndBlogInfo();
    initPopoversAndNav();
    initNoticeBanner();
    initHeaderSearch();
    initSearchPage();
    initStatsDrawer();
    initSidebarWidgets();
    initScrollTop();
    initCollapsePanels();
    initCodeBlocks();
    initTOC();
    initLightbox();
    initArticleTools();
    initShareButtons();
    initLikes();
    initComments();
    initCrossPage();
    initAvatarFallbacks();
  });
})();
