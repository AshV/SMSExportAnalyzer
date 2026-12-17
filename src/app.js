(function () {
  'use strict';

  var P = window.SMSParser;
  var A = window.SMSAnalyzer;
  var C = window.SMSCharts;
  var esc = P.escapeHtml;

  var STORAGE_THEME = 'smsa_theme';
  var STORAGE_CONFIG = 'smsa_config_v2';
  var STORAGE_NOTES = 'smsa_notes_v1';
  var STORAGE_SYNC_SCROLL = 'smsa_sync_scroll';
  var VIRT_OVERSCAN_PX = 700;
  var PRINT_ALL_LIMIT = 2500;
  var MONTH_LABELS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

  var SUN_ICON = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="12" cy="12" r="5"/><line x1="12" y1="1" x2="12" y2="3"/><line x1="12" y1="21" x2="12" y2="23"/><line x1="4.22" y1="4.22" x2="5.64" y2="5.64"/><line x1="18.36" y1="18.36" x2="19.78" y2="19.78"/><line x1="1" y1="12" x2="3" y2="12"/><line x1="21" y1="12" x2="23" y2="12"/><line x1="4.22" y1="19.78" x2="5.64" y2="18.36"/><line x1="18.36" y1="5.64" x2="19.78" y2="4.22"/></svg>';
  var MOON_ICON = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"/></svg>';

  var state = {
    rawFiles: [], // [{ fileName, text, sha256 }]
    fileNames: [],
    preamble: null,
    sha256: '',
    warnings: [],
    messages: [],
    msgById: {},
    analysis: null,
    analyticsScopeThread: 'all',
    analyticsScopeYear: 'all',
    analyticsScopeMonth: 'all',
    analyticsCache: null,
    notesMap: {}, // dedupeKey -> { bookmarked, tags: [], note }
    allNotesStore: loadJsonStorage(STORAGE_NOTES, {}),
    config: loadConfig(),
    privacy: { maskPhones: false, maskNames: false, maskHostile: false },
    activeTab: 'conversation',
    extractorTab: 'urls',
    viewMode: 'chat', // 'chat' | 'table'
    sortOrder: 'asc', // 'asc' | 'desc'
    selectedMsgId: null,
    selectedBurstId: null,
    syncScrollFilters: loadSyncScrollPref(),
    mobileFiltersOpen: false,
    filterBarHidden: false,
    lastScrollTop: 0,
    filterScrollCooldownUntil: 0,
    virtRafPending: false,
    vList: null,
    burstExplorerShowContext: false,
    burstExplorerShowTimeline: true,
    burstExplorerFilters: {
      threadKey: 'all',
      year: 'all',
      month: 'all',
      timeOfDay: 'all',
      pattern: 'all',
      category: 'all',
      sort: 'oldest'
    },
    pendingImportMode: 'replace',
    filters: defaultFilters(),
    lastFiltered: [],
    lastSearchRegex: null,
    toastTimer: null,
    resizeTimer: null
  };

  function defaultFilters() {
    return {
      threadKey: 'all',
      search: '',
      useRegex: false,
      direction: 'all',
      kind: 'all',
      timeOfDay: 'all',
      hourExact: null,
      weekdayExact: null,
      category: 'all',
      burstsOnly: false,
      burstId: null,
      bookmarkedOnly: false,
      year: 'all',
      month: 'all',
      dateFrom: '',
      dateTo: ''
    };
  }

  function loadSyncScrollPref() {
    try {
      var raw = localStorage.getItem(STORAGE_SYNC_SCROLL);
      if (raw === '1') return true;
      if (raw === '0') return false;
    } catch (_e) { /* ignore */ }
    return typeof window !== 'undefined' && window.innerWidth <= 780;
  }

  function loadJsonStorage(key, fallback) {
    try {
      var raw = localStorage.getItem(key);
      return raw ? JSON.parse(raw) : fallback;
    } catch (_e) {
      return fallback;
    }
  }

  function saveJsonStorage(key, value) {
    try {
      localStorage.setItem(key, JSON.stringify(value));
    } catch (_e) {
      // Storage unavailable or full — fail silently
    }
  }

  function loadConfig() {
    var saved = loadJsonStorage(STORAGE_CONFIG, null);
    return {
      sessionGapMinutes: (saved && saved.sessionGapMinutes) || 60,
      burstMinCount: (saved && saved.burstMinCount) || 5,
      burstWindowSeconds: (saved && saved.burstWindowSeconds) || 120,
      normalizePhones: saved && saved.normalizePhones !== undefined ? Boolean(saved.normalizePhones) : true,
      excludeStopwords: saved && saved.excludeStopwords !== undefined ? Boolean(saved.excludeStopwords) : true,
      minWordLength: (saved && saved.minWordLength) || 3,
      customStopwords: (saved && Array.isArray(saved.customStopwords)) ? saved.customStopwords : [],
      timeWindows: A.normalizeTimeWindows(saved && saved.timeWindows),
      categories: (saved && Array.isArray(saved.categories) && saved.categories.length)
        ? A.cloneCategories(saved.categories)
        : A.cloneCategories(A.DEFAULT_CATEGORIES)
    };
  }

  function persistConfig() {
    saveJsonStorage(STORAGE_CONFIG, state.config);
  }

  function persistNotes() {
    if (!state.sha256) return;
    state.allNotesStore[state.sha256] = state.notesMap;
    saveJsonStorage(STORAGE_NOTES, state.allNotesStore);
  }

  function getAnnotation(msg) {
    var entry = state.notesMap[msg.dedupeKey];
    if (!entry) return { bookmarked: false, tags: [], note: '' };
    return {
      bookmarked: Boolean(entry.bookmarked),
      tags: Array.isArray(entry.tags) ? entry.tags : [],
      note: entry.note || ''
    };
  }

  function updateAnnotation(msg, patch) {
    var cur = getAnnotation(msg);
    var next = {
      bookmarked: patch.bookmarked !== undefined ? patch.bookmarked : cur.bookmarked,
      tags: patch.tags !== undefined ? patch.tags : cur.tags,
      note: patch.note !== undefined ? patch.note : cur.note
    };
    if (!next.bookmarked && !next.tags.length && !next.note.trim()) {
      delete state.notesMap[msg.dedupeKey];
    } else {
      state.notesMap[msg.dedupeKey] = next;
    }
    persistNotes();
  }

  function getMaskers() {
    var terms = [];
    state.config.categories.forEach(function (c) {
      if (c.maskable && Array.isArray(c.keywords)) {
        terms = terms.concat(c.keywords);
      }
    });
    terms = terms.concat(A.REDACT_WORDS_EXTRA);
    return A.buildMaskers({
      maskPhones: state.privacy.maskPhones,
      maskNames: state.privacy.maskNames,
      maskHostile: state.privacy.maskHostile,
      hostileTerms: terms
    });
  }

  function $(id) { return document.getElementById(id); }

  function showToast(msg) {
    var el = $('toast');
    el.textContent = msg;
    el.classList.remove('hidden');
    clearTimeout(state.toastTimer);
    state.toastTimer = setTimeout(function () {
      el.classList.add('hidden');
    }, 2400);
  }

  function copyText(text, successMsg) {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(function () {
        showToast(successMsg || 'Copied to clipboard');
      }).catch(function () {
        fallbackCopy(text, successMsg);
      });
    } else {
      fallbackCopy(text, successMsg);
    }
  }

  function fallbackCopy(text, successMsg) {
    var ta = document.createElement('textarea');
    ta.value = text;
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    try {
      document.execCommand('copy');
      showToast(successMsg || 'Copied to clipboard');
    } catch (_e) {
      showToast('Copy failed — select manually');
    }
    document.body.removeChild(ta);
  }

  function downloadFile(content, fileName, mimeType) {
    var blob = new Blob([content], { type: mimeType });
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a');
    a.href = url;
    a.download = fileName;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
  }

  /* Theme */
  function initTheme() {
    var saved = null;
    try {
      saved = localStorage.getItem(STORAGE_THEME);
    } catch (_e) { /* ignore restricted storage */ }
    if (!saved) {
      saved = window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
    }
    applyTheme(saved);
  }

  function applyTheme(theme) {
    document.documentElement.setAttribute('data-theme', theme);
    try {
      localStorage.setItem(STORAGE_THEME, theme);
    } catch (_e) { /* ignore restricted storage */ }
    var icon = theme === 'dark' ? SUN_ICON : MOON_ICON;
    $('theme-btn').innerHTML = icon;
    $('landing-theme-btn').innerHTML = icon;
  }

  function toggleTheme() {
    var cur = document.documentElement.getAttribute('data-theme') === 'dark' ? 'dark' : 'light';
    applyTheme(cur === 'dark' ? 'light' : 'dark');
  }

  /* Highlighting + safe URL rendering */
  function highlightPlain(text, rx) {
    if (!rx) return esc(text);
    rx.lastIndex = 0;
    var out = '';
    var last = 0;
    var m;
    var guard = 0;
    while ((m = rx.exec(text)) !== null && guard++ < 200) {
      if (m[0].length === 0) { rx.lastIndex++; continue; }
      out += esc(text.slice(last, m.index)) + '<mark>' + esc(m[0]) + '</mark>';
      last = m.index + m[0].length;
    }
    out += esc(text.slice(last));
    return out;
  }

  function formatRichContent(text, rx) {
    var str = String(text || '');
    var urlRx = /https?:\/\/[^\s<>"{}|\\^`\[\]]+/gi;
    var out = '';
    var last = 0;
    var m;
    while ((m = urlRx.exec(str)) !== null) {
      var plainBefore = str.slice(last, m.index);
      out += highlightPlain(plainBefore, rx);
      var rawUrl = m[0];
      var trailing = '';
      var trimmed = rawUrl.replace(/[.,;:!?)]+$/, '');
      if (trimmed.length < rawUrl.length) {
        trailing = rawUrl.slice(trimmed.length);
      }
      out += '<a href="' + esc(trimmed) + '" target="_blank" rel="noopener noreferrer">' +
        highlightPlain(trimmed, rx) + '</a>' + highlightPlain(trailing, rx);
      last = m.index + rawUrl.length;
    }
    out += highlightPlain(str.slice(last), rx);
    return out;
  }

  function avatarGlyph(label) {
    var s = String(label || '?').trim();
    if (!s) return '?';
    // If string contains an emoji, prefer the first letter or first grapheme cleanly
    var chars = Array.from(s);
    return (chars[0] || '?').toUpperCase();
  }

  /* Loading & Parsing */
  function showLoadError(message) {
    var msg = String(message || 'Could not load file');
    var errEl = $('landing-error');
    if (errEl) {
      errEl.textContent = msg;
      errEl.classList.remove('hidden');
    }
    showToast(msg);
  }

  function clearLoadError() {
    var errEl = $('landing-error');
    if (errEl) {
      errEl.textContent = '';
      errEl.classList.add('hidden');
    }
  }

  function readFileAsText(file) {
    return new Promise(function (resolve, reject) {
      var reader = new FileReader();
      reader.onload = function () { resolve({ fileName: file.name, text: String(reader.result || '') }); };
      reader.onerror = function () { reject(new Error('Failed to read "' + file.name + '"')); };
      reader.readAsText(file, 'UTF-8');
    });
  }

  function handleFileList(fileList, mode) {
    var files = Array.prototype.slice.call(fileList || []);
    if (!files.length) return;
    clearLoadError();
    Promise.all(files.map(readFileAsText)).then(function (entries) {
      return ingestRawFiles(entries, mode || 'replace');
    }).catch(function (err) {
      showLoadError(err && err.message ? err.message : 'Could not load file');
    });
  }

  function ingestRawFiles(entries, mode) {
    clearLoadError();
    var warnings = [];
    var parsedList = [];
    for (var i = 0; i < entries.length; i++) {
      try {
        var res = P.parseSmsCsv(entries[i].text, {
          fileName: entries[i].fileName,
          normalizePhones: state.config.normalizePhones
        });
        parsedList.push(res);
        res.warnings.forEach(function (w) { warnings.push(entries[i].fileName + ': ' + w); });
      } catch (err) {
        showLoadError(err && err.message ? err.message : 'Invalid CSV file');
        return Promise.resolve();
      }
    }

    var combinedRaw = (mode === 'merge') ? state.rawFiles.slice() : [];
    var combinedHashInput = '';
    entries.forEach(function (e) { combinedRaw.push({ fileName: e.fileName, text: e.text }); });
    combinedHashInput = combinedRaw.map(function (f) { return f.fileName + '\n' + f.text; }).join('\n---FILE---\n');

    return P.sha256Hex(combinedHashInput).then(function (hash) {
      state.rawFiles = combinedRaw;
      state.sha256 = hash;
      state.fileNames = combinedRaw.map(function (f) { return f.fileName; });
      state.notesMap = state.allNotesStore[hash] ? JSON.parse(JSON.stringify(state.allNotesStore[hash])) : {};

      if (mode === 'merge' && state.messages.length) {
        var incomingAll = [];
        parsedList.forEach(function (p) { incomingAll = incomingAll.concat(p.messages); });
        var merged = P.mergeParsedDatasets(state.messages, incomingAll);
        state.messages = merged.messages;
        state.warnings = state.warnings.concat(warnings);
        if (merged.duplicatesSkipped > 0) {
          showToast('Merged ' + (incomingAll.length - merged.duplicatesSkipped) + ' new messages (' + merged.duplicatesSkipped + ' duplicates skipped)');
        } else {
          showToast('Merged ' + incomingAll.length + ' messages');
        }
      } else {
        var base = parsedList[0];
        var msgs = base.messages;
        var dupes = 0;
        for (var k = 1; k < parsedList.length; k++) {
          var m = P.mergeParsedDatasets(msgs, parsedList[k].messages);
          msgs = m.messages;
          dupes += m.duplicatesSkipped;
        }
        state.preamble = base.preamble;
        state.messages = msgs;
        state.warnings = warnings;
        state.filters = defaultFilters();
        state.selectedMsgId = null;
        state.vList = null;
        state.analyticsScopeThread = 'all';
        state.analyticsScopeYear = 'all';
        state.analyticsScopeMonth = 'all';
        state.burstExplorerFilters.threadKey = 'all';
        state.burstExplorerFilters.year = 'all';
        state.burstExplorerFilters.month = 'all';
        showToast('Loaded ' + msgs.length + ' messages' + (dupes ? ' (' + dupes + ' duplicates skipped)' : ''));
      }

      runAnalysis();
      enterWorkspace();
    }).catch(function (err) {
      showLoadError(err && err.message ? err.message : 'Failed to process CSV file');
    });
  }

  function reparseFromRaw() {
    if (!state.rawFiles.length) return;
    var warnings = [];
    var allMsgs = [];
    var firstPreamble = null;
    state.rawFiles.forEach(function (f, idx) {
      var res = P.parseSmsCsv(f.text, {
        fileName: f.fileName,
        normalizePhones: state.config.normalizePhones
      });
      if (idx === 0) firstPreamble = res.preamble;
      res.warnings.forEach(function (w) { warnings.push(f.fileName + ': ' + w); });
      if (idx === 0) allMsgs = res.messages;
      else allMsgs = P.mergeParsedDatasets(allMsgs, res.messages).messages;
    });
    state.preamble = firstPreamble;
    state.messages = allMsgs;
    state.warnings = warnings;
    runAnalysis();
    renderAll();
  }

  function rebuildMessageIndex() {
    var map = {};
    for (var i = 0; i < state.messages.length; i++) {
      var m = state.messages[i];
      map[m.id] = m;
    }
    state.msgById = map;
  }

  function runAnalysis() {
    rebuildMessageIndex();
    state.analysis = A.analyzeMessages(state.messages, state.config);
    state.analyticsCache = null;
  }

  function getScopedAnalytics() {
    var cacheKey = state.analyticsScopeThread + '|' + state.analyticsScopeYear + '|' + state.analyticsScopeMonth;
    if (state.analyticsScopeThread === 'all' && state.analyticsScopeYear === 'all' && state.analyticsScopeMonth === 'all') {
      return state.analysis;
    }
    if (state.analyticsCache && state.analyticsCache.key === cacheKey) {
      return state.analyticsCache.data;
    }
    var subset = state.messages.filter(function (m) {
      if (state.analyticsScopeThread !== 'all' && m.threadKey !== state.analyticsScopeThread) return false;
      if (state.analyticsScopeYear !== 'all' && String(m.year) !== state.analyticsScopeYear) return false;
      if (state.analyticsScopeMonth !== 'all' && String(m.month) !== state.analyticsScopeMonth) return false;
      return true;
    });
    var data = A.analyzeMessages(subset, state.config);
    state.analyticsCache = { key: cacheKey, data: data };
    return data;
  }

  function extractYearMonthCounts(items) {
    var yearCounts = {};
    var monthCountsByYear = {};
    var allMonthCounts = {};
    items.forEach(function (it) {
      if (it.year === null || it.year === undefined || it.month === null || it.month === undefined) return;
      var y = String(it.year);
      var mo = String(it.month);
      yearCounts[y] = (yearCounts[y] || 0) + 1;
      allMonthCounts[mo] = (allMonthCounts[mo] || 0) + 1;
      if (!monthCountsByYear[y]) monthCountsByYear[y] = {};
      monthCountsByYear[y][mo] = (monthCountsByYear[y][mo] || 0) + 1;
    });
    return { yearCounts: yearCounts, monthCountsByYear: monthCountsByYear, allMonthCounts: allMonthCounts };
  }

  function populateYearMonthSelects(items, yearSel, monthSel, curYear, curMonth) {
    var counts = extractYearMonthCounts(items);
    var years = Object.keys(counts.yearCounts).sort(function (a, b) { return Number(b) - Number(a); });
    var nextYear = (curYear !== 'all' && counts.yearCounts[curYear]) ? curYear : 'all';

    yearSel.innerHTML = '<option value="all">All years</option>' + years.map(function (y) {
      return '<option value="' + esc(y) + '">' + esc(y) + ' (' + counts.yearCounts[y] + ')</option>';
    }).join('');
    yearSel.value = nextYear;

    var monthSource = nextYear === 'all' ? counts.allMonthCounts : (counts.monthCountsByYear[nextYear] || {});
    var months = Object.keys(monthSource).sort(function (a, b) { return Number(a) - Number(b); });
    var nextMonth = (curMonth !== 'all' && monthSource[curMonth]) ? curMonth : 'all';

    monthSel.innerHTML = '<option value="all">All months</option>' + months.map(function (mo) {
      var label = MONTH_LABELS[Number(mo) - 1] || mo;
      return '<option value="' + esc(mo) + '">' + esc(label) + ' (' + monthSource[mo] + ')</option>';
    }).join('');
    monthSel.value = nextMonth;

    return { year: nextYear, month: nextMonth };
  }

  function burstYearMonth(b) {
    if (!b || !b.dateKey || b.dateKey === 'unknown') return { year: null, month: null };
    var parts = b.dateKey.split('-');
    return { year: Number(parts[0]), month: Number(parts[1]) };
  }

  function enterWorkspace() {
    $('empty-view').classList.add('hidden');
    $('app-shell').classList.remove('hidden');
    syncSettingsUI();
    renderAll();
  }

  function closeDataset() {
    state.rawFiles = [];
    state.fileNames = [];
    state.messages = [];
    state.msgById = {};
    state.vList = null;
    state.analysis = null;
    state.sha256 = '';
    state.selectedMsgId = null;
    $('app-shell').classList.add('hidden');
    $('empty-view').classList.remove('hidden');
  }

  /* Filtering */
  function buildSearchRegex() {
    var q = state.filters.search.trim();
    var errEl = $('regex-error');
    if (!q) {
      errEl.classList.add('hidden');
      return { rx: null, error: null };
    }
    try {
      if (state.filters.useRegex) {
        var rx = new RegExp(q, 'gi');
        errEl.classList.add('hidden');
        return { rx: rx, error: null };
      }
      // Support quoted exact phrase or plain substring
      var clean = (q.length >= 2 && q[0] === '"' && q[q.length - 1] === '"') ? q.slice(1, -1) : q;
      var escaped = clean.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      errEl.classList.add('hidden');
      return { rx: new RegExp(escaped, 'gi'), error: null };
    } catch (e) {
      errEl.textContent = 'Invalid regular expression: ' + e.message;
      errEl.classList.remove('hidden');
      return { rx: null, error: e.message };
    }
  }

  function getFilteredMessages() {
    var f = state.filters;
    var sr = buildSearchRegex();
    state.lastSearchRegex = sr.rx;
    var metaMap = state.analysis ? state.analysis.messageMeta : {};

    var filtered = state.messages.filter(function (m) {
      if (f.threadKey !== 'all' && m.threadKey !== f.threadKey) return false;
      if (f.direction !== 'all' && m.direction !== f.direction) return false;

      if (f.kind === 'text' && m.isAlert) return false;
      if (f.kind === 'alerts' && !m.isAlert) return false;
      if (f.kind === 'bursts' && !(metaMap[m.id] && metaMap[m.id].inBurst)) return false;
      if (f.kind === 'urls' && !(metaMap[m.id] && metaMap[m.id].hasUrl)) return false;
      if (f.kind === 'multiline' && !m.isMultiline) return false;

      if (f.burstId && !(metaMap[m.id] && metaMap[m.id].burstId === f.burstId)) return false;
      if (f.burstsOnly && !(metaMap[m.id] && metaMap[m.id].inBurst)) return false;

      if (f.timeOfDay !== 'all') {
        var mMetaTod = metaMap[m.id] ? metaMap[m.id].timeOfDay : null;
        if (mMetaTod !== f.timeOfDay) return false;
      }
      if (f.hourExact !== null && m.hour !== f.hourExact) return false;
      if (f.weekdayExact !== null && m.weekday !== f.weekdayExact) return false;

      if (f.year !== 'all' && String(m.year) !== f.year) return false;
      if (f.month !== 'all' && String(m.month) !== f.month) return false;
      if (f.dateFrom && m.dateKey !== 'unknown' && m.dateKey < f.dateFrom) return false;
      if (f.dateTo && m.dateKey !== 'unknown' && m.dateKey > f.dateTo) return false;

      if (f.bookmarkedOnly && !getAnnotation(m).bookmarked) return false;

      if (f.category !== 'all') {
        var meta = metaMap[m.id];
        if (!meta) return false;
        if (f.category === 'any') {
          if (!meta.isFlagged) return false;
        } else if (f.category === 'adverse') {
          if (!meta.isAdverse) return false;
        } else {
          var hasCat = meta.categories.some(function (c) { return c.id === f.category; });
          if (!hasCat) return false;
        }
      }

      if (sr.rx) {
        sr.rx.lastIndex = 0;
        var ann = getAnnotation(m);
        var hay = m.content + ' ' + m.threadLabel + ' ' + m.rawPhone + ' ' + ann.tags.join(' ') + ' ' + ann.note;
        if (!sr.rx.test(hay)) return false;
      }

      return true;
    });

    if (state.sortOrder === 'desc') {
      filtered = filtered.slice().reverse();
    }
    state.lastFiltered = filtered;
    return filtered;
  }

  function hasActiveFilters() {
    var f = state.filters;
    return Boolean(
      f.threadKey !== 'all' || f.search.trim() || f.direction !== 'all' || f.kind !== 'all' ||
      f.timeOfDay !== 'all' || f.hourExact !== null || f.weekdayExact !== null ||
      f.category !== 'all' || f.burstsOnly || f.burstId || f.bookmarkedOnly || f.year !== 'all' || f.month !== 'all' || f.dateFrom || f.dateTo
    );
  }

  function describeFilters() {
    var f = state.filters;
    var parts = [];
    if (f.threadKey !== 'all') {
      var th = state.analysis.threads.find(function (t) { return t.threadKey === f.threadKey; });
      if (th) parts.push('Contact: ' + getMaskers().maskName(th.label));
    }
    if (f.search.trim()) parts.push('Query: "' + f.search.trim() + '"');
    if (f.direction !== 'all') parts.push(f.direction);
    if (f.kind !== 'all') parts.push(f.kind);
    if (f.burstId && state.analysis) {
      var bObj = state.analysis.bursts.find(function (b) { return b.id === f.burstId; });
      parts.push(bObj ? 'Burst #' + bObj.number : 'Selected burst');
    } else if (f.burstsOnly) {
      parts.push('Burst mode only');
    }
    if (f.timeOfDay !== 'all' && state.analysis) {
      var todDef = state.analysis.timeWindowDefs.find(function (d) { return d.id === f.timeOfDay; });
      parts.push(todDef ? todDef.label + ' (' + todDef.shortRange + ')' : f.timeOfDay);
    }
    if (f.hourExact !== null) parts.push('Hour ' + String(f.hourExact).padStart(2, '0') + ':00');
    if (f.weekdayExact !== null) parts.push(['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][f.weekdayExact]);
    if (f.category === 'any') parts.push('Any signal');
    else if (f.category === 'adverse') parts.push('Abuse / Threat (any)');
    else if (f.category !== 'all') {
      var cat = state.config.categories.find(function (c) { return c.id === f.category; });
      if (cat) parts.push(cat.label);
    }
    if (f.bookmarkedOnly) parts.push('Bookmarked');
    if (f.month !== 'all' && f.year !== 'all') parts.push((MONTH_LABELS[Number(f.month) - 1] || f.month) + ' ' + f.year);
    else if (f.year !== 'all') parts.push('Year ' + f.year);
    else if (f.month !== 'all') parts.push('Month ' + (MONTH_LABELS[Number(f.month) - 1] || f.month));
    if (f.dateFrom || f.dateTo) parts.push((f.dateFrom || 'start') + ' to ' + (f.dateTo || 'end'));
    return parts.length ? parts.join(' · ') : 'All messages';
  }

  /* Rendering */
  function renderTimeFilterOptions() {
    var sel = $('filter-time');
    if (!sel || !state.analysis) return;
    var cur = state.filters.timeOfDay;
    var html = '<option value="all">Any time</option>';
    state.analysis.timeWindowDefs.forEach(function (def) {
      html += '<option value="' + esc(def.id) + '">' + esc(def.label + ' (' + def.shortRange + ')') + '</option>';
    });
    sel.innerHTML = html;
    sel.value = cur;
  }

  function renderYearMonthFilters() {
    var synced = populateYearMonthSelects(
      state.messages,
      $('filter-year'),
      $('filter-month'),
      state.filters.year,
      state.filters.month
    );
    state.filters.year = synced.year;
    state.filters.month = synced.month;
  }

  function renderAll() {
    if (!state.analysis) return;
    renderHeaderAndWarnings();
    renderThreadSidebar();
    renderTimeFilterOptions();
    renderYearMonthFilters();
    renderCategoryChips();
    renderJumpDates();
    renderConversationView();
    renderInspector();
    if (state.activeTab === 'bursts') renderBurstExplorer();
    if (state.activeTab === 'analytics') renderAnalytics();
    if (state.activeTab === 'extractors') renderExtractors();
    if (state.activeTab === 'settings') renderDatasetInfo();
    updatePrintHeader();
  }

  function renderHeaderAndWarnings() {
    var s = state.analysis.summary;
    $('dataset-badge').textContent = state.fileNames.length + ' file' + (state.fileNames.length === 1 ? '' : 's') +
      ' · ' + s.totalRecords + ' items · ' + s.firstDate + ' → ' + s.lastDate;

    var navBadge = $('nav-burst-count');
    if (navBadge) {
      navBadge.textContent = s.burstCount;
      navBadge.classList.toggle('hidden', s.burstCount === 0);
    }

    var anyPrivacy = state.privacy.maskPhones || state.privacy.maskNames || state.privacy.maskHostile;
    $('privacy-dot').classList.toggle('hidden', !anyPrivacy);

    var warnEl = $('warnings-banner');
    if (state.warnings.length) {
      warnEl.innerHTML = '<span><strong>Parser notes:</strong> ' + esc(state.warnings.slice(0, 3).join(' · ')) +
        (state.warnings.length > 3 ? ' (+' + (state.warnings.length - 3) + ' more)' : '') +
        '</span><button type="button" class="link-btn" id="dismiss-warnings">Dismiss</button>';
      warnEl.classList.remove('hidden');
      $('dismiss-warnings').addEventListener('click', function () { warnEl.classList.add('hidden'); });
    } else {
      warnEl.classList.add('hidden');
    }

    var shortHash = state.sha256 ? state.sha256.slice(0, 12) + '…' : '—';
    $('checksum-box').textContent = 'SHA-256: ' + shortHash;
  }

  function updatePrintHeader() {
    if (!state.analysis) return;
    var mask = getMaskers();
    $('print-header').innerHTML =
      '<h1>SMS Export Report</h1>' +
      '<p><strong>Files:</strong> ' + esc(state.fileNames.join(', ')) +
      ' &nbsp;|&nbsp; <strong>Shown:</strong> ' + state.lastFiltered.length + ' / ' + state.messages.length +
      ' &nbsp;|&nbsp; <strong>Filter:</strong> ' + esc(describeFilters()) + '</p>' +
      '<p><strong>SHA-256:</strong> <span class="mono">' + esc(state.sha256) + '</span>' +
      ((state.privacy.maskPhones || state.privacy.maskNames || state.privacy.maskHostile)
        ? ' &nbsp;|&nbsp; <strong>Redaction Active</strong>' : '') + '</p>';
    void mask;
  }

  function renderThreadSidebar() {
    var threads = state.analysis.threads;
    var mask = getMaskers();
    $('thread-count-pill').textContent = threads.length;

    var allActive = state.filters.threadKey === 'all' ? 'active' : '';
    var s = state.analysis.summary;
    var html =
      '<button type="button" class="thread-item ' + allActive + '" data-thread="all">' +
        '<div class="avatar">All</div>' +
        '<div class="thread-info">' +
          '<div class="thread-top"><span class="thread-name">All Threads</span><span class="thread-count">' + s.totalRecords + '</span></div>' +
          '<div class="thread-phone">' + threads.length + ' contact' + (threads.length === 1 ? '' : 's') + (s.missedCallsTotal ? ' · ' + s.missedCallsTotal + ' missed calls' : '') + '</div>' +
          '<div class="thread-bar"><div class="thread-bar-r" style="width:' + s.receivedPct + '%"></div><div class="thread-bar-s" style="width:' + s.sentPct + '%"></div></div>' +
          '<div class="thread-sub"><span>' + s.receivedCount + ' recv</span><span>' + s.sentCount + ' sent</span></div>' +
        '</div>' +
      '</button>';

    threads.forEach(function (t) {
      var active = state.filters.threadKey === t.threadKey ? 'active' : '';
      var dispName = mask.maskName(t.label);
      var dispPhone = mask.maskPhone(t.phoneDisplay);
      html +=
        '<button type="button" class="thread-item ' + active + '" data-thread="' + esc(t.threadKey) + '">' +
          '<div class="avatar">' + esc(avatarGlyph(dispName)) + '</div>' +
          '<div class="thread-info">' +
            '<div class="thread-top"><span class="thread-name">' + esc(dispName) + '</span><span class="thread-count">' + t.total + '</span></div>' +
            '<div class="thread-phone">' + esc(dispPhone) + '</div>' +
            '<div class="thread-bar"><div class="thread-bar-r" style="width:' + t.receivedPct + '%"></div><div class="thread-bar-s" style="width:' + t.sentPct + '%"></div></div>' +
            '<div class="thread-sub"><span>' + t.received + 'R / ' + t.sent + 'S</span><span>' + (t.alerts ? t.missedCalls + ' missed' : t.lastDate) + '</span></div>' +
          '</div>' +
        '</button>';
    });

    var listEl = $('thread-list');
    listEl.innerHTML = html;
    listEl.querySelectorAll('.thread-item').forEach(function (btn) {
      btn.addEventListener('click', function () {
        state.filters.threadKey = btn.getAttribute('data-thread');
        $('thread-sidebar').classList.remove('open');
        renderThreadSidebar();
        renderConversationView();
      });
    });
  }

  function renderCategoryChips() {
    var cats = state.analysis.categories;
    var activeCat = state.filters.category;
    var flaggedTotal = state.analysis.summary.flaggedCount;
    var adverseTotal = state.analysis.summary.adverseCount || 0;

    var html =
      '<button type="button" class="chip-btn ' + (activeCat === 'all' ? 'active' : '') + '" data-cat="all">All</button>' +
      '<button type="button" class="chip-btn ' + (activeCat === 'any' ? 'active' : '') + '" data-cat="any">Any Signal (' + flaggedTotal + ')</button>' +
      '<button type="button" class="chip-btn ' + (activeCat === 'adverse' ? 'active' : '') + '" data-cat="adverse" title="Unique messages matching Profanity, Slurs, Abuse, or Threat">Abuse/Threat (' + adverseTotal + ')</button>';

    cats.forEach(function (c) {
      var hex = C.CATEGORY_HEX[c.color] || '#4f46e5';
      html +=
        '<button type="button" class="chip-btn ' + (activeCat === c.id ? 'active' : '') + '" data-cat="' + esc(c.id) + '">' +
          '<i class="chip-dot" style="background:' + hex + '"></i>' +
          esc(c.label) + ' (' + c.count + ')' +
        '</button>';
    });

    var group = $('category-chips');
    group.innerHTML = html;
    group.querySelectorAll('.chip-btn').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var val = btn.getAttribute('data-cat');
        state.filters.category = (state.filters.category === val && val !== 'all') ? 'all' : val;
        renderCategoryChips();
        renderConversationView();
      });
    });
  }

  function renderJumpDates() {
    var sel = $('jump-date-select');
    var cur = sel.value;
    var opts = '<option value="">Jump to date…</option>';
    state.analysis.daily.forEach(function (d) {
      opts += '<option value="' + esc(d.dateKey) + '">' + esc(d.displayDate) + ' (' + d.total + ')</option>';
    });
    sel.innerHTML = opts;
    if (cur) sel.value = cur;
  }

  /* Virtual Scrolling Engine (variable-height, O(1) lookup, full-length scrollbar) */
  function estimateChatMsgHeight(msg, meta, ann) {
    var content = msg.content || '';
    var parts = content.split('\n');
    var lines = 0;
    for (var i = 0; i < parts.length; i++) {
      lines += Math.max(1, Math.ceil((parts[i].length || 1) / 58));
    }
    var hasChips = Boolean((meta && (meta.isLateNight || meta.inBurst || (meta.categories && meta.categories.length))) || (ann && ann.tags && ann.tags.length));
    var hasNote = Boolean(ann && ann.note);
    return 44 + lines * 20 + (hasChips ? 26 : 0) + (hasNote ? 34 : 0) + 10;
  }

  function estimateTableRowHeight(msg) {
    var content = msg.content || '';
    var parts = content.split('\n');
    var lines = 0;
    for (var i = 0; i < parts.length; i++) {
      lines += Math.max(1, Math.ceil((parts[i].length || 1) / 62));
    }
    return Math.max(46, 20 + lines * 18);
  }

  function buildVirtualItems(filtered, ctx) {
    var items = [];
    var heights = [];
    var msgIndexById = {};
    var dateIndexByKey = {};
    var metaMap = ctx.metaMap;
    var sessionMap = ctx.sessionMap;
    var burstMap = ctx.burstMap;

    if (ctx.mode === 'chat') {
      var prevDate = null;
      var prevSessionId = null;
      var prevBurstId = null;

      for (var i = 0; i < filtered.length; i++) {
        var m = filtered[i];
        var meta = metaMap[m.id] || { categories: [], isLateNight: false, sessionId: null, burstId: null, inBurst: false, timeOfDay: null };
        var ann = getAnnotation(m);

        if (m.dateKey !== prevDate) {
          if (dateIndexByKey[m.dateKey] === undefined) dateIndexByKey[m.dateKey] = items.length;
          items.push({ kind: 'date', dateKey: m.dateKey, label: m.displayDate + ' (' + m.weekdayName + ')' });
          heights.push(40);
          prevDate = m.dateKey;
        }

        if (meta.sessionId && meta.sessionId !== prevSessionId) {
          var sess = sessionMap[meta.sessionId];
          if (sess && sess.textCount >= 2) {
            items.push({ kind: 'session', sess: sess });
            heights.push(40);
          }
          prevSessionId = meta.sessionId;
        }

        if (meta.burstId && meta.burstId !== prevBurstId && burstMap[meta.burstId] && !state.filters.burstId) {
          items.push({ kind: 'burst', br: burstMap[meta.burstId] });
          heights.push(40);
        }
        prevBurstId = meta.burstId || null;

        msgIndexById[m.id] = items.length;
        if (m.isAlert) {
          items.push({ kind: 'alert', msg: m, meta: meta, pos: i });
          heights.push(48);
        } else {
          items.push({ kind: 'msg', msg: m, meta: meta, pos: i });
          heights.push(estimateChatMsgHeight(m, meta, ann));
        }
      }
    } else {
      for (var ti = 0; ti < filtered.length; ti++) {
        var tm = filtered[ti];
        if (dateIndexByKey[tm.dateKey] === undefined) dateIndexByKey[tm.dateKey] = items.length;
        msgIndexById[tm.id] = items.length;
        items.push({ kind: 'row', msg: tm, meta: metaMap[tm.id] || { categories: [] }, pos: ti });
        heights.push(estimateTableRowHeight(tm));
      }
    }

    var n = items.length;
    var hArr = new Float64Array(n);
    var offsets = new Float64Array(n + 1);
    var measured = new Uint8Array(n);
    var total = 0;
    for (var j = 0; j < n; j++) {
      hArr[j] = heights[j];
      offsets[j] = total;
      total += heights[j];
    }
    offsets[n] = total;

    return {
      mode: ctx.mode,
      items: items,
      heights: hArr,
      offsets: offsets,
      measured: measured,
      totalHeight: total,
      msgIndexById: msgIndexById,
      dateIndexByKey: dateIndexByKey,
      ctx: ctx,
      filterSig: ctx.filterSig,
      lastStart: -1,
      lastEnd: -1,
      printing: false,
      pendingFlashId: null,
      filteredCount: filtered.length
    };
  }

  function recomputeVirtualOffsets(vl) {
    var total = 0;
    var h = vl.heights;
    var o = vl.offsets;
    for (var i = 0; i < h.length; i++) {
      o[i] = total;
      total += h[i];
    }
    o[h.length] = total;
    vl.totalHeight = total;
  }

  function findVirtIndexAtOffset(offsets, count, y) {
    if (count <= 0 || y <= 0) return 0;
    var lo = 0;
    var hi = count - 1;
    while (lo < hi) {
      var mid = (lo + hi + 1) >> 1;
      if (offsets[mid] <= y) lo = mid;
      else hi = mid - 1;
    }
    return lo;
  }

  function renderVirtualItemHtml(item, idx, ctx) {
    var mask = ctx.mask;
    var rx = ctx.rx;
    var todLabelMap = ctx.todLabelMap;

    if (item.kind === 'date') {
      return '<div class="virt-item" data-vidx="' + idx + '"><div class="date-divider" data-date="' + esc(item.dateKey) + '"><span>' + esc(item.label) + '</span></div></div>';
    }
    if (item.kind === 'session') {
      var sess = item.sess;
      var badges = '';
      if (sess.hasBurst) badges += '<span class="mini-pill burst">Burst ' + sess.maxBurstRate + '/min</span>';
      if (sess.oneSided) badges += '<span class="mini-pill onesided">One-sided</span>';
      if (sess.timeOfDay === 'latenight') badges += '<span class="mini-pill night">Late night</span>';
      else if (sess.timeOfDayLabel) badges += '<span class="mini-pill">' + esc(sess.timeOfDayLabel) + '</span>';
      return '<div class="virt-item" data-vidx="' + idx + '"><div class="session-header">' +
        '<span><strong>Session ' + sess.number + '</strong> &middot; ' + esc(sess.startTime) + '–' + esc(sess.endTime) +
        ' &middot; ' + sess.durationLabel + ' &middot; ' + sess.textCount + ' msgs (' + sess.received + 'R/' + sess.sent + 'S)</span>' +
        '<div class="session-badges">' + badges + '</div></div></div>';
    }
    if (item.kind === 'burst') {
      var br = item.br;
      return '<div class="virt-item" data-vidx="' + idx + '"><div class="burst-group-header">' +
        '<span><strong>Burst #' + br.number + '</strong> &middot; ' + esc(br.startTime) + '–' + esc(br.endTime) +
        ' &middot; ' + br.count + ' msgs in ' + esc(br.spanLabel) + ' (' + br.ratePerMin + '/min)' +
        (br.possibleBatchDelivery ? ' &middot; <span class="mini-pill burst">Batch/queued?</span>' : '') + '</span>' +
        '<div class="burst-banner-actions">' +
          '<button type="button" class="link-btn" data-open-bx="' + esc(br.id) + '">Explore</button>' +
          '<button type="button" class="link-btn" data-isolate-burst="' + esc(br.id) + '">Isolate</button>' +
        '</div></div></div>';
    }

    var m = item.msg;
    var meta = item.meta;
    var ann = getAnnotation(m);
    var selCls = state.selectedMsgId === m.id ? ' selected' : '';

    if (item.kind === 'alert') {
      var al = m.alert;
      var alertDesc = al.count + ' missed call' + (al.count === 1 ? '' : 's') +
        ' from ' + mask.maskPhone(al.fromNumber || m.phoneDisplay) +
        (al.lastCallTime ? ' · last at ' + al.lastCallTime : '') +
        (al.lastCallDate ? ' on ' + al.lastCallDate : '');
      return '<div class="virt-item" data-vidx="' + idx + '">' +
        '<div class="msg-row alert' + selCls + '" data-msg-id="' + esc(m.id) + '" data-date="' + esc(m.dateKey) + '">' +
          '<div class="alert-card" role="button" tabindex="0">' +
            '<span>&#128222;</span>' +
            '<span><strong>' + esc(al.carrier) + ' Alert:</strong> ' + esc(alertDesc) + '</span>' +
            '<span class="mono">#' + m.index + ' · ' + esc(m.displayTime) + '</span>' +
            (ann.bookmarked ? '<span class="star-mark" style="color:#eab308">&#9733;</span>' : '') +
          '</div>' +
        '</div></div>';
    }

    if (item.kind === 'msg') {
      var dirCls = m.direction === 'Sent' ? 'sent' : 'received';
      var burstCls = meta.inBurst ? ' in-burst' : '';
      var dispName = mask.maskName(m.threadLabel);
      var displayContent = mask.maskText(m.content);
      var chips = '';
      if (meta.isLateNight) {
        chips += '<span class="mini-pill night">' + esc(todLabelMap.latenight || 'Late Night') + '</span>';
      }
      if (meta.inBurst && meta.burstNumber) {
        chips += '<span class="mini-pill burst">Burst #' + meta.burstNumber + '</span>';
      }
      meta.categories.forEach(function (c) {
        chips += '<span class="sig-chip sig-' + esc(c.color) + '" title="' + esc('Matched: ' + c.terms.join(', ')) + '">' + esc(c.label) + '</span>';
      });
      ann.tags.forEach(function (t) {
        chips += '<span class="tag-chip">#' + esc(t) + '</span>';
      });

      return '<div class="virt-item" data-vidx="' + idx + '">' +
        '<div class="msg-row ' + dirCls + selCls + burstCls + '" data-msg-id="' + esc(m.id) + '" data-date="' + esc(m.dateKey) + '">' +
          '<div class="bubble" role="button" tabindex="0">' +
            '<div class="bubble-actions">' +
              '<button type="button" class="act-btn ' + (ann.bookmarked ? 'starred' : '') + '" data-act="star" title="Bookmark (B)">' + (ann.bookmarked ? '&#9733;' : '&#9734;') + '</button>' +
              '<button type="button" class="act-btn" data-act="copy" title="Copy verbatim text">Copy</button>' +
              '<button type="button" class="act-btn" data-act="inspect" title="Details &amp; notes">Note</button>' +
            '</div>' +
            '<div class="bubble-top">' +
              '<span class="bubble-sender">' + esc(m.direction === 'Sent' ? 'You → ' + dispName : dispName) + '</span>' +
              '<span class="bubble-meta">' +
                (ann.bookmarked ? '<span class="star-mark" style="color:#eab308">&#9733;</span>' : '') +
                '#' + m.index + ' · ' + esc(m.displayTime) +
              '</span>' +
            '</div>' +
            '<div class="bubble-text">' + formatRichContent(displayContent, rx) + '</div>' +
            (chips ? '<div class="bubble-bottom">' + chips + '</div>' : '') +
            (ann.note ? '<div class="bubble-note-preview">' + esc(ann.note) + '</div>' : '') +
          '</div>' +
        '</div></div>';
    }

    // Table row
    var rowCls = (m.isAlert ? 'alert-row' : '') + selCls;
    var flags = m.isAlert
      ? '<span class="sig-chip sig-amber">Carrier Alert</span>'
      : ((meta.inBurst ? '<span class="mini-pill burst">Burst #' + (meta.burstNumber || '') + '</span> ' : '') +
        meta.categories.map(function (c) { return '<span class="sig-chip sig-' + esc(c.color) + '">' + esc(c.label) + '</span>'; }).join(' '));
    return '<tr class="' + rowCls + '" data-vidx="' + idx + '" data-msg-id="' + esc(m.id) + '">' +
      '<td class="col-idx">#' + m.index + '</td>' +
      '<td class="col-dt">' + esc(m.displayDate) + '<br><span class="mono muted">' + esc(m.displayTime) + '</span></td>' +
      '<td class="col-dir">' + esc(m.isAlert ? 'Alert' : m.direction) + '</td>' +
      '<td class="col-contact">' + esc(mask.maskName(m.threadLabel)) + '</td>' +
      '<td class="col-phone">' + esc(mask.maskPhone(m.phoneDisplay)) + '</td>' +
      '<td><div class="table-msg-text">' + formatRichContent(mask.maskText(m.content), rx) + '</div></td>' +
      '<td class="col-flags">' + flags + '</td>' +
      '<td class="col-star">' +
        '<button type="button" class="act-btn ' + (ann.bookmarked ? 'starred' : '') + '" data-act="star" title="Bookmark">' +
        (ann.bookmarked ? '&#9733;' : '&#9734;') + '</button>' +
      '</td>' +
    '</tr>';
  }

  function updateViewportRangeLabel(vl, scrollTop, viewHeight) {
    var lbl = $('viewport-range-label');
    var topBtn = $('scroll-top-btn');
    var botBtn = $('scroll-bottom-btn');
    if (!vl || !vl.items.length || !vl.filteredCount) {
      if (lbl) lbl.textContent = '';
      if (topBtn) topBtn.classList.add('hidden');
      if (botBtn) botBtn.classList.add('hidden');
      return;
    }
    var n = vl.items.length;
    var visStart = findVirtIndexAtOffset(vl.offsets, n, scrollTop);
    var visEnd = findVirtIndexAtOffset(vl.offsets, n, scrollTop + Math.max(1, viewHeight));
    var firstItem = null;
    var lastItem = null;
    for (var i = visStart; i <= visEnd && i < n; i++) {
      if (vl.items[i].msg) { firstItem = vl.items[i]; break; }
    }
    for (var j = visEnd; j >= visStart && j >= 0; j--) {
      if (vl.items[j].msg) { lastItem = vl.items[j]; break; }
    }
    if (firstItem && lastItem) {
      var dateText = ' · ' + firstItem.msg.displayDate;
      lbl.textContent = (firstItem.pos + 1) + '–' + (lastItem.pos + 1) + ' / ' + vl.filteredCount + dateText;
    } else {
      lbl.textContent = vl.filteredCount + ' msgs';
    }
    var showNav = vl.totalHeight > viewHeight + 80;
    if (topBtn) topBtn.classList.toggle('hidden', !showNav);
    if (botBtn) botBtn.classList.toggle('hidden', !showNav);
  }

  function renderVirtualWindow(forceRender) {
    var vl = state.vList;
    if (!vl) return;
    var isChat = vl.mode === 'chat';
    var scrollEl = isChat ? $('chat-stream-wrap') : $('table-view-wrap');
    var innerEl = isChat ? $('message-stream') : $('table-body');
    var n = vl.items.length;

    if (!n) {
      innerEl.innerHTML = isChat
        ? '<div class="empty-filtered"><h3>No matching messages</h3><p>Try widening your search, date range, time window, or burst filter.</p></div>'
        : '<tr><td colspan="8" style="text-align:center;padding:34px;color:var(--muted)">No matching messages</td></tr>';
      updateViewportRangeLabel(vl, 0, 0);
      return;
    }

    var viewH = scrollEl.clientHeight || 700;
    var scrollTop = Math.max(0, scrollEl.scrollTop);
    var start = 0;
    var end = n - 1;
    if (!vl.printing) {
      start = findVirtIndexAtOffset(vl.offsets, n, Math.max(0, scrollTop - VIRT_OVERSCAN_PX));
      end = findVirtIndexAtOffset(vl.offsets, n, scrollTop + viewH + VIRT_OVERSCAN_PX);
      start = Math.max(0, start - 2);
      end = Math.min(n - 1, end + 2);
    }

    if (!forceRender && start === vl.lastStart && end === vl.lastEnd) {
      updateViewportRangeLabel(vl, scrollTop, viewH);
      return;
    }
    vl.lastStart = start;
    vl.lastEnd = end;

    var topPad = vl.printing ? 0 : Math.max(0, vl.offsets[start]);
    var botPad = vl.printing ? 0 : Math.max(0, vl.totalHeight - vl.offsets[end + 1]);

    var html = '';
    if (topPad > 0) {
      html += isChat
        ? '<div class="virt-spacer" aria-hidden="true" style="height:' + topPad + 'px"></div>'
        : '<tr class="virt-spacer" aria-hidden="true"><td colspan="8" style="height:' + topPad + 'px"></td></tr>';
    }
    for (var i = start; i <= end; i++) {
      html += renderVirtualItemHtml(vl.items[i], i, vl.ctx);
    }
    if (botPad > 0) {
      html += isChat
        ? '<div class="virt-spacer" aria-hidden="true" style="height:' + botPad + 'px"></div>'
        : '<tr class="virt-spacer" aria-hidden="true"><td colspan="8" style="height:' + botPad + 'px"></td></tr>';
    }
    innerEl.innerHTML = html;

    // Measure actual rendered heights and keep the top visible item anchored without jitter
    if (!vl.printing) {
      var anchorIdx = findVirtIndexAtOffset(vl.offsets, n, scrollTop);
      var deltaAbove = 0;
      var changed = false;
      var nodes = innerEl.querySelectorAll('[data-vidx]');
      for (var k = 0; k < nodes.length; k++) {
        var el = nodes[k];
        var vIdx = Number(el.getAttribute('data-vidx'));
        var h = el.getBoundingClientRect().height;
        if (h > 0 && Math.abs(h - vl.heights[vIdx]) >= 0.5) {
          var diff = h - vl.heights[vIdx];
          vl.heights[vIdx] = h;
          vl.measured[vIdx] = 1;
          changed = true;
          if (vIdx < anchorIdx) deltaAbove += diff;
        } else if (h > 0) {
          vl.measured[vIdx] = 1;
        }
      }
      if (changed) {
        recomputeVirtualOffsets(vl);
        var newTopPad = Math.max(0, vl.offsets[start]);
        var newBotPad = Math.max(0, vl.totalHeight - vl.offsets[end + 1]);
        var firstChild = innerEl.firstElementChild;
        var lastChild = innerEl.lastElementChild;
        if (firstChild && firstChild.classList.contains('virt-spacer')) {
          if (isChat) firstChild.style.height = newTopPad + 'px';
          else if (firstChild.firstElementChild) firstChild.firstElementChild.style.height = newTopPad + 'px';
        }
        if (lastChild && lastChild !== firstChild && lastChild.classList.contains('virt-spacer')) {
          if (isChat) lastChild.style.height = newBotPad + 'px';
          else if (lastChild.firstElementChild) lastChild.firstElementChild.style.height = newBotPad + 'px';
        }
        if (deltaAbove !== 0 && scrollTop > 0 && (scrollTop + viewH < scrollEl.scrollHeight - 2)) {
          scrollEl.scrollTop = Math.max(0, scrollTop + deltaAbove);
        }
      }
    }

    if (vl.pendingFlashId) {
      var flashTarget = innerEl.querySelector('[data-msg-id="' + vl.pendingFlashId + '"]');
      if (flashTarget) {
        vl.pendingFlashId = null;
        flashTarget.classList.remove('flash');
        void flashTarget.offsetWidth;
        flashTarget.classList.add('flash');
      }
    }

    updateViewportRangeLabel(vl, scrollEl.scrollTop, viewH);
  }

  function scheduleVirtualRender() {
    if (state.virtRafPending) return;
    state.virtRafPending = true;
    requestAnimationFrame(function () {
      state.virtRafPending = false;
      renderVirtualWindow(false);
    });
  }

  function getTopVisibleMsgId() {
    var vl = state.vList;
    if (!vl || !vl.items.length) return null;
    var scrollEl = vl.mode === 'chat' ? $('chat-stream-wrap') : $('table-view-wrap');
    var idx = findVirtIndexAtOffset(vl.offsets, vl.items.length, scrollEl.scrollTop || 0);
    for (var i = idx; i < vl.items.length; i++) {
      if (vl.items[i].msg) return vl.items[i].msg.id;
    }
    return null;
  }

  function updateRowBookmarkInPlace(msgId, isStarred) {
    var row = document.querySelector('#tab-conversation [data-msg-id="' + msgId + '"]');
    if (!row) return;
    var starBtn = row.querySelector('[data-act="star"]');
    if (starBtn) {
      starBtn.classList.toggle('starred', isStarred);
      starBtn.innerHTML = isStarred ? '&#9733;' : '&#9734;';
    }
    var metaEl = row.querySelector('.bubble-meta') || row.querySelector('.alert-card');
    if (metaEl) {
      var existing = metaEl.querySelector('.star-mark');
      if (isStarred && !existing) {
        var sp = document.createElement('span');
        sp.className = 'star-mark';
        sp.style.color = '#eab308';
        sp.innerHTML = '&#9733;';
        if (metaEl.classList.contains('bubble-meta')) metaEl.insertBefore(sp, metaEl.firstChild);
        else metaEl.appendChild(sp);
      } else if (!isStarred && existing) {
        existing.remove();
      }
    }
  }

  function countActiveDrawerFilters() {
    var f = state.filters;
    var n = 0;
    if (f.threadKey !== 'all') n++;
    if (f.direction !== 'all') n++;
    if (f.kind !== 'all') n++;
    if (f.timeOfDay !== 'all' || f.hourExact !== null || f.weekdayExact !== null) n++;
    if (f.category !== 'all') n++;
    if (f.burstsOnly || f.burstId) n++;
    if (f.bookmarkedOnly) n++;
    if (f.year !== 'all') n++;
    if (f.month !== 'all') n++;
    if (f.dateFrom || f.dateTo) n++;
    return n;
  }

  function setFilterBarHidden(hidden) {
    var bar = $('filter-bar');
    if (!bar) return;
    var next = Boolean(hidden);
    if (state.filterBarHidden === next) return;
    state.filterBarHidden = next;
    state.filterScrollCooldownUntil = Date.now() + 260;
    bar.classList.toggle('scroll-hidden', next);
    if (next && state.mobileFiltersOpen) {
      state.mobileFiltersOpen = false;
      bar.classList.remove('filters-expanded');
      var mt = $('mobile-filters-toggle');
      if (mt) mt.setAttribute('aria-expanded', 'false');
    }
    scheduleVirtualRender();
  }

  function syncFilterBarControls() {
    var bar = $('filter-bar');
    if (bar) {
      bar.classList.toggle('filters-expanded', state.mobileFiltersOpen);
      bar.classList.toggle('scroll-hidden', state.filterBarHidden);
    }
    var mt = $('mobile-filters-toggle');
    if (mt) mt.setAttribute('aria-expanded', state.mobileFiltersOpen ? 'true' : 'false');
    var badge = $('mobile-filters-badge');
    if (badge) {
      var activeCount = countActiveDrawerFilters();
      badge.textContent = String(activeCount);
      badge.classList.toggle('hidden', activeCount === 0);
    }
    var stBtn = $('sync-scroll-toggle');
    if (stBtn) {
      stBtn.setAttribute('aria-pressed', state.syncScrollFilters ? 'true' : 'false');
      stBtn.title = state.syncScrollFilters
        ? 'Sync scroll ON: filters auto-hide when scrolling down (click to pin open)'
        : 'Sync scroll OFF: filters stay pinned open (click to auto-hide on scroll)';
    }
  }

  function handleSyncScrollOnStream(scrollEl) {
    if (!state.syncScrollFilters) {
      if (state.filterBarHidden) setFilterBarHidden(false);
      return;
    }
    if (Date.now() < state.filterScrollCooldownUntil) {
      state.lastScrollTop = Math.max(0, scrollEl.scrollTop);
      return;
    }
    var st = Math.max(0, scrollEl.scrollTop);
    var maxScroll = Math.max(0, scrollEl.scrollHeight - scrollEl.clientHeight);
    if (st <= 24) {
      if (state.filterBarHidden) setFilterBarHidden(false);
      state.lastScrollTop = st;
      return;
    }
    if (maxScroll > 0 && st >= maxScroll - 20) {
      state.lastScrollTop = st;
      return;
    }
    var delta = st - state.lastScrollTop;
    if (delta > 12 && st > 56 && !state.filterBarHidden) {
      setFilterBarHidden(true);
      state.lastScrollTop = st;
    } else if (delta < -14 && state.filterBarHidden) {
      setFilterBarHidden(false);
      state.lastScrollTop = st;
    } else if (Math.abs(delta) > 20) {
      state.lastScrollTop = st;
    }
  }

  function renderConversationView(opts) {
    opts = opts || {};
    var filtered = getFilteredMessages();
    var active = hasActiveFilters();
    var mask = getMaskers();
    var metaMap = state.analysis.messageMeta;
    var sessionMap = {};
    state.analysis.sessions.forEach(function (s) { sessionMap[s.id] = s; });
    var burstMap = {};
    state.analysis.bursts.forEach(function (b) { burstMap[b.id] = b; });
    var todLabelMap = {};
    state.analysis.timeWindowDefs.forEach(function (d) { todLabelMap[d.id] = d.label; });

    $('filter-summary-text').innerHTML =
      'Showing <strong>' + filtered.length + '</strong> of ' + state.messages.length + ' records' +
      (active ? ' &middot; <span>' + esc(describeFilters()) + '</span>' : '');
    $('reset-filters-btn').classList.toggle('hidden', !active);

    $('filter-direction').value = state.filters.direction;
    $('filter-kind').value = state.filters.kind;
    $('filter-time').value = state.filters.timeOfDay;
    $('filter-year').value = state.filters.year;
    $('filter-month').value = state.filters.month;
    $('filter-date-from').value = state.filters.dateFrom;
    $('filter-date-to').value = state.filters.dateTo;
    $('filter-burst').setAttribute('aria-pressed', (state.filters.burstsOnly || state.filters.burstId || state.filters.kind === 'bursts') ? 'true' : 'false');
    $('filter-burst-label').textContent = state.analysis.summary.burstCount
      ? 'Bursts (' + state.analysis.summary.burstCount + ')'
      : 'Bursts';
    $('filter-bookmarked').setAttribute('aria-pressed', state.filters.bookmarkedOnly ? 'true' : 'false');
    $('regex-toggle').setAttribute('aria-pressed', state.filters.useRegex ? 'true' : 'false');
    $('search-clear').classList.toggle('hidden', !state.filters.search);
    $('sort-label').innerHTML = state.sortOrder === 'asc' ? 'Oldest &uarr;' : 'Newest &darr;';
    syncFilterBarControls();

    // Active burst mode banner
    var banner = $('active-burst-banner');
    if (state.filters.burstId && burstMap[state.filters.burstId]) {
      var ab = burstMap[state.filters.burstId];
      banner.innerHTML =
        '<span><strong>Burst #' + ab.number + ' isolated:</strong> ' + esc(ab.dateDisplay) + ', ' + esc(ab.startTime) + '–' + esc(ab.endTime) +
        ' &middot; ' + ab.count + ' msgs (' + ab.received + 'R/' + ab.sent + 'S) &middot; ' + ab.ratePerMin + '/min' +
        (ab.timeOfDayLabel ? ' &middot; ' + esc(ab.timeOfDayLabel) : '') +
        (ab.possibleBatchDelivery ? ' &middot; <span class="mini-pill burst">Batch/queued?</span>' : '') + '</span>' +
        '<div class="burst-banner-actions">' +
          '<button type="button" class="link-btn" id="banner-burst-context">View in context</button>' +
          '<button type="button" class="link-btn" id="banner-burst-exit">Exit burst mode</button>' +
        '</div>';
      banner.classList.remove('hidden');
      $('banner-burst-context').addEventListener('click', function () {
        jumpToMessage(ab.startMsgId, { resetFilters: true });
      });
      $('banner-burst-exit').addEventListener('click', function () {
        state.filters.burstId = null;
        state.filters.burstsOnly = false;
        if (state.filters.kind === 'bursts') state.filters.kind = 'all';
        renderConversationView();
      });
    } else if (state.filters.burstsOnly || state.filters.kind === 'bursts') {
      banner.innerHTML =
        '<span><strong>Burst Mode active:</strong> showing ' + filtered.length + ' message(s) across ' + state.analysis.summary.burstCount +
        ' detected burst window(s) (&ge;' + state.config.burstMinCount + ' msgs within ' + state.config.burstWindowSeconds + 's gap).</span>' +
        '<div class="burst-banner-actions">' +
          '<button type="button" class="link-btn" id="banner-open-explorer">Open Burst Explorer</button>' +
          '<button type="button" class="link-btn" id="banner-burst-exit">Exit burst mode</button>' +
        '</div>';
      banner.classList.remove('hidden');
      $('banner-open-explorer').addEventListener('click', function () {
        openInBurstExplorer(null);
      });
      $('banner-burst-exit').addEventListener('click', function () {
        state.filters.burstsOnly = false;
        state.filters.burstId = null;
        if (state.filters.kind === 'bursts') state.filters.kind = 'all';
        renderConversationView();
      });
    } else {
      banner.classList.add('hidden');
    }

    $('chat-stream-wrap').classList.toggle('hidden', state.viewMode !== 'chat');
    $('table-view-wrap').classList.toggle('hidden', state.viewMode !== 'table');
    document.querySelectorAll('.seg-btn').forEach(function (b) {
      b.classList.toggle('active', b.getAttribute('data-view') === state.viewMode);
    });

    var filterSig = JSON.stringify(state.filters) + '|' + state.sortOrder;
    var prevVl = state.vList;
    var filterChanged = !prevVl || prevVl.filterSig !== filterSig;
    var modeChanged = Boolean(prevVl && prevVl.mode !== state.viewMode);

    var ctx = {
      mode: state.viewMode,
      mask: mask,
      rx: state.lastSearchRegex,
      metaMap: metaMap,
      sessionMap: sessionMap,
      burstMap: burstMap,
      todLabelMap: todLabelMap,
      filterSig: filterSig
    };
    state.vList = buildVirtualItems(filtered, ctx);

    var scrollEl = state.viewMode === 'chat' ? $('chat-stream-wrap') : $('table-view-wrap');
    if (opts.anchorMsgId && state.vList.msgIndexById[opts.anchorMsgId] !== undefined) {
      scrollEl.scrollTop = state.vList.offsets[state.vList.msgIndexById[opts.anchorMsgId]];
    } else if (opts.resetScroll || (filterChanged && !opts.skipScrollReset && !modeChanged)) {
      scrollEl.scrollTop = 0;
      state.lastScrollTop = 0;
      setFilterBarHidden(false);
    }

    renderVirtualWindow(true);
    updatePrintHeader();
  }

  function handleStreamDelegatedClick(e) {
    var bxBtn = e.target.closest('[data-open-bx]');
    if (bxBtn) {
      e.stopPropagation();
      openInBurstExplorer(bxBtn.getAttribute('data-open-bx'));
      return;
    }
    var isoBtn = e.target.closest('[data-isolate-burst]');
    if (isoBtn) {
      e.stopPropagation();
      isolateBurst(isoBtn.getAttribute('data-isolate-burst'));
      return;
    }

    var row = e.target.closest('[data-msg-id]');
    if (!row) return;
    var id = row.getAttribute('data-msg-id');
    var msg = state.msgById[id];
    if (!msg) return;

    var actBtn = e.target.closest('[data-act]');
    if (actBtn) {
      e.stopPropagation();
      var act = actBtn.getAttribute('data-act');
      if (act === 'star') {
        var nextStar = !getAnnotation(msg).bookmarked;
        updateAnnotation(msg, { bookmarked: nextStar });
        if (state.filters.bookmarkedOnly) {
          renderConversationView({ skipScrollReset: true });
        } else {
          updateRowBookmarkInPlace(msg.id, nextStar);
        }
        if (state.selectedMsgId === msg.id) renderInspector();
        showToast(nextStar ? 'Message bookmarked' : 'Bookmark removed');
      } else if (act === 'copy') {
        copyText('[' + msg.displayDateTime + ' | ' + msg.direction + '] ' + msg.content, 'Copied message verbatim');
      } else if (act === 'inspect') {
        state.selectedMsgId = msg.id;
        var inspectRoot = state.viewMode === 'chat' ? $('message-stream') : $('table-body');
        inspectRoot.querySelectorAll('.selected').forEach(function (el) { el.classList.remove('selected'); });
        row.classList.add('selected');
        renderInspector();
      }
      return;
    }

    if (e.target.tagName === 'A') return;
    state.selectedMsgId = msg.id;
    var rootContainer = state.viewMode === 'chat' ? $('message-stream') : $('table-body');
    rootContainer.querySelectorAll('.selected').forEach(function (el) { el.classList.remove('selected'); });
    row.classList.add('selected');
    renderInspector();
  }

  /* Inspector */
  function renderInspector() {
    var panel = $('inspector-panel');
    if (!state.selectedMsgId || !state.analysis) {
      panel.classList.add('hidden');
      return;
    }
    var msg = state.messages.find(function (m) { return m.id === state.selectedMsgId; });
    if (!msg) {
      panel.classList.add('hidden');
      return;
    }
    panel.classList.remove('hidden');

    var mask = getMaskers();
    var meta = state.analysis.messageMeta[msg.id] || { categories: [], entities: {}, gapFromPrevMs: null, burstId: null };
    var ann = getAnnotation(msg);

    var matchHtml = meta.categories.length
      ? meta.categories.map(function (c) {
          return '<div class="match-row"><span class="sig-chip sig-' + esc(c.color) + '">' + esc(c.label) + '</span>' +
            '<div class="match-terms">matched: ' + esc(c.terms.join(', ')) + '</div></div>';
        }).join('')
      : '<div class="muted" style="font-size:12px">No keyword signal matches</div>';

    var ent = meta.entities || { urls: [], amounts: [], legalRefs: [], phones: [] };
    var entItems = [];
    (ent.urls || []).forEach(function (u) {
      entItems.push('<a href="' + esc(u.url) + '" target="_blank" rel="noopener noreferrer">' + esc(u.domain) + '</a>');
    });
    (ent.amounts || []).forEach(function (a) { entItems.push('<span class="mini-pill">' + esc(a) + '</span>'); });
    (ent.legalRefs || []).forEach(function (r) { entItems.push('<span class="mini-pill">' + esc(r) + '</span>'); });
    (ent.phones || []).forEach(function (p) { entItems.push('<span class="mini-pill mono">' + esc(mask.maskPhone(p)) + '</span>'); });

    var tagChips = ann.tags.map(function (t) {
      return '<span class="tag-chip">#' + esc(t) + ' <button type="button" data-rm-tag="' + esc(t) + '" aria-label="Remove tag">&times;</button></span>';
    }).join('');

    var todDef = meta.timeOfDay && state.analysis.timeWindowDefs.find(function (d) { return d.id === meta.timeOfDay; });
    var burstInfo = meta.burstId && state.analysis.bursts.find(function (b) { return b.id === meta.burstId; });

    $('inspector-body').innerHTML =
      '<div class="insp-section">' +
        '<div style="display:flex;gap:6px;flex-wrap:wrap">' +
          '<button type="button" class="btn btn-sm ' + (ann.bookmarked ? 'btn-primary' : 'btn-secondary') + '" id="insp-star-btn">' +
            (ann.bookmarked ? '&#9733; Bookmarked' : '&#9734; Bookmark') +
          '</button>' +
          '<button type="button" class="btn btn-secondary btn-sm" id="insp-copy-btn">Copy Citation</button>' +
        '</div>' +
      '</div>' +
      '<div class="insp-section">' +
        '<div class="insp-label">Verbatim Content</div>' +
        '<div class="insp-verbatim">' + formatRichContent(mask.maskText(msg.content), null) + '</div>' +
      '</div>' +
      '<div class="insp-section">' +
        '<div class="insp-label">Source &amp; Forensic Metadata</div>' +
        '<dl class="insp-kv">' +
          '<dt>Record #</dt><dd class="mono">#' + msg.index + ' (CSV line ' + msg.sourceLine + ')</dd>' +
          '<dt>File</dt><dd>' + esc(msg.sourceFile) + '</dd>' +
          '<dt>Date / Time</dt><dd class="mono">' + esc(msg.displayDateTime) + '</dd>' +
          (todDef ? '<dt>Time Window</dt><dd>' + esc(todDef.label + ' (' + todDef.shortRange + ')') + '</dd>' : '') +
          '<dt>Direction</dt><dd>' + esc(msg.isAlert ? 'Received (Carrier Alert)' : msg.direction) + '</dd>' +
          '<dt>Contact</dt><dd>' + esc(mask.maskName(msg.threadLabel)) + '</dd>' +
          '<dt>Raw Phone</dt><dd class="mono">' + esc(mask.maskPhone(msg.rawPhone)) + '</dd>' +
          '<dt>Normalized</dt><dd class="mono">' + esc(mask.maskPhone(msg.phoneDisplay)) + '</dd>' +
          '<dt>Gap Prev</dt><dd>' + esc(meta.gapFromPrevMs !== null ? A.formatDuration(meta.gapFromPrevMs) : '—') + '</dd>' +
          '<dt>Length</dt><dd>' + msg.charCount + ' chars · ' + msg.wordCount + ' words' + (msg.isMultiline ? ' · ' + msg.lineCount + ' lines' : '') + '</dd>' +
          (burstInfo ? '<dt>Burst Mode</dt><dd><span class="mini-pill burst">Burst #' + burstInfo.number + '</span> ' + burstInfo.count + ' msgs in ' + esc(burstInfo.spanLabel) + ' <button type="button" class="link-btn" id="insp-isolate-burst">Isolate</button></dd>' : '') +
        '</dl>' +
      '</div>' +
      '<div class="insp-section">' +
        '<div class="insp-label">Signal Matches (Rule-based)</div>' +
        matchHtml +
      '</div>' +
      (entItems.length ? '<div class="insp-section"><div class="insp-label">Extracted Entities</div><div class="chip-group">' + entItems.join(' ') + '</div></div>' : '') +
      '<div class="insp-section">' +
        '<div class="insp-label">Custom Tags</div>' +
        '<div class="chip-group" id="insp-tags">' + (tagChips || '<span class="muted" style="font-size:11.5px">No tags yet</span>') + '</div>' +
        '<div class="tag-editor">' +
          '<input type="text" id="insp-tag-input" class="ctrl-input" placeholder="e.g. Exhibit A, Financial">' +
          '<button type="button" id="insp-tag-add" class="btn btn-secondary btn-sm">Add</button>' +
        '</div>' +
      '</div>' +
      '<div class="insp-section">' +
        '<div class="insp-label">Private Annotation Note</div>' +
        '<textarea id="insp-note-input" class="insp-note" placeholder="Add context or observations (saved locally in browser)…">' + esc(ann.note) + '</textarea>' +
      '</div>';

    if ($('insp-isolate-burst') && burstInfo) {
      $('insp-isolate-burst').addEventListener('click', function () {
        isolateBurst(burstInfo.id);
      });
    }

    $('insp-star-btn').addEventListener('click', function () {
      var nextStar = !ann.bookmarked;
      updateAnnotation(msg, { bookmarked: nextStar });
      if (state.filters.bookmarkedOnly) renderConversationView({ skipScrollReset: true });
      else updateRowBookmarkInPlace(msg.id, nextStar);
      renderInspector();
    });

    $('insp-copy-btn').addEventListener('click', function () {
      var cite = '[#' + msg.index + ' | ' + msg.displayDateTime + ' | ' + msg.direction + ' | ' +
        mask.maskName(msg.threadLabel) + ' (' + mask.maskPhone(msg.rawPhone) + ') | ' + msg.sourceFile + ':' + msg.sourceLine + ']\n' +
        mask.maskText(msg.content);
      copyText(cite, 'Citation copied');
    });

    function addTagFromInput() {
      var val = $('insp-tag-input').value.trim().replace(/^#+/, '');
      if (!val) return;
      var nextTags = ann.tags.slice();
      if (nextTags.indexOf(val) === -1) nextTags.push(val);
      updateAnnotation(msg, { tags: nextTags });
      renderConversationView();
      renderInspector();
    }
    $('insp-tag-add').addEventListener('click', addTagFromInput);
    $('insp-tag-input').addEventListener('keydown', function (e) {
      if (e.key === 'Enter') { e.preventDefault(); addTagFromInput(); }
    });

    $('inspector-body').querySelectorAll('[data-rm-tag]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var target = btn.getAttribute('data-rm-tag');
        var nextTags = ann.tags.filter(function (t) { return t !== target; });
        updateAnnotation(msg, { tags: nextTags });
        renderConversationView();
        renderInspector();
      });
    });

    $('insp-note-input').addEventListener('input', function (e) {
      updateAnnotation(msg, { note: e.target.value });
      // Refresh inline note preview lazily
      clearTimeout(state.noteSaveTimer);
      state.noteSaveTimer = setTimeout(function () {
        renderConversationView();
      }, 300);
    });
  }

  function openInBurstExplorer(burstId) {
    if (burstId) state.selectedBurstId = burstId;
    switchTab('bursts');
  }

  function getFilteredBursts() {
    var bf = state.burstExplorerFilters;
    var list = (state.analysis ? state.analysis.bursts : []).filter(function (b) {
      var ym = burstYearMonth(b);
      if (bf.threadKey !== 'all' && b.threadKey !== bf.threadKey) return false;
      if (bf.year !== 'all' && String(ym.year) !== bf.year) return false;
      if (bf.month !== 'all' && String(ym.month) !== bf.month) return false;
      if (bf.timeOfDay !== 'all' && b.timeOfDay !== bf.timeOfDay) return false;
      if (bf.pattern === 'batch' && !b.possibleBatchDelivery) return false;
      if (bf.pattern === 'onesided' && !b.oneSided) return false;
      if (bf.pattern === 'twosided' && b.oneSided) return false;
      if (bf.category === 'any' && !b.isFlagged) return false;
      if (bf.category === 'adverse' && !b.isAdverse) return false;
      if (bf.category !== 'all' && bf.category !== 'any' && bf.category !== 'adverse') {
        if (!b.categories.some(function (c) { return c.id === bf.category; })) return false;
      }
      return true;
    }).slice();

    if (bf.sort === 'newest') list.sort(function (a, b) { return b.startTs - a.startTs; });
    else if (bf.sort === 'largest') list.sort(function (a, b) { return b.count - a.count || a.startTs - b.startTs; });
    else if (bf.sort === 'fastest') list.sort(function (a, b) { return b.ratePerMin - a.ratePerMin || b.count - a.count; });
    else list.sort(function (a, b) { return a.startTs - b.startTs; });

    return list;
  }

  function renderBurstExplorer() {
    if (!state.analysis) return;
    var mask = getMaskers();
    var s = state.analysis.summary;
    var bf = state.burstExplorerFilters;
    var metaMap = state.analysis.messageMeta;
    var msgById = {};
    state.messages.forEach(function (m) { msgById[m.id] = m; });

    $('bx-min-count').value = String(state.config.burstMinCount);
    $('bx-window-sec').value = String(state.config.burstWindowSeconds);
    $('bx-timeline-wrap').classList.toggle('hidden', !state.burstExplorerShowTimeline);
    $('bx-timeline-toggle').textContent = state.burstExplorerShowTimeline ? 'Hide Map' : 'Show Map';
    $('bx-timeline-toggle').setAttribute('aria-pressed', state.burstExplorerShowTimeline ? 'true' : 'false');

    // Populate filter dropdowns
    var thSel = $('bx-filter-thread');
    thSel.innerHTML = '<option value="all">All contacts</option>' +
      state.analysis.threads.map(function (t) {
        return '<option value="' + esc(t.threadKey) + '">' + esc(mask.maskName(t.label)) + '</option>';
      }).join('');
    thSel.value = bf.threadKey;

    var burstYmItems = state.analysis.bursts.map(burstYearMonth);
    var bxYm = populateYearMonthSelects(burstYmItems, $('bx-filter-year'), $('bx-filter-month'), bf.year, bf.month);
    bf.year = bxYm.year;
    bf.month = bxYm.month;

    var todSel = $('bx-filter-tod');
    todSel.innerHTML = '<option value="all">All time windows</option>' +
      state.analysis.timeWindowDefs.map(function (d) {
        return '<option value="' + esc(d.id) + '">' + esc(d.label + ' (' + d.shortRange + ')') + '</option>';
      }).join('');
    todSel.value = bf.timeOfDay;

    $('bx-filter-type').value = bf.pattern;

    var catSel = $('bx-filter-cat');
    catSel.innerHTML = '<option value="all">All signals</option><option value="adverse">Any abuse / threat</option><option value="any">Any flagged signal</option>' +
      state.analysis.categories.map(function (c) {
        return '<option value="' + esc(c.id) + '">' + esc(c.label) + '</option>';
      }).join('');
    catSel.value = bf.category;
    $('bx-sort').value = bf.sort;

    var anyBxFilter = bf.threadKey !== 'all' || bf.year !== 'all' || bf.month !== 'all' || bf.timeOfDay !== 'all' || bf.pattern !== 'all' || bf.category !== 'all';
    $('bx-reset-filters').classList.toggle('hidden', !anyBxFilter);

    var filteredBursts = getFilteredBursts();
    $('bx-summary').textContent = s.burstCount
      ? s.burstCount + ' burst' + (s.burstCount === 1 ? '' : 's') + ' across ' + s.burstMessageCount +
        ' messages (' + s.burstMessagePct + '% of text) · peak ' + (s.peakBurst ? s.peakBurst.count + ' msgs in ' + s.peakBurst.spanLabel : '—') +
        (filteredBursts.length !== s.burstCount ? ' · showing ' + filteredBursts.length + ' matching' : '')
      : 'No rapid-fire bursts detected at ≥' + state.config.burstMinCount + ' msgs within ' + state.config.burstWindowSeconds + 's gap. Try lowering sensitivity above.';
    $('bx-list-count').textContent = filteredBursts.length;

    // Auto-select first burst if needed
    if (!filteredBursts.length) {
      state.selectedBurstId = null;
    } else if (!state.selectedBurstId || !filteredBursts.some(function (b) { return b.id === state.selectedBurstId; })) {
      state.selectedBurstId = filteredBursts[0].id;
    }

    if (state.burstExplorerShowTimeline) {
      C.renderBurstTimeline($('bx-timeline-chart'), filteredBursts, {
        timeWindowDefs: state.analysis.timeWindowDefs,
        selectedBurstId: state.selectedBurstId,
        clickHint: 'Click any dot to read burst below',
        onSelectBurst: function (burstId) {
          state.selectedBurstId = burstId;
          renderBurstExplorer();
          var itemEl = $('bx-list').querySelector('[data-bx-id="' + burstId + '"]');
          if (itemEl) itemEl.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
        }
      });
    }

    var listEl = $('bx-list');
    if (!filteredBursts.length) {
      listEl.innerHTML = '<div class="chart-empty">No bursts match current filters.<br><small>Lower Min msgs or widen Gap above to detect more runs.</small></div>';
      $('bx-reader-bar').classList.add('hidden');
      $('bx-reader-meta').classList.add('hidden');
      $('bx-reader-stream').innerHTML = '<div class="empty-filtered"><h3>No burst selected</h3><p>Adjust burst filters or sensitivity thresholds above to explore rapid-fire message sequences.</p></div>';
      return;
    }

    listEl.innerHTML = filteredBursts.map(function (b) {
      var active = b.id === state.selectedBurstId ? ' active' : '';
      var recvPct = b.count ? Math.round((b.received / b.count) * 100) : 0;
      var sentPct = b.count ? Math.round((b.sent / b.count) * 100) : 0;
      var sigHtml = b.categories.slice(0, 3).map(function (c) {
        return '<span class="sig-chip sig-' + esc(c.color) + '">' + esc(c.label) + '</span>';
      }).join('');
      return (
        '<button type="button" class="bx-item' + (b.possibleBatchDelivery ? ' batch' : '') + active + '" data-bx-id="' + esc(b.id) + '">' +
          '<div class="bx-item-top">' +
            '<span class="bx-item-title">Burst #' + b.number + ' &middot; ' + b.count + ' msgs</span>' +
            '<span class="bx-item-time">' + esc(b.spanLabel) + '</span>' +
          '</div>' +
          '<div class="bx-item-sub">' +
            '<span>' + esc(b.dateDisplay) + '</span>' +
            '<span class="mono">' + esc(b.startTime) + '–' + esc(b.endTime) + '</span>' +
          '</div>' +
          '<div class="bx-item-sub">' +
            '<span>' + esc(mask.maskName(b.threadLabel)) + '</span>' +
            '<span class="mini-pill' + (b.timeOfDay === 'latenight' ? ' night' : '') + '">' + esc(b.timeOfDayLabel || '—') + '</span>' +
            (b.possibleBatchDelivery ? '<span class="mini-pill burst">Batch?</span>' : '') +
            (b.oneSided ? '<span class="mini-pill onesided">One-sided</span>' : '') +
          '</div>' +
          '<div class="thread-bar" style="margin-top:3px"><div class="thread-bar-r" style="width:' + recvPct + '%"></div><div class="thread-bar-s" style="width:' + sentPct + '%"></div></div>' +
          ((b.receivedAdverse || b.sentAdverse)
            ? '<div class="bx-item-sub" style="margin-top:2px"><span class="muted">Abuse/Threat:</span><span class="mono"><strong>' + b.receivedAdverse + 'R</strong> / <strong>' + b.sentAdverse + 'S</strong></span></div>'
            : '') +
          (sigHtml ? '<div class="bx-item-chips">' + sigHtml + '</div>' : '') +
          (b.sampleText ? '<div class="burst-sample">“' + esc(mask.maskText(b.sampleText)) + '”</div>' : '') +
        '</button>'
      );
    }).join('');

    listEl.querySelectorAll('[data-bx-id]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        state.selectedBurstId = btn.getAttribute('data-bx-id');
        renderBurstExplorer();
      });
    });

    // Selected Burst Reader
    var selIdx = filteredBursts.findIndex(function (b) { return b.id === state.selectedBurstId; });
    var selBurst = filteredBursts[selIdx];
    var hasPrev = selIdx > 0;
    var hasNext = selIdx < filteredBursts.length - 1;

    var bar = $('bx-reader-bar');
    bar.classList.remove('hidden');
    bar.innerHTML =
      '<div class="bx-nav-group">' +
        '<button type="button" class="btn btn-secondary btn-sm" id="bx-prev-btn"' + (hasPrev ? '' : ' disabled') + '>&larr; Prev</button>' +
        '<span class="bx-pos">' + (selIdx + 1) + ' of ' + filteredBursts.length + '</span>' +
        '<button type="button" class="btn btn-secondary btn-sm" id="bx-next-btn"' + (hasNext ? '' : ' disabled') + '>Next &rarr;</button>' +
      '</div>' +
      '<div class="bx-nav-group" style="flex-wrap:wrap">' +
        '<label class="inline-check"><input type="checkbox" id="bx-ctx-toggle"' + (state.burstExplorerShowContext ? ' checked' : '') + '> Surrounding context (&plusmn;3)</label>' +
        '<button type="button" class="btn btn-ghost btn-sm" id="bx-copy-btn">Copy Burst</button>' +
        '<button type="button" class="btn btn-ghost btn-sm" id="bx-export-html-btn">Export HTML</button>' +
        '<button type="button" class="btn btn-secondary btn-sm" id="bx-isolate-btn">Open in Conversation</button>' +
        '<button type="button" class="btn btn-primary btn-sm" id="bx-context-btn">View in Full Timeline</button>' +
      '</div>';

    var metaBar = $('bx-reader-meta');
    metaBar.classList.remove('hidden');
    var catSummary = selBurst.categories.map(function (c) {
      return '<span class="sig-chip sig-' + esc(c.color) + '">' + esc(c.label) + ' (' + c.count + ')</span>';
    }).join(' ');
    metaBar.innerHTML =
      '<span class="bx-meta-item"><strong>Burst #' + selBurst.number + '</strong> &middot; ' + esc(mask.maskName(selBurst.threadLabel)) + '</span>' +
      '<span class="bx-meta-item">When: <strong>' + esc(selBurst.dateDisplay) + ', ' + esc(selBurst.startTime) + '–' + esc(selBurst.endTime) + '</strong></span>' +
      '<span class="bx-meta-item">Window: <strong>' + esc(selBurst.timeOfDayLabel || '—') + '</strong></span>' +
      '<span class="bx-meta-item">Pace: <strong>' + selBurst.ratePerMin + '/min</strong> (' + esc(selBurst.spanLabel) + ')</span>' +
      '<span class="bx-meta-item">Split: <strong>' + selBurst.received + 'R / ' + selBurst.sent + 'S</strong></span>' +
      ((selBurst.receivedAdverse || selBurst.sentAdverse)
        ? '<span class="bx-meta-item">Abuse/Threat: <strong>' + selBurst.receivedAdverse + 'R / ' + selBurst.sentAdverse + 'S</strong></span>'
        : '') +
      '<span class="bx-meta-item">Gap before: <strong>' + esc(selBurst.gapBeforeLabel) + '</strong></span>' +
      (selBurst.possibleBatchDelivery ? '<span class="mini-pill burst">Batch/queued? (' + selBurst.sameSecPairs + ' pairs &le;1s)</span>' : '') +
      (catSummary ? '<span class="bx-meta-item">' + catSummary + '</span>' : '');

    function renderBubbleForExplorer(m, isContext, prevTs) {
      var meta = metaMap[m.id] || { categories: [] };
      var ann = getAnnotation(m);
      var dirCls = m.direction === 'Sent' ? 'sent' : 'received';
      var dispName = mask.maskName(m.threadLabel);
      var deltaHtml = '';
      if (!isContext && prevTs !== null && m.timestamp !== null) {
        var diffSec = Math.max(0, Math.round((m.timestamp - prevTs) / 1000));
        deltaHtml = '<span class="pace-pill' + (diffSec <= 1 ? ' fast' : '') + '">+' + diffSec + 's</span>';
      }
      var chips = meta.categories.map(function (c) {
        return '<span class="sig-chip sig-' + esc(c.color) + '" title="' + esc('Matched: ' + c.terms.join(', ')) + '">' + esc(c.label) + '</span>';
      }).join('');
      ann.tags.forEach(function (t) { chips += '<span class="tag-chip">#' + esc(t) + '</span>'; });
      return (
        '<div class="msg-row ' + dirCls + (isContext ? ' bx-context' : ' in-burst') + '" data-bx-msg="' + esc(m.id) + '">' +
          '<div class="bubble" role="button" tabindex="0">' +
            '<div class="bubble-actions">' +
              '<button type="button" class="act-btn ' + (ann.bookmarked ? 'starred' : '') + '" data-bx-star="' + esc(m.id) + '" title="Bookmark">' + (ann.bookmarked ? '&#9733;' : '&#9734;') + '</button>' +
              '<button type="button" class="act-btn" data-bx-jump="' + esc(m.id) + '" title="Open in full Conversation">Timeline</button>' +
            '</div>' +
            '<div class="bubble-top">' +
              '<span class="bubble-sender">' + esc(m.direction === 'Sent' ? 'You → ' + dispName : dispName) + '</span>' +
              '<span class="bubble-meta">' + deltaHtml + (ann.bookmarked ? '<span style="color:#eab308">&#9733;</span>' : '') + '#' + m.index + ' · ' + esc(m.displayTime) + '</span>' +
            '</div>' +
            '<div class="bubble-text">' + formatRichContent(mask.maskText(m.content), null) + '</div>' +
            (chips ? '<div class="bubble-bottom">' + chips + '</div>' : '') +
            (ann.note ? '<div class="bubble-note-preview">' + esc(ann.note) + '</div>' : '') +
          '</div>' +
        '</div>'
      );
    }

    var streamHtml = '<div class="bx-stream-inner">';
    var burstMsgs = selBurst.msgIds.map(function (id) { return msgById[id]; }).filter(Boolean);

    if (state.burstExplorerShowContext && selBurst.contextBeforeIds.length) {
      streamHtml += '<div class="bx-ctx-divider">&mdash; Before Burst (' + selBurst.contextBeforeIds.length + ' msg) &mdash;</div>';
      selBurst.contextBeforeIds.forEach(function (id) {
        if (msgById[id]) streamHtml += renderBubbleForExplorer(msgById[id], true, null);
      });
    }

    streamHtml += '<div class="burst-group-header"><span><strong>Burst #' + selBurst.number + ' Start</strong> &middot; ' +
      esc(selBurst.dateDisplay) + ', ' + esc(selBurst.startTime) + ' &middot; Gap before: ' + esc(selBurst.gapBeforeLabel) + '</span>' +
      '<span>#' + selBurst.startIndex + '–#' + selBurst.endIndex + '</span></div>';

    var prevTs = null;
    burstMsgs.forEach(function (m) {
      streamHtml += renderBubbleForExplorer(m, false, prevTs);
      if (m.timestamp !== null) prevTs = m.timestamp;
    });

    if (state.burstExplorerShowContext && selBurst.contextAfterIds.length) {
      streamHtml += '<div class="bx-ctx-divider">&mdash; After Burst (' + selBurst.contextAfterIds.length + ' msg) &mdash;</div>';
      selBurst.contextAfterIds.forEach(function (id) {
        if (msgById[id]) streamHtml += renderBubbleForExplorer(msgById[id], true, null);
      });
    }
    streamHtml += '</div>';

    var streamEl = $('bx-reader-stream');
    streamEl.innerHTML = streamHtml;
    streamEl.scrollTop = 0;

    if (hasPrev) $('bx-prev-btn').addEventListener('click', function () {
      state.selectedBurstId = filteredBursts[selIdx - 1].id;
      renderBurstExplorer();
    });
    if (hasNext) $('bx-next-btn').addEventListener('click', function () {
      state.selectedBurstId = filteredBursts[selIdx + 1].id;
      renderBurstExplorer();
    });
    $('bx-ctx-toggle').addEventListener('change', function (e) {
      state.burstExplorerShowContext = e.target.checked;
      renderBurstExplorer();
    });
    $('bx-isolate-btn').addEventListener('click', function () {
      isolateBurst(selBurst.id);
    });
    $('bx-context-btn').addEventListener('click', function () {
      jumpToMessage(selBurst.startMsgId, { resetFilters: true });
    });
    $('bx-copy-btn').addEventListener('click', function () {
      var lines = ['=== Burst #' + selBurst.number + ' | ' + selBurst.dateDisplay + ' ' + selBurst.startTime + '–' + selBurst.endTime +
        ' (' + selBurst.count + ' msgs, ' + selBurst.ratePerMin + '/min) ==='];
      burstMsgs.forEach(function (m) {
        lines.push('[#' + m.index + ' | ' + m.displayDateTime + ' | ' + m.direction + '] ' + mask.maskText(m.content));
      });
      copyText(lines.join('\n'), 'Burst transcript copied');
    });
    $('bx-export-html-btn').addEventListener('click', function () {
      var meta = { fileNames: state.fileNames, exportedAt: state.preamble && state.preamble.exportedAt, sha256: state.sha256 };
      var opts = buildExportOptions('Burst #' + selBurst.number + ' (' + selBurst.dateDisplay + ', ' + selBurst.startTime + '–' + selBurst.endTime + ')');
      opts.title = 'SMS Burst #' + selBurst.number + ' Report';
      downloadFile(P.exportToStandaloneHtml(burstMsgs, meta, opts), 'sms-burst-' + selBurst.number + '-' + selBurst.dateKey + '.html', 'text/html;charset=utf-8');
      showToast('Exported Burst #' + selBurst.number + ' HTML report');
    });

    streamEl.querySelectorAll('[data-bx-star]').forEach(function (btn) {
      btn.addEventListener('click', function (e) {
        e.stopPropagation();
        var m = msgById[btn.getAttribute('data-bx-star')];
        if (!m) return;
        var next = !getAnnotation(m).bookmarked;
        updateAnnotation(m, { bookmarked: next });
        renderBurstExplorer();
        showToast(next ? 'Message bookmarked' : 'Bookmark removed');
      });
    });
    streamEl.querySelectorAll('[data-bx-jump]').forEach(function (btn) {
      btn.addEventListener('click', function (e) {
        e.stopPropagation();
        jumpToMessage(btn.getAttribute('data-bx-jump'), { resetFilters: true });
      });
    });
    streamEl.querySelectorAll('[data-bx-msg]').forEach(function (row) {
      row.addEventListener('click', function (e) {
        if (e.target.tagName === 'A') return;
        jumpToMessage(row.getAttribute('data-bx-msg'), { resetFilters: true });
      });
    });
  }

  function isolateBurst(burstId, threadKeyOverride) {
    state.filters = defaultFilters();
    if (threadKeyOverride && threadKeyOverride !== 'all') state.filters.threadKey = threadKeyOverride;
    state.filters.burstId = burstId;
    switchTab('conversation');
    renderThreadSidebar();
    renderTimeFilterOptions();
    renderYearMonthFilters();
    renderCategoryChips();
    renderConversationView({ resetScroll: true });
  }

  /* Jump to message inside Conversation */
  function jumpToMessage(msgId, opts) {
    opts = opts || {};
    var msg = state.msgById[msgId];
    if (!msg) return;
    if (opts.resetFilters) {
      state.filters = defaultFilters();
    } else if (state.filters.threadKey !== 'all' && state.filters.threadKey !== msg.threadKey) {
      state.filters.threadKey = 'all';
    }
    switchTab('conversation');
    var list = getFilteredMessages();
    var pos = list.findIndex(function (m) { return m.id === msgId; });
    if (pos === -1) {
      state.filters = defaultFilters();
      list = getFilteredMessages();
      pos = list.findIndex(function (m) { return m.id === msgId; });
    }
    state.selectedMsgId = msgId;
    renderThreadSidebar();
    renderYearMonthFilters();
    renderCategoryChips();
    renderConversationView({ skipScrollReset: true });
    renderInspector();

    var vl = state.vList;
    if (!vl || vl.msgIndexById[msgId] === undefined) return;
    var vIdx = vl.msgIndexById[msgId];
    var scrollEl = state.viewMode === 'chat' ? $('chat-stream-wrap') : $('table-view-wrap');
    vl.pendingFlashId = msgId;

    requestAnimationFrame(function () {
      if (!state.vList || state.vList !== vl) return;
      var viewH = scrollEl.clientHeight || 700;
      scrollEl.scrollTop = Math.max(0, vl.offsets[vIdx] - viewH / 2 + vl.heights[vIdx] / 2);
      renderVirtualWindow(true);
      // Refine once after measuring the real rendered height of surrounding multiline bubbles
      requestAnimationFrame(function () {
        if (!state.vList || state.vList !== vl) return;
        var targetEl = (state.viewMode === 'chat' ? $('message-stream') : $('table-body')).querySelector('[data-msg-id="' + msgId + '"]');
        if (targetEl) {
          var sRect = scrollEl.getBoundingClientRect();
          var tRect = targetEl.getBoundingClientRect();
          var centerDiff = (tRect.top - sRect.top) - (sRect.height / 2 - tRect.height / 2);
          if (Math.abs(centerDiff) > 4) scrollEl.scrollTop += centerDiff;
          targetEl.classList.remove('flash');
          void targetEl.offsetWidth;
          targetEl.classList.add('flash');
          vl.pendingFlashId = null;
        }
      });
    });
  }

  /* Analytics */
  function renderAnalytics() {
    if (!state.analysis) return;
    var mask = getMaskers();

    // Thread scope dropdown
    var scopeSel = $('analytics-thread-filter');
    var scopeHtml = '<option value="all">All contacts (' + state.analysis.threads.length + ')</option>';
    state.analysis.threads.forEach(function (t) {
      scopeHtml += '<option value="' + esc(t.threadKey) + '">' + esc(mask.maskName(t.label)) + ' (' + t.total + ')</option>';
    });
    scopeSel.innerHTML = scopeHtml;
    scopeSel.value = state.analyticsScopeThread;

    var aScopeMsgs = state.analyticsScopeThread === 'all'
      ? state.messages
      : state.messages.filter(function (m) { return m.threadKey === state.analyticsScopeThread; });
    var aYm = populateYearMonthSelects(
      aScopeMsgs,
      $('analytics-year-filter'),
      $('analytics-month-filter'),
      state.analyticsScopeYear,
      state.analyticsScopeMonth
    );
    state.analyticsScopeYear = aYm.year;
    state.analyticsScopeMonth = aYm.month;

    var data = getScopedAnalytics();
    var s = data.summary;

    var kpis = [
      { label: 'Total Records', value: s.totalRecords, sub: s.textMessages + ' text · ' + s.alertMessages + ' carrier alerts', action: null },
      { label: 'Received / Sent', value: s.receivedPct + '% / ' + s.sentPct + '%', sub: s.receivedCount + ' recv · ' + s.sentCount + ' sent', action: null },
      { label: 'Missed Calls (Alerts)', value: s.missedCallsTotal, sub: s.alertMessages + ' carrier alert SMS', action: 'alerts' },
      { label: 'Active Days', value: s.activeDays, sub: s.spanDays + ' day span · streak ' + s.longestStreak + 'd', action: null },
      { label: 'Late Night (' + s.lateNightLabel + ')', value: s.lateNightPct + '%', sub: s.lateNightCount + ' text messages', action: 'latenight' },
      { label: 'Peak Time Window', value: s.peakTimeWindow ? s.peakTimeWindow.label : '—', sub: s.peakTimeWindow ? s.peakTimeWindow.rangeLabel + ' · ' + s.peakTimeWindow.pct + '%' : 'No text messages', action: s.peakTimeWindow ? 'tod:' + s.peakTimeWindow.id : null },
      { label: 'Burst Mode Windows', value: s.burstCount, sub: s.peakBurst ? s.burstMessageCount + ' msgs (' + s.burstMessagePct + '%) · peak ' + s.peakBurst.count : 'None detected', action: s.burstCount ? 'bursts' : null },
      { label: 'Longest Silence', value: s.longestGap ? s.longestGap.durationLabel : '—', sub: s.longestGap ? 'Ended ' + s.longestGap.toDisplay.split(',')[0] : 'Single window', action: null },
      { label: 'Median Reply', value: s.medianReplySentLabel, sub: 'Their reply: ' + s.medianReplyReceivedLabel, action: null }
    ];
    $('kpi-grid').innerHTML = kpis.map(function (k) {
      return '<div class="kpi-card' + (k.action ? ' clickable' : '') + '"' + (k.action ? ' data-kpi-action="' + esc(k.action) + '" role="button" tabindex="0"' : '') + '>' +
        '<div class="kpi-label">' + esc(k.label) + '</div><div class="kpi-value">' + esc(k.value) + '</div><div class="kpi-sub">' + esc(k.sub) + '</div></div>';
    }).join('');
    $('kpi-grid').querySelectorAll('[data-kpi-action]').forEach(function (card) {
      card.addEventListener('click', function () {
        var act = card.getAttribute('data-kpi-action');
        state.filters = defaultFilters();
        if (state.analyticsScopeThread !== 'all') state.filters.threadKey = state.analyticsScopeThread;
        if (state.analyticsScopeYear !== 'all') state.filters.year = state.analyticsScopeYear;
        if (state.analyticsScopeMonth !== 'all') state.filters.month = state.analyticsScopeMonth;
        if (act === 'alerts') state.filters.kind = 'alerts';
        else if (act === 'latenight') state.filters.timeOfDay = 'latenight';
        else if (act === 'bursts') state.filters.burstsOnly = true;
        else if (act.indexOf('tod:') === 0) state.filters.timeOfDay = act.slice(4);
        switchTab('conversation');
        renderThreadSidebar();
        renderTimeFilterOptions();
        renderYearMonthFilters();
        renderCategoryChips();
        renderConversationView();
      });
    });

    $('timeline-meta').textContent = s.firstDate + ' – ' + s.lastDate;
    $('avg-length-meta').textContent = 'Average ' + s.avgChars + ' chars · ' + s.multilineCount + ' multiline';
    $('burst-criteria-meta').textContent = '≥' + data.config.burstMinCount + ' msgs within ' + data.config.burstWindowSeconds + 's gap · ' + s.burstMessageCount + ' total burst msgs (' + s.burstMessagePct + '%)';
    $('sessions-meta').textContent = s.sessionCount + ' sessions (split gap: ' + data.config.sessionGapMinutes + ' min)';
    $('threads-table-meta').textContent = state.analysis.threads.length + ' unique contact(s)';

    C.renderDailyTimeline($('chart-daily'), data.daily, {
      onSelectDate: function (dateKey) {
        state.filters = defaultFilters();
        if (state.analyticsScopeThread !== 'all') state.filters.threadKey = state.analyticsScopeThread;
        state.filters.dateFrom = dateKey;
        state.filters.dateTo = dateKey;
        switchTab('conversation');
        renderThreadSidebar();
        renderTimeFilterOptions();
        renderCategoryChips();
        renderConversationView();
      }
    });

    C.renderTimeOfDayBreakdown($('chart-tod'), data.timeOfDay, {
      onSelectWindow: function (todId) {
        state.filters = defaultFilters();
        if (state.analyticsScopeThread !== 'all') state.filters.threadKey = state.analyticsScopeThread;
        if (state.analyticsScopeYear !== 'all') state.filters.year = state.analyticsScopeYear;
        if (state.analyticsScopeMonth !== 'all') state.filters.month = state.analyticsScopeMonth;
        state.filters.timeOfDay = todId;
        switchTab('conversation');
        renderThreadSidebar();
        renderTimeFilterOptions();
        renderYearMonthFilters();
        renderCategoryChips();
        renderConversationView();
      }
    });

    C.renderHourlyChart($('chart-hourly'), data.hourly, {
      timeWindowDefs: data.timeWindowDefs,
      onSelectHour: function (hr) {
        state.filters = defaultFilters();
        if (state.analyticsScopeThread !== 'all') state.filters.threadKey = state.analyticsScopeThread;
        if (state.analyticsScopeYear !== 'all') state.filters.year = state.analyticsScopeYear;
        if (state.analyticsScopeMonth !== 'all') state.filters.month = state.analyticsScopeMonth;
        state.filters.hourExact = hr;
        switchTab('conversation');
        renderThreadSidebar();
        renderTimeFilterOptions();
        renderYearMonthFilters();
        renderCategoryChips();
        renderConversationView();
      }
    });

    C.renderHeatmap($('chart-heatmap'), data.heatmap, {
      onSelectCell: function (wd, hr) {
        state.filters = defaultFilters();
        if (state.analyticsScopeThread !== 'all') state.filters.threadKey = state.analyticsScopeThread;
        if (state.analyticsScopeYear !== 'all') state.filters.year = state.analyticsScopeYear;
        if (state.analyticsScopeMonth !== 'all') state.filters.month = state.analyticsScopeMonth;
        state.filters.weekdayExact = wd;
        state.filters.hourExact = hr;
        switchTab('conversation');
        renderThreadSidebar();
        renderTimeFilterOptions();
        renderYearMonthFilters();
        renderCategoryChips();
        renderConversationView();
      }
    });

    function openFilteredFromAnalytics(dir, catId) {
      state.filters = defaultFilters();
      if (state.analyticsScopeThread !== 'all') state.filters.threadKey = state.analyticsScopeThread;
      if (state.analyticsScopeYear !== 'all') state.filters.year = state.analyticsScopeYear;
      if (state.analyticsScopeMonth !== 'all') state.filters.month = state.analyticsScopeMonth;
      state.filters.direction = dir || 'all';
      state.filters.category = catId || 'all';
      $('search-input').value = '';
      $('filter-direction').value = state.filters.direction;
      switchTab('conversation');
      renderThreadSidebar();
      renderTimeFilterOptions();
      renderYearMonthFilters();
      renderCategoryChips();
      renderConversationView();
    }

    C.renderDirectionalBreakdown($('chart-directional'), data.directionalSummary, {
      onFilter: function (dir, catId) {
        openFilteredFromAnalytics(dir, catId);
      }
    });

    C.renderCategoryBars($('chart-categories'), data.categories, s.textMessages, {
      onSelectCategory: function (catId) {
        openFilteredFromAnalytics('all', catId);
      },
      onSelectDirectionCategory: function (dir, catId) {
        openFilteredFromAnalytics(dir, catId);
      }
    });

    C.renderLengthBuckets($('chart-lengths'), data.lengthBuckets);

    // Words & bigrams
    $('opt-stopwords').checked = state.config.excludeStopwords;
    $('opt-min-word-len').value = String(state.config.minWordLength);

    var wc = $('word-cloud');
    if (!data.topWords.length) {
      wc.innerHTML = '<div class="muted">No words meet current filters.</div>';
    } else {
      var maxW = data.topWords[0].count;
      wc.innerHTML = data.topWords.map(function (w) {
        var size = (11.5 + (w.count / maxW) * 6.5).toFixed(1);
        return '<button type="button" class="word-pill" style="font-size:' + size + 'px" data-word="' + esc(w.word) + '">' + esc(w.word) + '<span>' + w.count + '</span></button>';
      }).join('');
      wc.querySelectorAll('.word-pill').forEach(function (btn) {
        btn.addEventListener('click', function () {
          state.filters = defaultFilters();
          if (state.analyticsScopeThread !== 'all') state.filters.threadKey = state.analyticsScopeThread;
          state.filters.search = btn.getAttribute('data-word');
          switchTab('conversation');
          $('search-input').value = state.filters.search;
          renderConversationView();
        });
      });
    }

    var bgEl = $('bigram-list');
    if (!data.topBigrams.length) {
      bgEl.innerHTML = '<div class="muted" style="font-size:12px">No repeated 2-word phrases found.</div>';
    } else {
      bgEl.innerHTML = data.topBigrams.map(function (b) {
        return '<button type="button" class="bigram-item" data-phrase="' + esc(b.phrase) + '"><span>' + esc(b.phrase) + '</span><strong>' + b.count + '</strong></button>';
      }).join('');
      bgEl.querySelectorAll('.bigram-item').forEach(function (btn) {
        btn.addEventListener('click', function () {
          state.filters = defaultFilters();
          if (state.analyticsScopeThread !== 'all') state.filters.threadKey = state.analyticsScopeThread;
          state.filters.search = '"' + btn.getAttribute('data-phrase') + '"';
          switchTab('conversation');
          $('search-input').value = state.filters.search;
          renderConversationView();
        });
      });
    }

    // Contact breakdown table
    $('analytics-threads-body').innerHTML = state.analysis.threads.map(function (t) {
      var raws = t.rawPhoneList.map(function (p) { return mask.maskPhone(p); }).join(', ');
      var rAdv = t.receivedAdverse || 0;
      var sAdv = t.sentAdverse || 0;
      var advCell = (rAdv || sAdv)
        ? '<span class="hbar-split-btns" style="justify-content:flex-end">' +
            '<button type="button" class="dir-pill-btn recv" data-thread-adv="' + esc(t.threadKey) + '" data-thread-dir="Received"' + (rAdv ? '' : ' disabled') + ' title="View ' + rAdv + ' Received abuse/threat messages">R:' + rAdv + '</button>' +
            '<button type="button" class="dir-pill-btn sent" data-thread-adv="' + esc(t.threadKey) + '" data-thread-dir="Sent"' + (sAdv ? '' : ' disabled') + ' title="View ' + sAdv + ' Sent abuse/threat messages">S:' + sAdv + '</button>' +
          '</span>'
        : '<span class="muted">0 / 0</span>';
      return (
        '<tr data-open-thread="' + esc(t.threadKey) + '">' +
          '<td><strong>' + esc(mask.maskName(t.label)) + '</strong></td>' +
          '<td class="mono">' + esc(mask.maskPhone(t.phoneDisplay)) + '</td>' +
          '<td class="mono muted" style="font-size:11.5px">' + esc(raws) + '</td>' +
          '<td class="num">' + t.textMessages + '</td>' +
          '<td class="num">' + t.received + '</td>' +
          '<td class="num">' + t.sent + '</td>' +
          '<td class="num">' + t.missedCalls + '</td>' +
          '<td class="num">' + advCell + '</td>' +
          '<td class="num">' + t.flagged + '</td>' +
          '<td style="white-space:nowrap">' + esc(t.firstDate) + ' – ' + esc(t.lastDate) + '</td>' +
        '</tr>'
      );
    }).join('');
    $('analytics-threads-body').querySelectorAll('[data-thread-adv]').forEach(function (btn) {
      btn.addEventListener('click', function (e) {
        e.stopPropagation();
        state.filters = defaultFilters();
        state.filters.threadKey = btn.getAttribute('data-thread-adv');
        state.filters.direction = btn.getAttribute('data-thread-dir');
        state.filters.category = 'adverse';
        $('search-input').value = '';
        $('filter-direction').value = state.filters.direction;
        switchTab('conversation');
        renderThreadSidebar();
        renderTimeFilterOptions();
        renderYearMonthFilters();
        renderCategoryChips();
        renderConversationView();
      });
    });
    $('analytics-threads-body').querySelectorAll('[data-open-thread]').forEach(function (tr) {
      tr.addEventListener('click', function () {
        state.filters = defaultFilters();
        state.filters.threadKey = tr.getAttribute('data-open-thread');
        $('search-input').value = '';
        $('filter-direction').value = 'all';
        switchTab('conversation');
        renderThreadSidebar();
        renderConversationView();
      });
    });

    // Bursts timeline, time-of-day breakdown & interactive list
    $('view-all-bursts-btn').classList.toggle('hidden', !data.bursts.length);
    var todBurstStrip = $('bursts-tod-summary');
    if (!data.bursts.length) {
      todBurstStrip.innerHTML = '';
    } else {
      todBurstStrip.innerHTML = data.timeOfDay.map(function (t) {
        return '<span class="mini-pill' + (t.burstCount ? ' burst' : '') + '">' + esc(t.label) + ' (' + esc(t.shortRange) + '): ' + t.burstCount + '</span>';
      }).join('');
    }
    C.renderBurstTimeline($('chart-burst-timeline'), data.bursts, {
      timeWindowDefs: data.timeWindowDefs,
      onSelectBurst: function (burstId) {
        // When viewing a scoped thread, map back to global burst id matching same startMsgId
        var scopedBurst = data.bursts.find(function (b) { return b.id === burstId; });
        var globalBurst = scopedBurst && state.analysis.bursts.find(function (gb) { return gb.startMsgId === scopedBurst.startMsgId; });
        isolateBurst(globalBurst ? globalBurst.id : burstId, state.analyticsScopeThread);
      }
    });

    var bl = $('bursts-list');
    if (!data.bursts.length) {
      bl.innerHTML = '<div class="muted" style="font-size:12.5px">No rapid-fire bursts detected under current threshold.</div>';
    } else {
      bl.innerHTML = data.bursts.map(function (b) {
        var gb = state.analysis.bursts.find(function (x) { return x.startMsgId === b.startMsgId; });
        var targetId = gb ? gb.id : b.id;
        return (
          '<div class="burst-card' + (b.possibleBatchDelivery ? ' batch' : '') + '">' +
            '<div class="list-card-title">Burst #' + b.number + ': ' + b.count + ' msgs in ' + esc(b.spanLabel) + ' (' + b.ratePerMin + '/min)' +
            (b.possibleBatchDelivery ? ' <span class="mini-pill burst">Batch/queued?</span>' : '') + '</div>' +
            '<div class="list-card-sub">' + esc(b.dateDisplay) + ', ' + esc(b.startTime) + '–' + esc(b.endTime) +
            ' · ' + esc(b.timeOfDayLabel || 'Window') + ' · ' + b.received + 'R / ' + b.sent + 'S</div>' +
            (b.sampleText ? '<div class="burst-sample">“' + esc(mask.maskText(b.sampleText)) + '”</div>' : '') +
            '<div class="burst-card-actions">' +
              '<button type="button" class="btn btn-secondary btn-sm" data-bx-open="' + esc(targetId) + '">Explore burst</button>' +
              '<button type="button" class="btn btn-ghost btn-sm" data-burst-only="' + esc(targetId) + '">Isolate</button>' +
              '<button type="button" class="link-btn" data-jump="' + esc(b.startMsgId) + '">Context &rarr;</button>' +
            '</div>' +
          '</div>'
        );
      }).join('');
      bl.querySelectorAll('[data-bx-open]').forEach(function (btn) {
        btn.addEventListener('click', function () {
          openInBurstExplorer(btn.getAttribute('data-bx-open'));
        });
      });
      bl.querySelectorAll('[data-burst-only]').forEach(function (btn) {
        btn.addEventListener('click', function () {
          isolateBurst(btn.getAttribute('data-burst-only'), state.analyticsScopeThread);
        });
      });
      bl.querySelectorAll('[data-jump]').forEach(function (btn) {
        btn.addEventListener('click', function () { jumpToMessage(btn.getAttribute('data-jump'), { resetFilters: true }); });
      });
    }

    // Gaps list
    var gl = $('gaps-list');
    if (!data.gaps.length) {
      gl.innerHTML = '<div class="muted" style="font-size:12.5px">No silence gaps &ge; 6 hours.</div>';
    } else {
      gl.innerHTML = data.gaps.map(function (g) {
        return (
          '<button type="button" class="list-card" data-jump="' + esc(g.afterMsgId) + '">' +
            '<div>' +
              '<div class="list-card-title">' + esc(g.durationLabel) + ' silence</div>' +
              '<div class="list-card-sub">' + esc(g.fromDisplay) + ' &rarr; ' + esc(g.toDisplay) + '</div>' +
            '</div>' +
            '<span class="link-btn">Jump &rarr;</span>' +
          '</button>'
        );
      }).join('');
      gl.querySelectorAll('[data-jump]').forEach(function (btn) {
        btn.addEventListener('click', function () { jumpToMessage(btn.getAttribute('data-jump'), { resetFilters: true }); });
      });
    }

    // Sessions table
    var sb = $('sessions-body');
    sb.innerHTML = data.sessions.map(function (sx) {
      var sigs = sx.categoryList.map(function (l) { return '<span class="mini-pill">' + esc(l) + '</span>'; }).join(' ');
      if (sx.hasBurst) sigs += ' <span class="mini-pill burst">Burst</span>';
      if (sx.oneSided) sigs += ' <span class="mini-pill onesided">One-sided</span>';
      if (sx.onlyAlerts) sigs = '<span class="sig-chip sig-amber">' + sx.missedCalls + ' missed call(s)</span>';
      return (
        '<tr data-jump="' + esc(sx.startMsgId) + '">' +
          '<td><strong>#' + sx.number + '</strong></td>' +
          '<td>' + esc(sx.startDisplay) + (sx.timeOfDayLabel ? '<br><span class="muted" style="font-size:10.5px">' + esc(sx.timeOfDayLabel) + '</span>' : '') + '</td>' +
          '<td>' + esc(sx.durationLabel) + '</td>' +
          '<td>' + esc(sx.gapLabel) + '</td>' +
          '<td class="num">' + sx.total + '</td>' +
          '<td class="mono">' + sx.received + ' / ' + sx.sent + (sx.alerts ? ' (+' + sx.alerts + 'A)' : '') + '</td>' +
          '<td>' + esc(sx.initiator) + '</td>' +
          '<td>' + (sigs || '<span class="muted">—</span>') + '</td>' +
          '<td><span class="link-btn">View</span></td>' +
        '</tr>'
      );
    }).join('');
    sb.querySelectorAll('[data-jump]').forEach(function (tr) {
      tr.addEventListener('click', function () { jumpToMessage(tr.getAttribute('data-jump'), { resetFilters: true }); });
    });
  }

  /* Extractors */
  function renderExtractors() {
    if (!state.analysis) return;
    var ex = state.analysis.extracts;
    var mask = getMaskers();
    var bookmarked = state.messages.filter(function (m) {
      var a = getAnnotation(m);
      return a.bookmarked || a.tags.length || a.note.trim();
    });
    var multiline = state.messages.filter(function (m) { return !m.isAlert && (m.isMultiline || m.charCount >= 160); });

    var tabs = [
      { id: 'urls', label: 'Links / URLs', count: ex.urls.length },
      { id: 'alerts', label: 'Carrier Missed Calls', count: ex.alerts.length },
      { id: 'bursts', label: 'Burst Mode Windows', count: state.analysis.bursts.length },
      { id: 'entities', label: 'Amounts & Legal Refs', count: ex.amounts.length + ex.legalRefs.length },
      { id: 'phones', label: 'Phone #s in Text', count: ex.phones.length },
      { id: 'notes', label: 'Bookmarked & Notes', count: bookmarked.length },
      { id: 'long', label: 'Multiline / Long', count: multiline.length }
    ];

    var st = $('extractor-subtabs');
    st.innerHTML = tabs.map(function (t) {
      return '<button type="button" class="subtab-btn ' + (state.extractorTab === t.id ? 'active' : '') + '" data-ext="' + t.id + '">' +
        esc(t.label) + ' <span class="subtab-count">' + t.count + '</span></button>';
    }).join('');
    st.querySelectorAll('.subtab-btn').forEach(function (btn) {
      btn.addEventListener('click', function () {
        state.extractorTab = btn.getAttribute('data-ext');
        renderExtractors();
      });
    });

    var container = $('extractor-content');
    var html = '';

    if (state.extractorTab === 'urls') {
      if (!ex.urls.length) html = '<div class="chart-empty">No URLs found in messages.</div>';
      else {
        html = '<div class="table-scroll"><table class="data-table"><thead><tr><th>#</th><th>Date / Time</th><th>Contact</th><th>Domain</th><th>URL</th><th></th></tr></thead><tbody>' +
          ex.urls.map(function (u) {
            return '<tr data-jump="' + esc(u.msgId) + '"><td class="col-idx">#' + u.index + '</td><td class="col-dt">' + esc(u.displayDateTime) + '</td><td>' + esc(mask.maskName(u.threadLabel)) + '</td><td><span class="mini-pill">' + esc(u.domain) + '</span></td><td style="word-break:break-all"><a href="' + esc(u.url) + '" target="_blank" rel="noopener noreferrer">' + esc(u.url) + '</a></td><td><span class="link-btn">Context</span></td></tr>';
          }).join('') + '</tbody></table></div>';
      }
    } else if (state.extractorTab === 'alerts') {
      var totalMissed = state.analysis.summary.missedCallsTotal;
      if (!ex.alerts.length) html = '<div class="chart-empty">No carrier missed-call alert SMS detected.</div>';
      else {
        html = '<div class="card-head"><h3>Carrier Missed-Call Alerts</h3><span class="card-meta">' + ex.alerts.length + ' alerts · ' + totalMissed + ' total missed calls</span></div>' +
          '<div class="table-scroll"><table class="data-table"><thead><tr><th>#</th><th>Alert Received</th><th>Carrier</th><th>Contact</th><th>From</th><th class="num">Count</th><th>Last Missed Call</th><th></th></tr></thead><tbody>' +
          ex.alerts.map(function (al) {
            return '<tr data-jump="' + esc(al.msgId) + '"><td class="col-idx">#' + al.index + '</td><td class="col-dt">' + esc(al.displayDateTime) + '</td><td>' + esc(al.carrier) + '</td><td>' + esc(mask.maskName(al.threadLabel)) + '</td><td class="mono">' + esc(mask.maskPhone(al.fromNumber)) + '</td><td class="num"><strong>' + al.count + '</strong></td><td>' + esc([al.lastCallTime, al.lastCallDate].filter(Boolean).join(' on ') || '—') + '</td><td><span class="link-btn">Context</span></td></tr>';
          }).join('') + '</tbody></table></div>';
      }
    } else if (state.extractorTab === 'bursts') {
      var allBursts = state.analysis.bursts;
      if (!allBursts.length) html = '<div class="chart-empty">No burst windows detected under current Settings threshold.</div>';
      else {
        html = '<div class="card-head"><h3>Burst Mode Windows</h3><span class="card-meta">' + allBursts.length + ' burst(s) · ' + state.analysis.summary.burstMessageCount + ' total msgs</span></div>' +
          '<div class="table-scroll"><table class="data-table"><thead><tr><th>Burst</th><th>Date</th><th>Time Span</th><th>Window</th><th class="num">Msgs</th><th>Rate</th><th>Split (R/S)</th><th>Note</th><th></th></tr></thead><tbody>' +
          allBursts.map(function (b) {
            return '<tr data-burst-only="' + esc(b.id) + '">' +
              '<td><strong>#' + b.number + '</strong></td>' +
              '<td style="white-space:nowrap">' + esc(b.dateDisplay) + '</td>' +
              '<td class="mono" style="white-space:nowrap">' + esc(b.startTime) + '–' + esc(b.endTime) + '</td>' +
              '<td><span class="mini-pill">' + esc(b.timeOfDayLabel || '—') + '</span></td>' +
              '<td class="num"><strong>' + b.count + '</strong></td>' +
              '<td class="mono">' + b.ratePerMin + '/min</td>' +
              '<td class="mono">' + b.received + ' / ' + b.sent + '</td>' +
              '<td>' + (b.possibleBatchDelivery ? '<span class="mini-pill burst">Batch/queued?</span>' : '<span class="muted">Rapid</span>') + '</td>' +
              '<td style="white-space:nowrap"><button type="button" class="link-btn" data-burst-only="' + esc(b.id) + '">Only burst</button> &middot; <button type="button" class="link-btn" data-jump="' + esc(b.startMsgId) + '">Context</button></td>' +
            '</tr>';
          }).join('') + '</tbody></table></div>';
      }
    } else if (state.extractorTab === 'entities') {
      var combined = ex.legalRefs.map(function (r) { return { kind: 'Legal Ref', item: r }; })
        .concat(ex.amounts.map(function (a) { return { kind: 'Amount', item: a }; }));
      if (!combined.length) html = '<div class="chart-empty">No amounts or legal references matched.</div>';
      else {
        html = '<div class="table-scroll"><table class="data-table"><thead><tr><th>#</th><th>Type</th><th>Match</th><th>Date / Time</th><th>Snippet</th><th></th></tr></thead><tbody>' +
          combined.map(function (row) {
            var it = row.item;
            return '<tr data-jump="' + esc(it.msgId) + '"><td class="col-idx">#' + it.index + '</td><td><span class="sig-chip ' + (row.kind === 'Legal Ref' ? 'sig-amber' : 'sig-emerald') + '">' + row.kind + '</span></td><td class="mono"><strong>' + esc(it.value) + '</strong></td><td class="col-dt">' + esc(it.displayDateTime) + '</td><td>' + esc(mask.maskText(it.snippet)) + '</td><td><span class="link-btn">Context</span></td></tr>';
          }).join('') + '</tbody></table></div>';
      }
    } else if (state.extractorTab === 'phones') {
      if (!ex.phones.length) html = '<div class="chart-empty">No phone numbers mentioned inside message bodies.</div>';
      else {
        html = '<div class="table-scroll"><table class="data-table"><thead><tr><th>#</th><th>Date / Time</th><th>Contact</th><th>Number in Text</th><th></th></tr></thead><tbody>' +
          ex.phones.map(function (p) {
            return '<tr data-jump="' + esc(p.msgId) + '"><td class="col-idx">#' + p.index + '</td><td class="col-dt">' + esc(p.displayDateTime) + '</td><td>' + esc(mask.maskName(p.threadLabel)) + '</td><td class="mono">' + esc(mask.maskPhone(p.value)) + '</td><td><span class="link-btn">Context</span></td></tr>';
          }).join('') + '</tbody></table></div>';
      }
    } else if (state.extractorTab === 'notes') {
      if (!bookmarked.length) html = '<div class="chart-empty">No bookmarked or annotated messages yet. Star messages or add notes in the Conversation Inspector.</div>';
      else {
        html = '<div class="table-scroll"><table class="data-table"><thead><tr><th>#</th><th>Date / Time</th><th>Dir</th><th>Message</th><th>Tags / Note</th><th></th></tr></thead><tbody>' +
          bookmarked.map(function (m) {
            var a = getAnnotation(m);
            var tHtml = a.tags.map(function (t) { return '<span class="tag-chip">#' + esc(t) + '</span>'; }).join(' ');
            return '<tr data-jump="' + esc(m.id) + '"><td class="col-idx">' + (a.bookmarked ? '&#9733; ' : '') + '#' + m.index + '</td><td class="col-dt">' + esc(m.displayDateTime) + '</td><td>' + esc(m.direction) + '</td><td><div class="table-msg-text">' + esc(mask.maskText(m.content).slice(0, 180)) + '</div></td><td>' + tHtml + (a.note ? '<div style="margin-top:4px;font-size:12px">' + esc(a.note) + '</div>' : '') + '</td><td><span class="link-btn">Context</span></td></tr>';
          }).join('') + '</tbody></table></div>';
      }
    } else {
      if (!multiline.length) html = '<div class="chart-empty">No multiline or long messages found.</div>';
      else {
        html = '<div class="table-scroll"><table class="data-table"><thead><tr><th>#</th><th>Date / Time</th><th>Dir</th><th>Length</th><th>Preview</th><th></th></tr></thead><tbody>' +
          multiline.map(function (m) {
            return '<tr data-jump="' + esc(m.id) + '"><td class="col-idx">#' + m.index + '</td><td class="col-dt">' + esc(m.displayDateTime) + '</td><td>' + esc(m.direction) + '</td><td class="mono">' + m.charCount + 'c / ' + m.lineCount + 'L</td><td><div class="table-msg-text">' + esc(mask.maskText(m.content)) + '</div></td><td><span class="link-btn">Context</span></td></tr>';
          }).join('') + '</tbody></table></div>';
      }
    }

    container.innerHTML = html;
    container.querySelectorAll('[data-burst-only]').forEach(function (el) {
      el.addEventListener('click', function (e) {
        e.stopPropagation();
        isolateBurst(el.getAttribute('data-burst-only'));
      });
    });
    container.querySelectorAll('[data-jump]').forEach(function (el) {
      el.addEventListener('click', function (e) {
        if (e.target.tagName === 'A') return;
        e.stopPropagation();
        jumpToMessage(el.getAttribute('data-jump'), { resetFilters: true });
      });
    });
  }

  /* Settings */
  function buildHourOptionsHtml(selected) {
    var out = '';
    for (var h = 0; h < 24; h++) {
      var lbl = (h < 10 ? '0' : '') + h + ':00';
      out += '<option value="' + h + '"' + (h === selected ? ' selected' : '') + '>' + lbl + '</option>';
    }
    return out;
  }

  function readTodInputs() {
    return {
      lateNightStart: Number($('cfg-tod-latenight').value),
      morningStart: Number($('cfg-tod-morning').value),
      afternoonStart: Number($('cfg-tod-afternoon').value),
      eveningStart: Number($('cfg-tod-evening').value)
    };
  }

  function updateTodPreview() {
    var candidate = readTodInputs();
    var valid = A.isValidTimeWindows(candidate);
    var errEl = $('tod-validation-error');
    var prevEl = $('tod-preview-pills');
    if (!valid) {
      errEl.textContent = 'Hours must be 4 distinct start times in clockwise order: Late Night → Morning → Afternoon → Evening (wrap-around like 23:00 → 05:00 → 12:00 → 17:00 is allowed).';
      errEl.classList.remove('hidden');
      prevEl.innerHTML = '';
      return false;
    }
    errEl.classList.add('hidden');
    prevEl.innerHTML = A.getTimeWindowDefs(candidate).map(function (d) {
      return '<span class="mini-pill' + (d.id === 'latenight' ? ' night' : '') + '"><strong>' + esc(d.label) + ':</strong> ' + esc(d.rangeLabel) + '</span>';
    }).join('');
    return true;
  }

  function syncSettingsUI() {
    $('cfg-session-gap').value = String(state.config.sessionGapMinutes);
    $('cfg-burst-count').value = String(state.config.burstMinCount);
    $('cfg-burst-window').value = String(state.config.burstWindowSeconds);
    $('cfg-normalize-phones').checked = state.config.normalizePhones;
    $('cfg-custom-stopwords').value = (state.config.customStopwords || []).join(', ');

    var tw = A.normalizeTimeWindows(state.config.timeWindows);
    $('cfg-tod-latenight').innerHTML = buildHourOptionsHtml(tw.lateNightStart);
    $('cfg-tod-morning').innerHTML = buildHourOptionsHtml(tw.morningStart);
    $('cfg-tod-afternoon').innerHTML = buildHourOptionsHtml(tw.afternoonStart);
    $('cfg-tod-evening').innerHTML = buildHourOptionsHtml(tw.eveningStart);
    updateTodPreview();

    var editor = $('lexicon-editor');
    editor.innerHTML = state.config.categories.map(function (cat) {
      var hex = C.CATEGORY_HEX[cat.color] || '#4f46e5';
      return (
        '<div class="lex-card">' +
          '<div class="lex-head"><i class="hbar-dot" style="background:' + hex + '"></i>' + esc(cat.label) + '</div>' +
          '<div class="lex-desc">' + esc(cat.description || '') + '</div>' +
          '<textarea data-cat-edit="' + esc(cat.id) + '">' + esc((cat.keywords || []).join(', ')) + '</textarea>' +
        '</div>'
      );
    }).join('');
    renderDatasetInfo();
  }

  function renderDatasetInfo() {
    if (!state.analysis) return;
    var p = state.preamble || {};
    var rows = [
      ['Source file(s)', state.fileNames.join(', ')],
      ['Total records', state.messages.length + ' (' + state.analysis.summary.textMessages + ' text, ' + state.analysis.summary.alertMessages + ' carrier alerts)'],
      ['Date span', state.analysis.summary.firstDate + ' → ' + state.analysis.summary.lastDate],
      ['Export timestamp', p.exportedAt || 'Not present in file'],
      ['Source app', p.sourceApp || 'Unknown'],
      ['SHA-256 hash', state.sha256 || '—'],
      ['Saved notes count', Object.keys(state.notesMap).length + ' annotated message(s)'],
      ['Stopwords active', state.analysis.stopwordsCount + ' English + Hinglish stopwords']
    ];
    $('dataset-info-panel').innerHTML = rows.map(function (r) {
      return '<div class="info-row"><span>' + esc(r[0]) + '</span><span class="' + (r[0] === 'SHA-256 hash' ? 'mono' : '') + '" style="word-break:break-all">' + esc(r[1]) + '</span></div>';
    }).join('');
  }

  /* Exports */
  function buildExportOptions(filterSummary) {
    var mask = getMaskers();
    var catLookup = {};
    var analysisLookup = {};
    if (state.analysis) {
      Object.keys(state.analysis.messageMeta).forEach(function (id) {
        catLookup[id] = state.analysis.messageMeta[id].categories;
        analysisLookup[id] = state.analysis.messageMeta[id];
      });
    }
    return {
      notesMap: state.notesMap,
      categoryLookup: catLookup,
      analysisLookup: analysisLookup,
      maskFn: mask.maskText,
      maskPhoneFn: mask.maskPhone,
      maskNameFn: mask.maskName,
      filterSummary: filterSummary || describeFilters(),
      title: 'SMS Transcript Report'
    };
  }

  function handleExport(kind) {
    closeAllPopovers();
    if (!state.messages.length) return;
    var stamp = new Date().toISOString().slice(0, 10);
    var meta = {
      fileNames: state.fileNames,
      exportedAt: state.preamble && state.preamble.exportedAt,
      sha256: state.sha256
    };

    if (kind === 'print') {
      updatePrintHeader();
      switchTab('conversation');
      window.print();
      return;
    }

    var targetMsgs = state.lastFiltered;
    var suffix = 'filtered';
    var summary = describeFilters();
    if (kind === 'bookmarked-html' || kind === 'bookmarked-csv') {
      targetMsgs = state.messages.filter(function (m) { return getAnnotation(m).bookmarked; });
      suffix = 'bookmarked';
      summary = 'Bookmarked messages only';
      if (!targetMsgs.length) {
        showToast('No bookmarked messages to export');
        return;
      }
    }

    var opts = buildExportOptions(summary);
    if (kind === 'csv' || kind === 'bookmarked-csv') {
      downloadFile(P.exportToCsv(targetMsgs, opts), 'sms-export-' + suffix + '-' + stamp + '.csv', 'text/csv;charset=utf-8');
      showToast('CSV exported (' + targetMsgs.length + ' records)');
    } else if (kind === 'json') {
      downloadFile(P.exportToJson(targetMsgs, meta, opts), 'sms-export-' + suffix + '-' + stamp + '.json', 'application/json');
      showToast('JSON exported (' + targetMsgs.length + ' records)');
    } else if (kind === 'html' || kind === 'bookmarked-html') {
      downloadFile(P.exportToStandaloneHtml(targetMsgs, meta, opts), 'sms-report-' + suffix + '-' + stamp + '.html', 'text/html;charset=utf-8');
      showToast('HTML report exported (' + targetMsgs.length + ' records)');
    }
  }

  /* Navigation & Popovers */
  function switchTab(tabId) {
    state.activeTab = tabId;
    document.querySelectorAll('.nav-tab').forEach(function (b) {
      var active = b.getAttribute('data-tab') === tabId;
      b.classList.toggle('active', active);
      b.setAttribute('aria-selected', active ? 'true' : 'false');
    });
    document.querySelectorAll('.tab-panel').forEach(function (p) {
      p.classList.toggle('active', p.id === 'tab-' + tabId);
    });
    if (tabId === 'conversation' && state.analysis && state.vList) {
      setFilterBarHidden(false);
      requestAnimationFrame(function () { renderVirtualWindow(false); });
    }
    if (tabId === 'bursts') renderBurstExplorer();
    if (tabId === 'analytics') renderAnalytics();
    if (tabId === 'extractors') renderExtractors();
    if (tabId === 'settings') renderDatasetInfo();
  }

  function closeAllPopovers() {
    ['privacy-menu', 'import-menu', 'export-menu'].forEach(function (id) {
      $(id).classList.add('hidden');
    });
    ['privacy-btn', 'import-menu-btn', 'export-menu-btn'].forEach(function (id) {
      $(id).setAttribute('aria-expanded', 'false');
    });
  }

  function togglePopover(btnId, menuId) {
    var menu = $(menuId);
    var isHidden = menu.classList.contains('hidden');
    closeAllPopovers();
    if (isHidden) {
      menu.classList.remove('hidden');
      $(btnId).setAttribute('aria-expanded', 'true');
    }
  }

  /* Event Wiring */
  function bindEvents() {
    $('theme-btn').addEventListener('click', toggleTheme);
    $('landing-theme-btn').addEventListener('click', toggleTheme);

    $('landing-open-btn').addEventListener('click', function (e) {
      e.stopPropagation();
      state.pendingImportMode = 'replace';
      // Native <label for="file-input"> opens the picker without double-triggering
    });
    $('landing-open-btn').addEventListener('keydown', function (e) {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        e.stopPropagation();
        state.pendingImportMode = 'replace';
        $('file-input').click();
      }
    });
    $('landing-dropzone').addEventListener('click', function (e) {
      if (e.target && e.target.closest && e.target.closest('#landing-open-btn')) return;
      state.pendingImportMode = 'replace';
      $('file-input').click();
    });
    $('landing-dropzone').addEventListener('keydown', function (e) {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        state.pendingImportMode = 'replace';
        $('file-input').click();
      }
    });

    $('file-input').addEventListener('change', function (e) {
      var input = e.target;
      var files = input.files;
      handleFileList(files, state.pendingImportMode);
      setTimeout(function () { input.value = ''; }, 0);
    });

    // Global drag & drop
    var dragDepth = 0;
    function hideDropOverlay() {
      dragDepth = 0;
      $('drop-overlay').classList.add('hidden');
    }
    $('drop-overlay').addEventListener('click', hideDropOverlay);
    window.addEventListener('dragenter', function (e) {
      if (e.dataTransfer && Array.prototype.indexOf.call(e.dataTransfer.types, 'Files') !== -1) {
        dragDepth++;
        $('drop-overlay').classList.remove('hidden');
      }
    });
    window.addEventListener('dragleave', function () {
      dragDepth = Math.max(0, dragDepth - 1);
      if (dragDepth === 0) $('drop-overlay').classList.add('hidden');
    });
    window.addEventListener('dragend', hideDropOverlay);
    window.addEventListener('dragover', function (e) { e.preventDefault(); });
    window.addEventListener('drop', function (e) {
      e.preventDefault();
      hideDropOverlay();
      if (e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files.length) {
        handleFileList(e.dataTransfer.files, 'replace');
      }
    });

    // Main nav tabs
    document.querySelectorAll('.nav-tab').forEach(function (btn) {
      btn.addEventListener('click', function () { switchTab(btn.getAttribute('data-tab')); });
    });

    // Mobile sidebar toggle
    $('mobile-threads-btn').addEventListener('click', function () {
      $('thread-sidebar').classList.toggle('open');
    });

    // Popovers
    $('privacy-btn').addEventListener('click', function (e) { e.stopPropagation(); togglePopover('privacy-btn', 'privacy-menu'); });
    $('import-menu-btn').addEventListener('click', function (e) { e.stopPropagation(); togglePopover('import-menu-btn', 'import-menu'); });
    $('export-menu-btn').addEventListener('click', function (e) { e.stopPropagation(); togglePopover('export-menu-btn', 'export-menu'); });
    document.addEventListener('click', function (e) {
      if (!e.target.closest('.popover-wrap')) closeAllPopovers();
    });

    // Privacy checkboxes
    ['opt-mask-phones', 'opt-mask-names', 'opt-mask-hostile'].forEach(function (id) {
      $(id).addEventListener('change', function () {
        state.privacy.maskPhones = $('opt-mask-phones').checked;
        state.privacy.maskNames = $('opt-mask-names').checked;
        state.privacy.maskHostile = $('opt-mask-hostile').checked;
        renderAll();
      });
    });

    // Import menu actions
    $('import-menu').querySelectorAll('[data-action]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var act = btn.getAttribute('data-action');
        closeAllPopovers();
        if (act === 'open-replace') { state.pendingImportMode = 'replace'; $('file-input').click(); }
        else if (act === 'open-merge') { state.pendingImportMode = 'merge'; $('file-input').click(); }
        else if (act === 'close-dataset') { closeDataset(); }
      });
    });

    // Export menu actions
    $('export-menu').querySelectorAll('[data-export]').forEach(function (btn) {
      btn.addEventListener('click', function () { handleExport(btn.getAttribute('data-export')); });
    });

    // Checksum copy
    $('checksum-box').addEventListener('click', function () {
      if (state.sha256) copyText(state.sha256, 'Full SHA-256 hash copied');
    });

    // Mobile collapsible filter drawer & sync-scroll auto-hide
    $('mobile-filters-toggle').addEventListener('click', function () {
      state.mobileFiltersOpen = !state.mobileFiltersOpen;
      if (state.mobileFiltersOpen && state.filterBarHidden) setFilterBarHidden(false);
      syncFilterBarControls();
      requestAnimationFrame(scheduleVirtualRender);
    });
    $('sync-scroll-toggle').addEventListener('click', function () {
      state.syncScrollFilters = !state.syncScrollFilters;
      try { localStorage.setItem(STORAGE_SYNC_SCROLL, state.syncScrollFilters ? '1' : '0'); } catch (_e) { /* ignore */ }
      if (!state.syncScrollFilters) setFilterBarHidden(false);
      syncFilterBarControls();
      showToast(state.syncScrollFilters ? 'Filters auto-hide on scroll' : 'Filters pinned open');
    });
    $('filter-bar').addEventListener('transitionend', function () {
      scheduleVirtualRender();
    });
    $('search-input').addEventListener('focus', function () {
      if (state.filterBarHidden) setFilterBarHidden(false);
    });

    // Delegated conversation row clicks & virtual scroll listeners (bound once)
    $('message-stream').addEventListener('click', handleStreamDelegatedClick);
    $('table-body').addEventListener('click', handleStreamDelegatedClick);
    $('chat-stream-wrap').addEventListener('scroll', function (e) {
      handleSyncScrollOnStream(e.currentTarget);
      scheduleVirtualRender();
    }, { passive: true });
    $('table-view-wrap').addEventListener('scroll', function (e) {
      handleSyncScrollOnStream(e.currentTarget);
      scheduleVirtualRender();
    }, { passive: true });

    $('scroll-top-btn').addEventListener('click', function () {
      var el = state.viewMode === 'chat' ? $('chat-stream-wrap') : $('table-view-wrap');
      setFilterBarHidden(false);
      state.lastScrollTop = 0;
      el.scrollTop = 0;
      renderVirtualWindow(false);
    });
    $('scroll-bottom-btn').addEventListener('click', function () {
      var el = state.viewMode === 'chat' ? $('chat-stream-wrap') : $('table-view-wrap');
      if (state.vList) {
        el.scrollTop = state.vList.totalHeight;
        renderVirtualWindow(true);
        el.scrollTop = el.scrollHeight;
        renderVirtualWindow(false);
      }
    });

    window.addEventListener('beforeprint', function () {
      if (state.activeTab === 'conversation' && state.vList) {
        if (state.vList.items.length <= PRINT_ALL_LIMIT) {
          state.vList.printing = true;
          renderVirtualWindow(true);
        } else {
          showToast('Large export: printing visible slice (use Export → HTML Report for full print)');
        }
      }
    });
    window.addEventListener('afterprint', function () {
      if (state.vList && state.vList.printing) {
        state.vList.printing = false;
        renderVirtualWindow(true);
      }
    });

    // Filters
    var searchTimer = null;
    $('search-input').addEventListener('input', function (e) {
      state.filters.search = e.target.value;
      clearTimeout(searchTimer);
      searchTimer = setTimeout(function () {
        renderConversationView();
      }, 120);
    });
    $('regex-toggle').addEventListener('click', function () {
      state.filters.useRegex = !state.filters.useRegex;
      renderConversationView();
    });
    $('search-clear').addEventListener('click', function () {
      state.filters.search = '';
      $('search-input').value = '';
      renderConversationView();
    });
    $('filter-direction').addEventListener('change', function (e) {
      state.filters.direction = e.target.value; renderConversationView();
    });
    $('filter-kind').addEventListener('change', function (e) {
      state.filters.kind = e.target.value;
      if (e.target.value !== 'bursts') state.filters.burstsOnly = false;
      state.filters.burstId = null;
      renderConversationView();
    });
    $('filter-burst').addEventListener('click', function () {
      var activeNow = state.filters.burstsOnly || Boolean(state.filters.burstId) || state.filters.kind === 'bursts';
      state.filters.burstId = null;
      state.filters.burstsOnly = !activeNow;
      if (activeNow && state.filters.kind === 'bursts') state.filters.kind = 'all';
      renderConversationView();
    });
    $('filter-time').addEventListener('change', function (e) {
      state.filters.timeOfDay = e.target.value; state.filters.hourExact = null; renderConversationView();
    });
    $('filter-bookmarked').addEventListener('click', function () {
      state.filters.bookmarkedOnly = !state.filters.bookmarkedOnly; renderConversationView();
    });
    $('filter-year').addEventListener('change', function (e) {
      state.filters.year = e.target.value;
      renderYearMonthFilters();
      renderConversationView();
    });
    $('filter-month').addEventListener('change', function (e) {
      state.filters.month = e.target.value;
      renderConversationView();
    });
    $('filter-date-from').addEventListener('change', function (e) {
      state.filters.dateFrom = e.target.value; renderConversationView();
    });
    $('filter-date-to').addEventListener('change', function (e) {
      state.filters.dateTo = e.target.value; renderConversationView();
    });
    $('sort-btn').addEventListener('click', function () {
      state.sortOrder = state.sortOrder === 'asc' ? 'desc' : 'asc';
      renderConversationView();
    });
    document.querySelectorAll('.seg-btn').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var nextMode = btn.getAttribute('data-view');
        if (nextMode === state.viewMode) return;
        var anchor = getTopVisibleMsgId();
        state.viewMode = nextMode;
        renderConversationView({ anchorMsgId: anchor });
      });
    });
    $('reset-filters-btn').addEventListener('click', function () {
      state.filters = defaultFilters();
      $('search-input').value = '';
      renderThreadSidebar();
      renderYearMonthFilters();
      renderCategoryChips();
      renderConversationView({ resetScroll: true });
    });
    $('jump-date-select').addEventListener('change', function (e) {
      var d = e.target.value;
      if (!d) return;
      if (state.vList && state.vList.dateIndexByKey[d] !== undefined) {
        var scrollEl = state.viewMode === 'chat' ? $('chat-stream-wrap') : $('table-view-wrap');
        scrollEl.scrollTop = state.vList.offsets[state.vList.dateIndexByKey[d]];
        renderVirtualWindow(true);
      } else {
        state.filters.dateFrom = d;
        state.filters.dateTo = d;
        renderConversationView({ resetScroll: true });
      }
      e.target.value = '';
    });

    $('inspector-close').addEventListener('click', function () {
      state.selectedMsgId = null;
      renderInspector();
      document.querySelectorAll('.selected').forEach(function (el) { el.classList.remove('selected'); });
    });

    // Burst Explorer controls
    $('bx-filter-thread').addEventListener('change', function (e) {
      state.burstExplorerFilters.threadKey = e.target.value; renderBurstExplorer();
    });
    $('bx-filter-year').addEventListener('change', function (e) {
      state.burstExplorerFilters.year = e.target.value; renderBurstExplorer();
    });
    $('bx-filter-month').addEventListener('change', function (e) {
      state.burstExplorerFilters.month = e.target.value; renderBurstExplorer();
    });
    $('bx-filter-tod').addEventListener('change', function (e) {
      state.burstExplorerFilters.timeOfDay = e.target.value; renderBurstExplorer();
    });
    $('bx-filter-type').addEventListener('change', function (e) {
      state.burstExplorerFilters.pattern = e.target.value; renderBurstExplorer();
    });
    $('bx-filter-cat').addEventListener('change', function (e) {
      state.burstExplorerFilters.category = e.target.value; renderBurstExplorer();
    });
    $('bx-sort').addEventListener('change', function (e) {
      state.burstExplorerFilters.sort = e.target.value; renderBurstExplorer();
    });
    $('bx-reset-filters').addEventListener('click', function () {
      state.burstExplorerFilters = { threadKey: 'all', year: 'all', month: 'all', timeOfDay: 'all', pattern: 'all', category: 'all', sort: 'oldest' };
      renderBurstExplorer();
    });
    $('bx-timeline-toggle').addEventListener('click', function () {
      state.burstExplorerShowTimeline = !state.burstExplorerShowTimeline;
      renderBurstExplorer();
    });
    $('bx-apply-threshold').addEventListener('click', function () {
      state.config.burstMinCount = Math.max(3, Math.min(50, Number($('bx-min-count').value) || 5));
      state.config.burstWindowSeconds = Math.max(15, Math.min(1800, Number($('bx-window-sec').value) || 120));
      persistConfig();
      runAnalysis();
      syncSettingsUI();
      renderAll();
      showToast('Updated burst sensitivity: ≥' + state.config.burstMinCount + ' msgs within ' + state.config.burstWindowSeconds + 's');
    });

    // Analytics controls
    $('analytics-thread-filter').addEventListener('change', function (e) {
      state.analyticsScopeThread = e.target.value;
      state.analyticsCache = null;
      renderAnalytics();
    });
    $('analytics-year-filter').addEventListener('change', function (e) {
      state.analyticsScopeYear = e.target.value;
      state.analyticsCache = null;
      renderAnalytics();
    });
    $('analytics-month-filter').addEventListener('change', function (e) {
      state.analyticsScopeMonth = e.target.value;
      state.analyticsCache = null;
      renderAnalytics();
    });
    $('opt-stopwords').addEventListener('change', function (e) {
      state.config.excludeStopwords = e.target.checked;
      persistConfig();
      runAnalysis();
      renderAnalytics();
    });
    $('opt-min-word-len').addEventListener('change', function (e) {
      state.config.minWordLength = Number(e.target.value) || 3;
      persistConfig();
      runAnalysis();
      renderAnalytics();
    });

    $('goto-tod-settings-btn').addEventListener('click', function () {
      switchTab('settings');
      $('cfg-tod-latenight').focus();
    });
    $('view-all-bursts-btn').addEventListener('click', function () {
      state.filters = defaultFilters();
      if (state.analyticsScopeThread !== 'all') state.filters.threadKey = state.analyticsScopeThread;
      if (state.analyticsScopeYear !== 'all') state.filters.year = state.analyticsScopeYear;
      if (state.analyticsScopeMonth !== 'all') state.filters.month = state.analyticsScopeMonth;
      state.filters.burstsOnly = true;
      switchTab('conversation');
      renderThreadSidebar();
      renderTimeFilterOptions();
      renderYearMonthFilters();
      renderCategoryChips();
      renderConversationView();
    });

    // Settings controls
    ['cfg-tod-latenight', 'cfg-tod-morning', 'cfg-tod-afternoon', 'cfg-tod-evening'].forEach(function (id) {
      $(id).addEventListener('change', updateTodPreview);
    });
    $('save-tod-btn').addEventListener('click', function () {
      if (!updateTodPreview()) {
        showToast('Fix time-of-day hour order before saving');
        return;
      }
      state.config.timeWindows = A.normalizeTimeWindows(readTodInputs());
      persistConfig();
      runAnalysis();
      renderAll();
      showToast('Time-of-day windows saved & re-analyzed');
    });
    $('reset-tod-btn').addEventListener('click', function () {
      state.config.timeWindows = A.normalizeTimeWindows(A.DEFAULT_TIME_WINDOWS);
      persistConfig();
      runAnalysis();
      syncSettingsUI();
      renderAll();
      showToast('Time-of-day windows reset to defaults');
    });

    $('apply-settings-btn').addEventListener('click', function () {
      var normChanged = state.config.normalizePhones !== $('cfg-normalize-phones').checked;
      state.config.sessionGapMinutes = Number($('cfg-session-gap').value) || 60;
      state.config.burstMinCount = Math.max(3, Number($('cfg-burst-count').value) || 5);
      state.config.burstWindowSeconds = Math.max(15, Number($('cfg-burst-window').value) || 120);
      state.config.normalizePhones = $('cfg-normalize-phones').checked;
      persistConfig();
      if (normChanged) reparseFromRaw();
      else { runAnalysis(); renderAll(); }
      showToast('Settings applied and re-analyzed');
    });

    $('save-lexicon-btn').addEventListener('click', function () {
      document.querySelectorAll('[data-cat-edit]').forEach(function (ta) {
        var id = ta.getAttribute('data-cat-edit');
        var cat = state.config.categories.find(function (c) { return c.id === id; });
        if (cat) {
          cat.keywords = ta.value.split(',').map(function (s) { return s.trim(); }).filter(Boolean);
        }
      });
      state.config.customStopwords = $('cfg-custom-stopwords').value
        .split(',').map(function (s) { return s.trim().toLowerCase(); }).filter(Boolean);
      persistConfig();
      runAnalysis();
      renderAll();
      showToast('Keyword rules saved & re-analyzed');
    });

    $('reset-lexicon-btn').addEventListener('click', function () {
      state.config.categories = A.cloneCategories(A.DEFAULT_CATEGORIES);
      state.config.customStopwords = [];
      persistConfig();
      runAnalysis();
      syncSettingsUI();
      renderAll();
      showToast('Keyword lexicon reset to defaults');
    });

    $('export-notes-btn').addEventListener('click', function () {
      var payload = { sha256: state.sha256, notes: state.notesMap, exportedAt: new Date().toISOString() };
      downloadFile(JSON.stringify(payload, null, 2), 'sms-notes-backup.json', 'application/json');
      showToast('Notes backup downloaded');
    });
    $('import-notes-btn').addEventListener('click', function () { $('notes-import-input').click(); });
    $('notes-import-input').addEventListener('change', function (e) {
      var f = e.target.files && e.target.files[0];
      if (!f) return;
      readFileAsText(f).then(function (res) {
        var data = JSON.parse(res.text);
        var incoming = data.notes || data;
        if (typeof incoming === 'object' && incoming !== null) {
          state.notesMap = Object.assign({}, state.notesMap, incoming);
          persistNotes();
          renderAll();
          showToast('Notes restored');
        }
      }).catch(function () { showToast('Invalid notes JSON file'); });
      e.target.value = '';
    });
    $('clear-notes-btn').addEventListener('click', function () {
      if (!window.confirm('Clear all saved bookmarks, tags, and notes for this dataset?')) return;
      state.notesMap = {};
      persistNotes();
      renderAll();
      showToast('Saved notes cleared');
    });

    // Keyboard shortcuts
    document.addEventListener('keydown', function (e) {
      var tag = (e.target && e.target.tagName) ? e.target.tagName.toLowerCase() : '';
      var typing = tag === 'input' || tag === 'textarea' || tag === 'select';
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        if (state.analysis) { switchTab('conversation'); $('search-input').focus(); }
        return;
      }
      if (e.key === 'Escape') {
        closeAllPopovers();
        if (state.selectedMsgId && !typing) {
          state.selectedMsgId = null;
          renderInspector();
          document.querySelectorAll('.selected').forEach(function (el) { el.classList.remove('selected'); });
        }
        return;
      }
      if (typing || !state.analysis) return;

      if (e.key === '/') {
        e.preventDefault();
        switchTab('conversation');
        $('search-input').focus();
      } else if (e.key === '1') switchTab('conversation');
      else if (e.key === '2') switchTab('bursts');
      else if (e.key === '3') switchTab('analytics');
      else if (e.key === '4') switchTab('extractors');
      else if (e.key === '5') switchTab('settings');
      else if ((e.key === '[' || e.key === ']') && state.activeTab === 'bursts') {
        var bxList = getFilteredBursts();
        if (bxList.length) {
          var bIdx = bxList.findIndex(function (b) { return b.id === state.selectedBurstId; });
          var step = e.key === ']' ? 1 : -1;
          var nIdx = bIdx === -1 ? 0 : Math.max(0, Math.min(bxList.length - 1, bIdx + step));
          state.selectedBurstId = bxList[nIdx].id;
          renderBurstExplorer();
        }
      }
      else if (e.key.toLowerCase() === 'b' && state.selectedMsgId) {
        var msg = state.msgById[state.selectedMsgId];
        if (msg) {
          var next = !getAnnotation(msg).bookmarked;
          updateAnnotation(msg, { bookmarked: next });
          if (state.filters.bookmarkedOnly) renderConversationView({ skipScrollReset: true });
          else updateRowBookmarkInPlace(msg.id, next);
          renderInspector();
          showToast(next ? 'Bookmarked' : 'Bookmark removed');
        }
      } else if ((e.key.toLowerCase() === 'j' || e.key.toLowerCase() === 'k') && state.activeTab === 'conversation' && state.lastFiltered.length) {
        var curIdx = state.lastFiltered.findIndex(function (m) { return m.id === state.selectedMsgId; });
        var delta = e.key.toLowerCase() === 'j' ? 1 : -1;
        var nextIdx = curIdx === -1 ? 0 : Math.max(0, Math.min(state.lastFiltered.length - 1, curIdx + delta));
        jumpToMessage(state.lastFiltered[nextIdx].id);
      }
    });

    // Responsive chart redraw
    window.addEventListener('resize', function () {
      clearTimeout(state.resizeTimer);
      state.resizeTimer = setTimeout(function () {
        if (state.analysis && state.activeTab === 'conversation' && state.vList) {
          state.vList.measured.fill(0);
          renderVirtualWindow(true);
        }
        if (state.analysis && state.activeTab === 'analytics') renderAnalytics();
        if (state.analysis && state.activeTab === 'bursts' && state.burstExplorerShowTimeline) renderBurstExplorer();
      }, 180);
    });
  }

  initTheme();
  bindEvents();
})();
