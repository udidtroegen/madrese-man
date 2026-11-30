/* ============================================================
   app.js — منطق اپ دانش‌آموز
   PWA استاتیک، بدون فریم‌ورک، ES2017
   ============================================================ */
(function () {
  'use strict';

  var D = window.SADates;
  var V = window.SAValidate;
  var B = window.SABlocks;

  var APP_VERSION = '1.0.0';
  var SHELL_VERSION = 2; // باید با sw.js یکی باشد
  var SCHEMA_VERSION = 1;
  var DATA_TIMEOUT = 8000;
  var STALE_MS = 7 * 24 * 3600 * 1000;
  var FILES_CACHE = 'files-v1';
  var MAX_SAVE_MB = 25;

  var LS = {
    profile: 'sa.profile',
    settings: 'sa.settings',
    cfg: 'sa.cfg',
    cls: 'sa.cls.',
    meta: 'sa.meta'
  };

  var state = {
    config: null,
    cls: null,
    profile: null,
    settings: { theme: 'auto' },
    meta: {},
    today: '',
    classMissing: false,
    lastSyncFailed: false,
    schemaTooNew: false,
    syncing: false,
    group: null,
    groupOpen: false,
    groupHistoryPushed: false,
    viewerOpen: false,
    pdfOpen: false,
    sheetOpen: false,
    onboardingShown: false,
    imgList: [],
    imgIndex: 0,
    imgScale: 1,
    imgTx: 0,
    imgTy: 0,
    pdfDoc: null,
    pdfTask: null,
    pdfScale: 1,
    pdfFile: null,
    currentPdfPage: 1
  };

  var els = {};
  var syncPromise = null;
  var toastTimer = null;
  var pdfJsPromise = null;
  var imgObjectUrl = null;
  var pdfIO = null;

  /* ---------- ابزار ---------- */
  function $(id) { return document.getElementById(id); }

  function h(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  }

  function makeBtn(label, cls, iconName) {
    var b = h('button', 'btn' + (cls ? ' ' + cls : ''));
    b.type = 'button';
    if (iconName) b.appendChild(B.icon(iconName));
    b.appendChild(h('span', 'btn-label', label));
    return b;
  }

  function setBtnLabel(btn, text) {
    var span = btn.querySelector('.btn-label');
    if (!span) { span = h('span', 'btn-label'); btn.appendChild(span); }
    span.textContent = text;
  }

  function setBtnBusy(btn, busy, label) {
    if (busy) {
      if (!btn.dataset.idleLabel) btn.dataset.idleLabel = btn.querySelector('.btn-label') ? btn.querySelector('.btn-label').textContent : btn.textContent;
      btn.disabled = true;
      setBtnLabel(btn, label || 'لطفاً صبر کنید…');
    } else {
      btn.disabled = false;
      if (btn.dataset.idleLabel) setBtnLabel(btn, btn.dataset.idleLabel);
      delete btn.dataset.idleLabel;
    }
  }

  function readJSON(key) {
    try {
      var raw = localStorage.getItem(key);
      return raw ? JSON.parse(raw) : null;
    } catch (e) { return null; }
  }

  function writeJSON(key, value) {
    try {
      localStorage.setItem(key, JSON.stringify(value));
      return true;
    } catch (e) {
      if (window.console) console.warn('storage failed', key, e);
      return false;
    }
  }

  function removeKeys(prefix) {
    try {
      Object.keys(localStorage).forEach(function (k) {
        if (k.indexOf(prefix) === 0) localStorage.removeItem(k);
      });
    } catch (e) { /* ignore */ }
  }

  function toast(message, ms) {
    var el = $('saToast');
    if (!el) {
      el = h('div', 'toast');
      el.id = 'saToast';
      el.setAttribute('role', 'status');
      el.setAttribute('aria-live', 'polite');
      document.body.appendChild(el);
    }
    el.textContent = message;
    el.classList.add('is-open');
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(function () {
      el.classList.remove('is-open');
    }, ms || 3400);
  }

  function formatKB(kb) {
    if (!isFinite(kb) || kb <= 0) return '';
    if (kb >= 1024) {
      var mb = kb / 1024;
      return D.faDigits(mb >= 10 ? Math.round(mb) : mb.toFixed(1)) + ' مگابایت';
    }
    return D.faDigits(Math.round(kb)) + ' کیلوبایت';
  }

  function formatBytes(bytes) {
    if (!bytes) return '۰';
    if (bytes >= 1024 * 1024) return D.faDigits((bytes / (1024 * 1024)).toFixed(1)) + ' مگابایت';
    if (bytes >= 1024) return D.faDigits(Math.round(bytes / 1024)) + ' کیلوبایت';
    return D.faDigits(bytes) + ' بایت';
  }

  function isNative() {
    return !!(window.Capacitor && typeof window.Capacitor.isNativePlatform === 'function' && window.Capacitor.isNativePlatform());
  }

  function syncBodyLock() {
    var lock = state.groupOpen || state.viewerOpen || state.pdfOpen || state.sheetOpen;
    document.body.style.overflow = lock ? 'hidden' : '';
  }

  /* ---------- تم ---------- */
  function resolveTheme() {
    var t = state.settings.theme;
    if (t === 'light' || t === 'dark') return t;
    try {
      return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
    } catch (e) { return 'light'; }
  }

  function applyTheme() {
    var t = resolveTheme();
    document.documentElement.setAttribute('data-theme', t);
    var meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', t === 'dark' ? '#0a101a' : '#0f766e');
  }

  /* ---------- دادهٔ محلی ---------- */
  function findClassEntry(cfg, id) {
    if (!cfg || !Array.isArray(cfg.grades)) return null;
    for (var i = 0; i < cfg.grades.length; i++) {
      var g = cfg.grades[i];
      var cs = g.classes || [];
      for (var j = 0; j < cs.length; j++) {
        if (cs[j].id === id) {
          var entry = { grade: g, cls: cs[j] };
          entry.id = cs[j].id;
          entry.title = cs[j].title;
          entry.file = cs[j].file;
          entry.version = cs[j].version;
          return entry;
        }
      }
    }
    return null;
  }

  function readClass(id) {
    var cls = readJSON(LS.cls + id);
    if (!cls || typeof cls !== 'object') return null;
    if (cls.classId !== id) return null;
    if (typeof cls.schemaVersion !== 'number' || cls.schemaVersion > SCHEMA_VERSION) return null;
    return cls;
  }

  function emptyClass(id) {
    return {
      classId: id || '',
      weekly: {},
      homework: [],
      exams: [],
      announcements: [],
      resources: [],
      statusOverrides: []
    };
  }

  function loadLocal() {
    var st = readJSON(LS.settings);
    if (st && typeof st === 'object' && ['light', 'dark', 'auto'].indexOf(st.theme) >= 0) {
      state.settings.theme = st.theme;
    }
    var p = readJSON(LS.profile);
    if (p && typeof p === 'object' && typeof p.classId === 'string' && p.classId) {
      state.profile = {
        firstName: typeof p.firstName === 'string' ? p.firstName : '',
        lastName: typeof p.lastName === 'string' ? p.lastName : '',
        gradeId: typeof p.gradeId === 'string' ? p.gradeId : '',
        classId: p.classId
      };
    }
    var meta = readJSON(LS.meta);
    if (meta && typeof meta === 'object') state.meta = meta;

    var cfg = readJSON(LS.cfg);
    if (cfg) {
      var vr = V.validateConfig(cfg);
      if (vr.ok) state.config = cfg;
    }
    if (state.config && state.profile) {
      state.cls = readClass(state.profile.classId);
    }
  }

  /* ---------- شبکه ---------- */
  function fetchJSON(path) {
    var controller = null;
    var timer = null;
    var opts = { cache: 'no-cache', credentials: 'same-origin' };
    if (typeof AbortController !== 'undefined') {
      controller = new AbortController();
      opts.signal = controller.signal;
      timer = setTimeout(function () { controller.abort(); }, DATA_TIMEOUT);
    }
    return fetch(path, opts).then(function (res) {
      if (timer) clearTimeout(timer);
      if (!res.ok) throw new Error('HTTP ' + res.status);
      return res.json();
    }, function (err) {
      if (timer) clearTimeout(timer);
      throw err;
    });
  }

  function loadClassFor(entry) {
    var cached = readClass(entry.id);
    if (cached && cached.dataVersion === entry.version) return Promise.resolve(cached);
    if (!navigator.onLine) {
      if (cached) return Promise.resolve(cached);
      return Promise.reject(new Error('offline'));
    }
    return fetchJSON('data/' + entry.file).then(function (cls) {
      var vr = V.validateClass(cls, state.config, entry.id);
      if (!vr.ok) {
        var err = new Error('invalid-class');
        err.details = vr.errors;
        throw err;
      }
      writeJSON(LS.cls + entry.id, cls);
      return cls;
    }).catch(function (err) {
      if (cached) return cached;
      throw err;
    });
  }

  /* ---------- همگام‌سازی ---------- */
  function sync(opts) {
    opts = opts || {};
    if (syncPromise) return syncPromise;

    if (!navigator.onLine) {
      updateBanner();
      if (opts.initial && !state.config) {
        showFatal('برای اولین بار باید به اینترنت وصل باشید تا اطلاعات مدرسه دریافت شود.');
      }
      if (opts.manual) toast('اتصال اینترنت برقرار نیست.');
      return Promise.resolve();
    }

    state.syncing = true;
    if (opts.manual) toast('در حال بررسی به‌روزرسانی…');

    syncPromise = fetchJSON('data/config.json').then(function (cfg) {
      var vr = V.validateConfig(cfg);
      if (!vr.ok) {
        var err = new Error('invalid-config');
        err.details = vr.errors;
        throw err;
      }
      if (cfg.schemaVersion > SCHEMA_VERSION) {
        state.schemaTooNew = true;
        state.lastSyncFailed = false;
        updateBanner();
        return;
      }
      state.schemaTooNew = false;

      var changed = !state.config ||
        cfg.dataVersion !== state.config.dataVersion ||
        JSON.stringify(cfg) !== JSON.stringify(state.config);
      if (changed) {
        if (!writeJSON(LS.cfg, cfg)) throw new Error('storage-full');
        state.config = cfg;
      }

      state.meta.lastCheckAt = Date.now();
      state.meta.lastOkAt = Date.now();
      writeJSON(LS.meta, state.meta);

      var p = state.profile;
      if (!p) return;

      var entry = findClassEntry(cfg, p.classId);
      if (!entry) {
        state.classMissing = true;
        return;
      }
      state.classMissing = false;

      var cached = readClass(p.classId);
      if (cached && cached.dataVersion === entry.version) {
        state.cls = cached;
        return;
      }

      return fetchJSON('data/' + entry.file).then(function (cls) {
        var cv = V.validateClass(cls, cfg, entry.id);
        if (!cv.ok) {
          var cerr = new Error('invalid-class');
          cerr.details = cv.errors;
          throw cerr;
        }
        writeJSON(LS.cls + entry.id, cls);
        state.cls = cls;
      });
    }).then(function () {
      state.lastSyncFailed = false;
    }).catch(function (err) {
      state.lastSyncFailed = true;
      if (window.console) console.warn('sync failed:', err, err && err.details);
    }).then(function () {
      state.syncing = false;
      syncPromise = null;
      if (state.config) {
        if (state.profile) renderHome();
        else showOnboarding();
      } else {
        showFatal('دریافت اطلاعات ناموفق بود. اتصال اینترنت را بررسی کنید.');
      }
      updateBanner();
      if (opts.manual) {
        if (!state.lastSyncFailed) toast('اطلاعات به‌روز است.');
        else toast('به‌روزرسانی انجام نشد؛ اطلاعات ذخیره‌شده نمایش داده می‌شود.');
      }
    });

    return syncPromise;
  }

  /* ---------- نمایش ---------- */
  function showLoading(text) {
    els.appShell.hidden = false;
    els.topbar.hidden = true;
    els.homeHead.hidden = true;
    els.blocks.hidden = true;
    els.appFooter.hidden = true;
    els.loadingScreen.hidden = false;
    els.loadingText.textContent = text || 'در حال دریافت اطلاعات…';
    els.fatalArea.innerHTML = '';
    els.bannerArea.innerHTML = '';
  }

  function showFatal(message) {
    els.loadingScreen.hidden = true;
    els.fatalArea.innerHTML = '';
    var card = h('div', 'fatal-card');
    card.appendChild(B.icon('alert'));
    card.appendChild(h('h2', null, 'اتصال برقرار نشد'));
    card.appendChild(h('p', null, message || 'برای اولین بار باید به اینترنت وصل باشید تا اطلاعات دریافت شود.'));
    var retry = makeBtn('تلاش مجدد', 'btn-primary btn-block', 'refresh');
    retry.addEventListener('click', function () {
      showLoading('در حال دریافت اطلاعات…');
      sync({ initial: true, manual: true });
    });
    card.appendChild(retry);
    els.fatalArea.appendChild(card);
    els.topbar.hidden = true;
    els.homeHead.hidden = true;
    els.blocks.hidden = true;
    els.appFooter.hidden = true;
  }

  function populateClassSelect(gradeSel, classSel, selectedClassId) {
    var cfg = state.config;
    if (!cfg || !Array.isArray(cfg.grades)) return;
    var grade = null;
    for (var i = 0; i < cfg.grades.length; i++) {
      if (cfg.grades[i].id === gradeSel.value) { grade = cfg.grades[i]; break; }
    }
    if (!grade) grade = cfg.grades[0];
    classSel.innerHTML = '';
    if (!grade) return;
    (grade.classes || []).forEach(function (c) {
      var o = h('option', null, c.title);
      o.value = c.id;
      classSel.appendChild(o);
    });
    if (selectedClassId) {
      for (var j = 0; j < classSel.options.length; j++) {
        if (classSel.options[j].value === selectedClassId) { classSel.value = selectedClassId; break; }
      }
    }
  }

  function populateOnboarding() {
    var cfg = state.config;
    if (!cfg) return;
    var gradeSel = els.obGrade;
    var classSel = els.obClass;
    var keepGrade = gradeSel.value || (state.profile && state.profile.gradeId);
    gradeSel.innerHTML = '';
    (cfg.grades || []).forEach(function (g) {
      var o = h('option', null, g.title);
      o.value = g.id;
      gradeSel.appendChild(o);
    });
    if (keepGrade) {
      for (var i = 0; i < gradeSel.options.length; i++) {
        if (gradeSel.options[i].value === keepGrade) { gradeSel.value = keepGrade; break; }
      }
    }
    populateClassSelect(gradeSel, classSel, state.profile && state.profile.classId);
  }

  function showOnboarding() {
    if (!state.config) return;
    els.appShell.hidden = true;
    els.onboardScreen.hidden = false;
    populateOnboarding();
    if (state.profile) {
      els.obFirst.value = state.profile.firstName || '';
      els.obLast.value = state.profile.lastName || '';
    }
    state.onboardingShown = true;
  }

  function renderHome() {
    if (!state.config || !state.profile) {
      if (state.config) showOnboarding();
      return;
    }

    var cfg = state.config;
    var p = state.profile;
    var entry = findClassEntry(cfg, p.classId);
    state.classMissing = !entry;
    var cls = state.cls || emptyClass(p.classId);

    els.onboardScreen.hidden = true;
    els.appShell.hidden = false;
    els.topbar.hidden = false;
    els.loadingScreen.hidden = true;
    els.fatalArea.innerHTML = '';
    els.homeHead.hidden = false;
    els.blocks.hidden = false;
    els.appFooter.hidden = false;

    var schoolName = (cfg.school && cfg.school.name) || 'مدرسه من';
    els.brandName.textContent = schoolName;
    els.brandSub.textContent = [
      entry && entry.grade ? entry.grade.title : '',
      entry ? entry.cls.title : ''
    ].filter(Boolean).join(' · ');

    els.greeting.textContent = 'سلام' + (p.firstName ? '، ' + p.firstName : '') + '!';

    state.today = D.tehranDate();
    els.todayLine.textContent = D.formatJalali(state.today, { weekday: true });

    if (!els.todayIcon.firstChild) els.todayIcon.appendChild(B.icon('clock'));
    if (!els.staleIcon.firstChild) els.staleIcon.appendChild(B.icon('alert'));

    var updatedTs = new Date(cfg.updatedAt).getTime();
    var stale = isFinite(updatedTs) && (Date.now() - updatedTs > STALE_MS);
    els.staleChip.hidden = !stale;

    var ctx = {
      config: cfg,
      cls: cls,
      today: state.today,
      profile: p,
      actions: { openGroup: openGroup },
      services: { resourceSavedState: resourceSavedState }
    };
    try {
      B.renderAll(ctx, els.blocks);
    } catch (e) {
      if (window.console) console.warn(e);
      els.blocks.innerHTML = '';
      var errCard = h('div', 'card block-error');
      errCard.appendChild(B.icon('alert'));
      errCard.appendChild(h('span', null, 'نمایش صفحه ممکن نشد.'));
      els.blocks.appendChild(errCard);
    }

    els.footerUpdated.textContent = 'آخرین به‌روزرسانی: ' + D.formatJalaliDateTime(cfg.updatedAt);
    var versionText = 'نسخهٔ اپ ' + D.faDigits(APP_VERSION) + ' · نسخهٔ داده ' + D.faDigits(cfg.dataVersion);
    if (cls && cls.dataVersion != null) versionText += ' · کلاس ' + D.faDigits(cls.dataVersion);
    els.footerVersion.textContent = versionText;

    document.title = schoolName + (entry ? ' · ' + entry.cls.title : '');
    updateBanner();
  }

  function lastOkText() {
    if (!state.meta.lastOkAt) return 'اطلاعات ذخیره‌شده‌ای در دسترس نیست.';
    return 'اطلاعات مربوط به ' + D.formatJalaliFromTimestamp(state.meta.lastOkAt);
  }

  function updateBanner() {
    if (!els.bannerArea) return;
    els.bannerArea.innerHTML = '';
    var items = [];

    if (!navigator.onLine) {
      items.push({ type: 'offline', icon: 'alert', text: 'آفلاین هستید؛ ' + lastOkText() });
    } else if (state.lastSyncFailed) {
      items.push({ type: 'error', icon: 'alert', text: 'به‌روزرسانی انجام نشد؛ ' + lastOkText() });
    }

    if (state.schemaTooNew) {
      items.push({ type: 'error', icon: 'alert', text: 'نسخهٔ اطلاعات از این نسخهٔ اپ جدیدتر است. لطفاً اپ را به‌روز کنید.' });
    }

    if (state.profile && !state.cls) {
      if (state.classMissing) {
        items.push({ type: 'info', icon: 'alert', text: 'کلاس شما در اطلاعات مدرسه پیدا نشد؛ از تنظیمات کلاس را دوباره انتخاب کنید.' });
      } else {
        items.push({ type: 'info', icon: 'alert', text: 'برای دیدن این کلاس یک بار باید آنلاین شوید.' });
      }
    }

    items.forEach(function (it) {
      var b = h('div', 'banner banner-' + it.type);
      b.appendChild(B.icon(it.icon));
      b.appendChild(h('div', 'banner-text', it.text));
      els.bannerArea.appendChild(b);
    });
  }

  /* ---------- آنبوردینگ ---------- */
  function obError(msg) {
    els.obError.hidden = !msg;
    els.obErrorText.textContent = msg || '';
  }

  function onOnboardSubmit(e) {
    if (e) e.preventDefault();
    if (!state.config) return;
    var first = els.obFirst.value.trim();
    var last = els.obLast.value.trim();
    var gradeId = els.obGrade.value;
    var classId = els.obClass.value;

    obError('');
    if (!first) { obError('نام را وارد کنید.'); els.obFirst.focus(); return; }
    if (!last) { obError('نام خانوادگی را وارد کنید.'); els.obLast.focus(); return; }
    if (!classId) { obError('کلاس را انتخاب کنید.'); return; }

    var entry = findClassEntry(state.config, classId);
    if (!entry) { obError('این کلاس در اطلاعات مدرسه پیدا نشد.'); return; }

    setBtnBusy(els.obSubmit, true, 'در حال آماده‌سازی…');
    loadClassFor(entry).then(function (cls) {
      state.cls = cls;
      state.classMissing = false;
      state.profile = {
        firstName: first,
        lastName: last,
        gradeId: gradeId,
        classId: classId
      };
      writeJSON(LS.profile, state.profile);
      writeJSON(LS.settings, state.settings);
      els.onboardScreen.hidden = true;
      els.appShell.hidden = false;
      renderHome();
      sync({ silent: true });
    }).catch(function (err) {
      if (err && err.message === 'offline') {
        obError('برای شروع، یک بار باید به اینترنت وصل شوید.');
      } else {
        obError('دریافت اطلاعات کلاس ناموفق بود. دوباره تلاش کنید.');
      }
    }).then(function () {
      setBtnBusy(els.obSubmit, false);
    });
  }

  /* ---------- تنظیمات ---------- */
  function ensureSheet() {
    if (els.sheet) return;
    var backdrop = h('div', 'sheet-backdrop');
    backdrop.hidden = true;
    var sheet = h('div', 'sheet');
    sheet.hidden = true;
    sheet.setAttribute('role', 'dialog');
    sheet.setAttribute('aria-modal', 'true');
    sheet.setAttribute('aria-labelledby', 'sheetTitle');

    var handle = h('div', 'sheet-handle');
    var head = h('div', 'sheet-head');
    var title = h('h2', 'sheet-title', 'تنظیمات');
    title.id = 'sheetTitle';
    var close = h('button', 'icon-btn');
    close.type = 'button';
    close.setAttribute('aria-label', 'بستن تنظیمات');
    close.appendChild(B.icon('close'));
    head.appendChild(title);
    head.appendChild(close);

    var body = h('div', 'sheet-body');
    sheet.appendChild(handle);
    sheet.appendChild(head);
    sheet.appendChild(body);
    document.body.appendChild(backdrop);
    document.body.appendChild(sheet);

    els.sheetBackdrop = backdrop;
    els.sheet = sheet;
    els.sheetBody = body;
    els.sheetClose = close;

    backdrop.addEventListener('click', closeSettings);
    close.addEventListener('click', closeSettings);
  }

  function openSettings() {
    if (!state.config || !state.profile) return;
    ensureSheet();
    buildSettings();
    els.sheetBackdrop.hidden = false;
    els.sheet.hidden = false;
    state.sheetOpen = true;
    syncBodyLock();
    requestAnimationFrame(function () {
      els.sheetBackdrop.classList.add('is-open');
      els.sheet.classList.add('is-open');
    });
  }

  function closeSettings() {
    if (!els.sheet || !state.sheetOpen) return;
    state.sheetOpen = false;
    els.sheet.classList.remove('is-open');
    els.sheetBackdrop.classList.remove('is-open');
    setTimeout(function () {
      if (!state.sheetOpen) {
        els.sheet.hidden = true;
        els.sheetBackdrop.hidden = true;
      }
    }, 260);
    syncBodyLock();
  }

  function sectionTitle(text) {
    var s = h('div', 'sheet-section');
    s.appendChild(h('h3', null, text));
    return s;
  }

  function fieldWrap(labelText, control, hint) {
    var f = h('div', 'field');
    var l = h('label', null, labelText);
    if (control.id) l.htmlFor = control.id;
    f.appendChild(l);
    f.appendChild(control);
    if (hint) f.appendChild(h('div', 'form-hint', hint));
    return f;
  }

  function makeInput(id, value, maxLength) {
    var i = h('input', 'input');
    i.id = id;
    i.type = 'text';
    i.value = value || '';
    if (maxLength) i.maxLength = maxLength;
    return i;
  }

  function buildSettings() {
    var body = els.sheetBody;
    body.innerHTML = '';
    var p = state.profile;
    var cfg = state.config;

    var secProfile = sectionTitle('پروفایل');
    var grid = h('div', 'form-grid');
    var firstInput = makeInput('stFirst', p.firstName, 30);
    firstInput.autocomplete = 'given-name';
    var lastInput = makeInput('stLast', p.lastName, 40);
    lastInput.autocomplete = 'family-name';
    grid.appendChild(fieldWrap('نام', firstInput));
    grid.appendChild(fieldWrap('نام خانوادگی', lastInput));
    secProfile.appendChild(grid);

    var gradeSel = h('select', 'select');
    gradeSel.id = 'stGrade';
    (cfg.grades || []).forEach(function (g) {
      var o = h('option', null, g.title);
      o.value = g.id;
      gradeSel.appendChild(o);
    });
    var currentGrade = p.gradeId;
    var gradeExists = (cfg.grades || []).some(function (g) { return g.id === currentGrade; });
    if (!gradeExists) currentGrade = cfg.grades && cfg.grades[0] ? cfg.grades[0].id : '';
    gradeSel.value = currentGrade;

    var classSel = h('select', 'select');
    classSel.id = 'stClass';
    populateClassSelect(gradeSel, classSel, p.classId);
    gradeSel.addEventListener('change', function () {
      populateClassSelect(gradeSel, classSel, null);
    });

    secProfile.appendChild(fieldWrap('پایه', gradeSel));
    secProfile.appendChild(fieldWrap('کلاس', classSel));

    var saveBtn = makeBtn('ذخیرهٔ تغییرات', 'btn-primary btn-block', 'check');
    saveBtn.addEventListener('click', function () {
      var first = firstInput.value.trim();
      var last = lastInput.value.trim();
      var gradeId = gradeSel.value;
      var classId = classSel.value;
      if (!first || !last) { toast('نام و نام خانوادگی را کامل کنید.'); return; }
      if (!classId) { toast('کلاس را انتخاب کنید.'); return; }
      var entry = findClassEntry(state.config, classId);
      if (!entry) { toast('این کلاس پیدا نشد.'); return; }

      var changing = classId !== state.profile.classId;
      var run = changing ? loadClassFor(entry) : Promise.resolve(state.cls);
      setBtnBusy(saveBtn, true, 'در حال ذخیره…');
      run.then(function (cls) {
        state.cls = cls;
        state.classMissing = false;
        state.profile = {
          firstName: first,
          lastName: last,
          gradeId: gradeId,
          classId: classId
        };
        writeJSON(LS.profile, state.profile);
        renderHome();
        closeSettings();
        toast('ذخیره شد.');
        if (changing) sync({ silent: true });
      }).catch(function (err) {
        if (err && err.message === 'offline') toast('برای دیدن این کلاس یک بار باید آنلاین شوید.');
        else toast('دریافت اطلاعات کلاس ناموفق بود.');
      }).then(function () {
        setBtnBusy(saveBtn, false);
      });
    });
    secProfile.appendChild(saveBtn);
    body.appendChild(secProfile);

    /* نمایش */
    var secTheme = sectionTitle('نمایش');
    var seg = h('div', 'segmented');
    [['light', 'روشن'], ['dark', 'تاریک'], ['auto', 'خودکار']].forEach(function (item) {
      var b = h('button', null, item[1]);
      b.type = 'button';
      if (state.settings.theme === item[0]) b.classList.add('is-active');
      b.addEventListener('click', function () {
        state.settings.theme = item[0];
        writeJSON(LS.settings, state.settings);
        applyTheme();
        var btns = seg.querySelectorAll('button');
        for (var i = 0; i < btns.length; i++) btns[i].classList.remove('is-active');
        b.classList.add('is-active');
      });
      seg.appendChild(b);
    });
    secTheme.appendChild(seg);
    body.appendChild(secTheme);

    /* به‌روزرسانی */
    var secUpdate = sectionTitle('به‌روزرسانی و نسخه');
    var box = h('div', 'version-box');
    function versionLine(label, value) {
      var line = h('div', null, label + ': ');
      line.appendChild(h('strong', null, value));
      box.appendChild(line);
    }
    versionLine('نسخهٔ اپ', D.faDigits(APP_VERSION));
    versionLine('نسخهٔ شِل', D.faDigits(SHELL_VERSION));
    versionLine('نسخهٔ داده', D.faDigits(cfg.dataVersion));
    if (state.cls && state.cls.dataVersion != null) {
      versionLine('نسخهٔ کلاس', D.faDigits(state.cls.dataVersion));
    }
    versionLine('آخرین دریافت موفق', state.meta.lastOkAt ? D.formatJalaliDateTime(new Date(state.meta.lastOkAt)) : '—');
    secUpdate.appendChild(box);

    var checkBtn = makeBtn('بررسی به‌روزرسانی', 'btn-block', 'refresh');
    checkBtn.addEventListener('click', function () {
      sync({ manual: true });
    });
    secUpdate.appendChild(checkBtn);

    var installLink = h('a', 'btn btn-block', 'راهنمای نصب روی گوشی');
    installLink.href = 'install.html';
    installLink.appendChild(B.icon('download'));
    secUpdate.appendChild(installLink);
    body.appendChild(secUpdate);

    /* فایل‌ها */
    var secFiles = sectionTitle('فایل‌های ذخیره‌شده');
    var storageLine = h('div', 'storage-line');
    var storageText = h('span', null, 'در حال محاسبه…');
    storageLine.appendChild(storageText);
    secFiles.appendChild(storageLine);

    getSavedFilesSize().then(function (bytes) {
      storageText.textContent = bytes ? 'حجم فایل‌های ذخیره‌شده: ' + formatBytes(bytes) : 'فایل ذخیره‌شده‌ای وجود ندارد.';
    });

    var clearFiles = makeBtn('پاک کردن فایل‌های ذخیره‌شده', 'btn-danger btn-block', 'close');
    clearFiles.addEventListener('click', function () {
      if (!window.caches) { toast('این مرورگر از ذخیرهٔ فایل پشتیبانی نمی‌کند.'); return; }
      if (!confirm('همهٔ فایل‌های ذخیره‌شده برای آفلاین پاک شوند؟')) return;
      caches.delete(FILES_CACHE).then(function () {
        storageText.textContent = 'فایل ذخیره‌شده‌ای وجود ندارد.';
        toast('فایل‌های ذخیره‌شده پاک شد.');
      });
    });
    secFiles.appendChild(clearFiles);
    body.appendChild(secFiles);

    /* خطر */
    var secDanger = sectionTitle('اطلاعات دستگاه');
    var clearAll = makeBtn('پاک کردن همهٔ اطلاعات محلی', 'btn-danger btn-block', 'alert');
    clearAll.addEventListener('click', function () {
      if (!confirm('همهٔ اطلاعات محلی، نام، کلاس و فایل‌های ذخیره‌شده پاک شود؟ اپ به حالت اول برمی‌گردد.')) return;
      removeKeys('sa.');
      var done = function () { location.reload(); };
      if (window.caches) {
        caches.keys().then(function (keys) {
          return Promise.all(keys.map(function (k) { return caches.delete(k); }));
        }).then(done, done);
      } else {
        done();
      }
    });
    secDanger.appendChild(clearAll);
    secDanger.appendChild(h('div', 'form-hint', 'نام شما فقط روی همین دستگاه ذخیره می‌شود.'));
    body.appendChild(secDanger);
  }

  function getSaved(url) {
    if (!window.caches) return Promise.resolve(false);
    return caches.open(FILES_CACHE).then(function (cache) {
      return cache.match(url);
    }).then(function (res) {
      return !!res;
    }).catch(function () { return false; });
  }

  function getCachedResponse(url) {
    if (!window.caches) return Promise.resolve(null);
    return caches.open(FILES_CACHE).then(function (cache) {
      return cache.match(url);
    }).catch(function () { return null; });
  }

  function getCachedBlobUrl(url) {
    return getCachedResponse(url).then(function (res) {
      if (!res) return null;
      return res.blob().then(function (blob) {
        return URL.createObjectURL(blob);
      });
    }).catch(function () { return null; });
  }

  function getSavedFilesSize() {
    if (!window.caches) return Promise.resolve(0);
    return caches.open(FILES_CACHE).then(function (cache) {
      return cache.keys().then(function (keys) {
        return Promise.all(keys.map(function (req) {
          return cache.match(req).then(function (res) {
            if (!res) return 0;
            return res.clone().blob().then(function (b) { return b.size; }).catch(function () { return 0; });
          });
        }));
      });
    }).then(function (sizes) {
      return sizes.reduce(function (a, b) { return a + b; }, 0);
    }).catch(function () { return 0; });
  }

  function resourceSavedState(group) {
    var items = (group && group.items) || [];
    if (!items.length) return Promise.resolve({ saved: 0, total: 0 });
    return Promise.all(items.map(function (f) { return getSaved(f.url); })).then(function (arr) {
      return {
        saved: arr.filter(Boolean).length,
        total: items.length
      };
    });
  }

  /* ---------- صفحهٔ گروه ---------- */
  function ensureGroupPage() {
    if (els.groupPage) return;
    var page = h('div', 'group-page');
    page.id = 'groupPage';
    page.setAttribute('role', 'dialog');
    page.setAttribute('aria-modal', 'true');
    page.setAttribute('aria-labelledby', 'groupPageTitle');

    var topbar = h('div', 'group-topbar');
    var inner = h('div', 'group-topbar-inner');
    var back = h('button', 'icon-btn');
    back.type = 'button';
    back.setAttribute('aria-label', 'بازگشت');
    back.appendChild(B.icon('back'));
    var heading = h('div', 'group-heading');
    var title = h('div', 'group-title');
    title.id = 'groupPageTitle';
    var sub = h('div', 'group-sub');
    heading.appendChild(title);
    heading.appendChild(sub);
    inner.appendChild(back);
    inner.appendChild(heading);
    topbar.appendChild(inner);

    var body = h('div', 'group-body');
    var wrap = h('div', 'group-inner');
    var note = h('div', 'group-note');
    note.hidden = true;
    var actions = h('div', 'group-actions');
    var saveAll = makeBtn('ذخیرهٔ همهٔ فایل‌ها برای آفلاین', 'btn-block', 'download');
    actions.appendChild(saveAll);
    var list = h('ul', 'file-list');
    var empty = h('div', 'group-empty', 'فایلی برای این گروه ثبت نشده است.');
    empty.hidden = true;
    wrap.appendChild(note);
    wrap.appendChild(actions);
    wrap.appendChild(list);
    wrap.appendChild(empty);
    body.appendChild(wrap);
    page.appendChild(topbar);
    page.appendChild(body);
    document.body.appendChild(page);

    els.groupPage = page;
    els.groupBack = back;
    els.groupPageTitle = title;
    els.groupPageSub = sub;
    els.groupNote = note;
    els.groupFileList = list;
    els.groupEmpty = empty;
    els.saveAllBtn = saveAll;

    back.addEventListener('click', function () { closeGroupPage(false); });
    saveAll.addEventListener('click', function () { saveAllFiles(state.group); });
  }

  function openGroup(group) {
    if (!group) return;
    ensureGroupPage();
    state.group = group;
    renderGroupPage();

    if (state.groupOpen) return;
    state.groupOpen = true;
    els.groupPage.hidden = false;
    void els.groupPage.offsetHeight;
    els.groupPage.classList.add('is-open');
    syncBodyLock();

    try {
      history.pushState({ saGroup: group.id }, '', '#' + encodeURIComponent(group.id));
      state.groupHistoryPushed = true;
    } catch (e) { state.groupHistoryPushed = false; }

    els.groupBack.focus();
  }

  function closeGroupPage(fromHistory) {
    if (!state.groupOpen) return;
    state.groupOpen = false;
    state.group = null;
    els.groupPage.classList.remove('is-open');
    syncBodyLock();
    setTimeout(function () {
      if (!state.groupOpen) els.groupPage.hidden = true;
    }, 280);

    if (!fromHistory && state.groupHistoryPushed) {
      state.groupHistoryPushed = false;
      try { history.back(); } catch (e) { /* ignore */ }
    } else if (fromHistory) {
      state.groupHistoryPushed = false;
    }
  }

  function renderGroupPage() {
    var g = state.group;
    if (!g) return;
    var subj = g.subject ? B.subjectTitle(state.config, g.subject) + ' · ' : '';
    els.groupPageTitle.textContent = g.title;
    els.groupPageSub.textContent = subj + D.faDigits((g.items || []).length) + ' فایل';
    els.groupNote.hidden = !g.note;
    els.groupNote.textContent = g.note || '';

    var list = els.groupFileList;
    list.innerHTML = '';
    (g.items || []).forEach(function (f) {
      list.appendChild(buildFileRow(f, g));
    });
    els.groupEmpty.hidden = (g.items || []).length > 0;
    updateSaveAllBtn(g);
  }

  function buildFileRow(file, group) {
    var li = h('li', 'file-row');

    var iconWrap = h('div', 'file-icon kind-' + (file.kind || 'file'));
    iconWrap.appendChild(B.icon(file.kind === 'pdf' ? 'pdf' : file.kind === 'image' ? 'image' : 'file'));

    var main = h('div', 'file-main');
    main.appendChild(h('div', 'file-name', file.title || V.fileNameFromUrl(file.url) || 'فایل'));
    var meta = h('div', 'file-meta');
    meta.appendChild(h('span', null, V.KIND_FA[file.kind] || 'فایل'));
    if (file.sizeKB) meta.appendChild(h('span', null, formatKB(file.sizeKB)));
    if (file.addedAt) meta.appendChild(h('span', null, D.formatJalali(file.addedAt)));
    main.appendChild(meta);

    var savedTag = h('span', 'saved-tag');
    savedTag.appendChild(B.icon('check'));
    savedTag.appendChild(h('span', null, 'ذخیره‌شده'));
    savedTag.hidden = true;
    main.appendChild(savedTag);

    li.appendChild(iconWrap);
    li.appendChild(main);

    var actions = h('div', 'file-actions');
    var viewBtn = makeBtn('مشاهده', 'btn-primary btn-sm', 'eye');
    var dlBtn = makeBtn('دانلود', 'btn-sm', 'download');
    var saveBtn = makeBtn('ذخیره برای آفلاین', 'btn-sm', 'download');

    viewBtn.addEventListener('click', function () { viewFile(file, group); });
    dlBtn.addEventListener('click', function () { downloadFile(file); });
    saveBtn.addEventListener('click', function () {
      if (saveBtn.disabled) return;
      setBtnBusy(saveBtn, true, 'در حال ذخیره…');
      saveFileForOffline(file).then(function () {
        savedTag.hidden = false;
        setBtnLabel(saveBtn, 'ذخیره شد');
        saveBtn.disabled = true;
        toast('فایل برای آفلاین ذخیره شد.');
        updateSaveAllBtn(group);
      }).catch(function (err) {
        setBtnBusy(saveBtn, false);
        if (err && err.message === 'offline') toast('برای ذخیرهٔ فایل باید آنلاین باشید.');
        else if (err && err.message === 'cancel') toast('ذخیره لغو شد.');
        else toast('ذخیره نشد؛ این میزبان اجازهٔ دانلود مستقیم نمی‌دهد.');
      });
    });

    actions.appendChild(viewBtn);
    actions.appendChild(dlBtn);
    actions.appendChild(saveBtn);
    li.appendChild(actions);

    getSaved(file.url).then(function (saved) {
      if (!saved) return;
      savedTag.hidden = false;
      setBtnLabel(saveBtn, 'ذخیره شده');
      saveBtn.disabled = true;
    });

    return li;
  }

  function updateSaveAllBtn(group) {
    if (!group) return;
    resourceSavedState(group).then(function (st) {
      if (!st.total) return;
      if (st.saved === st.total) {
        setBtnLabel(els.saveAllBtn, 'همهٔ فایل‌ها ذخیره شده‌اند');
        els.saveAllBtn.disabled = true;
      } else {
        setBtnLabel(els.saveAllBtn, 'ذخیرهٔ همهٔ فایل‌ها برای آفلاین (' + D.faDigits(st.saved) + ' از ' + D.faDigits(st.total) + ')');
        els.saveAllBtn.disabled = false;
      }
    });
  }

  function saveAllFiles(group) {
    if (!group) return;
    if (!navigator.onLine) { toast('برای ذخیرهٔ فایل‌ها باید آنلاین باشید.'); return; }
    var items = (group.items || []).slice();
    setBtnBusy(els.saveAllBtn, true, 'در حال ذخیره…');
    var chain = Promise.resolve();
    var failed = 0;
    items.forEach(function (f) {
      chain = chain.then(function () {
        return saveFileForOffline(f, { skipConfirm: true }).catch(function () { failed++; });
      });
    });
    chain.then(function () {
      setBtnBusy(els.saveAllBtn, false);
      updateSaveAllBtn(group);
      renderGroupPage();
      if (failed) toast(D.faDigits(failed) + ' فایل ذخیره نشد.');
      else toast('همهٔ فایل‌های گروه ذخیره شد.');
    });
  }

  function saveFileForOffline(file, opts) {
    opts = opts || {};
    if (!file || !file.url) return Promise.reject(new Error('bad-url'));
    if (!window.caches) return Promise.reject(new Error('no-cache'));
    if (!navigator.onLine) return Promise.reject(new Error('offline'));
    if (!opts.skipConfirm && file.sizeKB && file.sizeKB > MAX_SAVE_MB * 1024) {
      if (!confirm('حجم این فایل حدود ' + formatKB(file.sizeKB) + ' است. برای آفلاین ذخیره شود؟')) {
        return Promise.reject(new Error('cancel'));
      }
    }
    return fetch(file.url, { mode: 'cors', credentials: 'omit', cache: 'no-cache' }).then(function (res) {
      if (!res.ok) throw new Error('HTTP ' + res.status);
      var len = parseInt(res.headers.get('content-length') || '0', 10);
      if (!opts.skipConfirm && len > MAX_SAVE_MB * 1024 * 1024) {
        if (!confirm('حجم این فایل بیش از ۲۵ مگابایت است. ذخیره شود؟')) throw new Error('cancel');
      }
      return caches.open(FILES_CACHE).then(function (cache) {
        return cache.put(file.url, res.clone());
      });
    });
  }

  /* ---------- فایل: مشاهده، دانلود، باز کردن ---------- */
  function openExternal(url) {
    if (!url) return;
    if (isNative()) {
      try {
        if (window.Capacitor.Plugins && window.Capacitor.Plugins.Browser) {
          window.Capacitor.Plugins.Browser.open({ url: url });
          return;
        }
      } catch (e) { /* fall through */ }
    }
    var a = document.createElement('a');
    a.href = url;
    a.target = '_blank';
    a.rel = 'noopener noreferrer';
    document.body.appendChild(a);
    a.click();
    a.remove();
  }

  function downloadFile(file) {
    if (!file || !file.url) return;
    if (isNative()) { openExternal(file.url); return; }
    getCachedBlobUrl(file.url).then(function (url) {
      if (url) {
        var a = document.createElement('a');
        a.href = url;
        a.download = V.fileNameFromUrl(file.url) || 'file';
        document.body.appendChild(a);
        a.click();
        a.remove();
        setTimeout(function () { URL.revokeObjectURL(url); }, 20000);
        return;
      }
      if (!navigator.onLine) {
        toast('این فایل ذخیره نشده؛ برای دانلود به اینترنت وصل شوید.');
        return;
      }
      openExternal(file.url);
    });
  }

  function viewFile(file, group) {
    if (!file) return;
    if (file.kind === 'image') {
      var images = (group.items || []).filter(function (f) { return f.kind === 'image'; });
      var idx = images.indexOf(file);
      if (idx < 0) idx = 0;
      openImageViewer(images, idx);
      return;
    }
    if (file.kind === 'pdf') {
      openPdfViewer(file);
      return;
    }
    if (!navigator.onLine) {
      toast('این فایل ذخیره نشده؛ برای دیدن آن به اینترنت وصل شوید.');
      return;
    }
    openExternal(file.url);
  }

  /* ---------- نمایشگر تصویر ---------- */
  function ensureImageViewer() {
    if (els.viewer) return;
    var viewer = h('div', 'viewer');
    viewer.id = 'imageViewer';
    viewer.hidden = true;
    viewer.setAttribute('role', 'dialog');
    viewer.setAttribute('aria-modal', 'true');

    var top = h('div', 'viewer-top');
    var close = h('button', 'icon-btn');
    close.type = 'button';
    close.setAttribute('aria-label', 'بستن تصویر');
    close.appendChild(B.icon('close'));
    var titleWrap = h('div', 'viewer-title');
    var name = h('div', 'viewer-name');
    var count = h('div', 'viewer-count');
    titleWrap.appendChild(name);
    titleWrap.appendChild(count);
    top.appendChild(close);
    top.appendChild(titleWrap);

    var stage = h('div', 'viewer-stage');
    var prev = h('button', 'viewer-nav prev');
    prev.type = 'button';
    prev.setAttribute('aria-label', 'تصویر قبلی');
    prev.appendChild(B.icon('chevron'));
    var next = h('button', 'viewer-nav next');
    next.type = 'button';
    next.setAttribute('aria-label', 'تصویر بعدی');
    next.appendChild(B.icon('chevron'));

    var img = h('img', 'viewer-img');
    img.alt = '';
    img.referrerPolicy = 'no-referrer';

    var loading = h('div', 'viewer-loading');
    loading.appendChild(h('span', 'spinner'));
    var error = h('div', 'viewer-error');
    error.hidden = true;

    stage.appendChild(prev);
    stage.appendChild(img);
    stage.appendChild(loading);
    stage.appendChild(error);
    stage.appendChild(next);

    var toolbar = h('div', 'viewer-toolbar');
    var zoomOut = makeBtn('−', 'btn-sm');
    var zoomReset = makeBtn('۱۰۰٪', 'btn-sm');
    var zoomIn = makeBtn('+', 'btn-sm');
    toolbar.appendChild(zoomOut);
    toolbar.appendChild(zoomReset);
    toolbar.appendChild(zoomIn);

    viewer.appendChild(top);
    viewer.appendChild(stage);
    viewer.appendChild(toolbar);
    document.body.appendChild(viewer);

    els.viewer = viewer;
    els.viewerImg = img;
    els.viewerName = name;
    els.viewerCount = count;
    els.viewerLoading = loading;
    els.viewerError = error;
    els.viewerPrev = prev;
    els.viewerNext = next;
    els.viewerZoomReset = zoomReset;

    close.addEventListener('click', closeImageViewer);
    prev.addEventListener('click', function () { showImage(state.imgIndex - 1); });
    next.addEventListener('click', function () { showImage(state.imgIndex + 1); });
    zoomIn.addEventListener('click', function () { setImgScale(state.imgScale + 0.5); });
    zoomOut.addEventListener('click', function () { setImgScale(state.imgScale - 0.5); });
    zoomReset.addEventListener('click', function () { setImgScale(1, true); });

    var touchStartX = 0;
    var touchStartY = 0;
    var swipeDx = 0;
    var pinchStart = 0;
    var pinchScale = 1;

    function distance(t1, t2) {
      var dx = t1.clientX - t2.clientX;
      var dy = t1.clientY - t2.clientY;
      return Math.sqrt(dx * dx + dy * dy);
    }

    stage.addEventListener('touchstart', function (e) {
      if (e.touches.length === 2) {
        pinchStart = distance(e.touches[0], e.touches[1]);
        pinchScale = state.imgScale;
      } else if (e.touches.length === 1) {
        touchStartX = e.touches[0].clientX;
        touchStartY = e.touches[0].clientY;
        swipeDx = 0;
      }
    }, { passive: true });

    stage.addEventListener('touchmove', function (e) {
      if (e.touches.length === 2 && pinchStart > 0) {
        e.preventDefault();
        var d = distance(e.touches[0], e.touches[1]);
        setImgScale(pinchScale * (d / pinchStart));
      } else if (e.touches.length === 1 && state.imgScale === 1) {
        swipeDx = e.touches[0].clientX - touchStartX;
      }
    }, { passive: false });

    stage.addEventListener('touchend', function (e) {
      if (e.touches.length === 0) {
        pinchStart = 0;
        if (state.imgScale <= 1.02) {
          state.imgScale = 1;
          state.imgTx = 0;
          state.imgTy = 0;
          applyImgTransform();
        }
        if (Math.abs(swipeDx) > 55 && state.imgScale === 1) {
          if (swipeDx > 0) showImage(state.imgIndex - 1);
          else showImage(state.imgIndex + 1);
        }
        swipeDx = 0;
      }
    }, { passive: true });

    img.addEventListener('dblclick', function () {
      setImgScale(state.imgScale > 1 ? 1 : 2.5, state.imgScale > 1);
    });

    img.addEventListener('load', function () {
      els.viewerLoading.hidden = true;
    });

    img.addEventListener('error', function () {
      els.viewerLoading.hidden = true;
      showImageError('تصویر بارگذاری نشد.');
    });
  }

  function applyImgTransform() {
    var img = els.viewerImg;
    if (!img) return;
    img.style.transform = 'translate3d(' + state.imgTx + 'px,' + state.imgTy + 'px,0) scale(' + state.imgScale + ')';
    if (els.viewerZoomReset) els.viewerZoomReset.textContent = D.faDigits(state.imgScale.toFixed(1)) + '×';
  }

  function setImgScale(scale, reset) {
    state.imgScale = Math.max(1, Math.min(5, scale));
    if (reset || state.imgScale === 1) {
      state.imgTx = 0;
      state.imgTy = 0;
    }
    applyImgTransform();
  }

  function openImageViewer(images, index) {
    ensureImageViewer();
    state.imgList = images || [];
    state.imgIndex = Math.max(0, Math.min((images || []).length - 1, index || 0));
    state.viewerOpen = true;
    els.viewer.hidden = false;
    syncBodyLock();
    showImage(state.imgIndex);
  }

  function showImage(index) {
    if (!els.viewer) return;
    var images = state.imgList;
    if (!images.length) return;
    if (index < 0 || index >= images.length) return;
    state.imgIndex = index;
    var file = images[index];

    if (imgObjectUrl) {
      URL.revokeObjectURL(imgObjectUrl);
      imgObjectUrl = null;
    }
    state.imgScale = 1;
    state.imgTx = 0;
    state.imgTy = 0;
    applyImgTransform();

    els.viewerName.textContent = file.title || V.fileNameFromUrl(file.url) || 'تصویر';
    els.viewerCount.textContent = D.faDigits(index + 1) + ' از ' + D.faDigits(images.length);
    els.viewerPrev.disabled = index <= 0;
    els.viewerNext.disabled = index >= images.length - 1;
    els.viewerError.hidden = true;
    els.viewerLoading.hidden = false;
    els.viewerImg.hidden = false;
    els.viewerImg.removeAttribute('src');

    getCachedBlobUrl(file.url).then(function (url) {
      if (state.imgList[state.imgIndex] !== file) {
        if (url) URL.revokeObjectURL(url);
        return;
      }
      if (url) {
        imgObjectUrl = url;
        els.viewerImg.src = url;
      } else if (!navigator.onLine) {
        showImageError('این فایل ذخیره نشده؛ برای دیدن آن به اینترنت وصل شوید.');
      } else {
        els.viewerImg.src = file.url;
      }
    });
  }

  function showImageError(message) {
    els.viewerLoading.hidden = true;
    els.viewerImg.hidden = true;
    els.viewerError.hidden = false;
    els.viewerError.innerHTML = '';
    els.viewerError.appendChild(h('div', null, message));
    var file = state.imgList[state.imgIndex];
    if (file) {
      var openBtn = makeBtn('باز کردن در مرورگر', 'btn-sm', 'eye');
      openBtn.addEventListener('click', function () { openExternal(file.url); });
      els.viewerError.appendChild(openBtn);
    }
  }

  function closeImageViewer() {
    if (!els.viewer || !state.viewerOpen) return;
    state.viewerOpen = false;
    els.viewer.hidden = true;
    els.viewerImg.removeAttribute('src');
    if (imgObjectUrl) {
      URL.revokeObjectURL(imgObjectUrl);
      imgObjectUrl = null;
    }
    syncBodyLock();
  }

  /* ---------- نمایشگر PDF ---------- */
  function ensurePdfViewer() {
    if (els.pdfViewer) return;
    var viewer = h('div', 'viewer pdf-viewer');
    viewer.id = 'pdfViewer';
    viewer.hidden = true;
    viewer.setAttribute('role', 'dialog');
    viewer.setAttribute('aria-modal', 'true');

    var top = h('div', 'viewer-top');
    var close = h('button', 'icon-btn');
    close.type = 'button';
    close.setAttribute('aria-label', 'بستن PDF');
    close.appendChild(B.icon('close'));
    var titleWrap = h('div', 'viewer-title');
    var name = h('div', 'viewer-name');
    var count = h('div', 'viewer-count');
    titleWrap.appendChild(name);
    titleWrap.appendChild(count);
    var controls = h('div', 'pdf-controls');
    var zoomOut = makeBtn('−', 'btn-sm');
    var zoomIn = makeBtn('+', 'btn-sm');
    controls.appendChild(zoomOut);
    controls.appendChild(zoomIn);
    top.appendChild(close);
    top.appendChild(titleWrap);
    top.appendChild(controls);

    var body = h('div', 'pdf-body');
    var pages = h('div', 'pdf-pages');
    var status = h('div', 'pdf-status');
    body.appendChild(pages);
    body.appendChild(status);

    viewer.appendChild(top);
    viewer.appendChild(body);
    document.body.appendChild(viewer);

    els.pdfViewer = viewer;
    els.pdfTitle = name;
    els.pdfCount = count;
    els.pdfBody = body;
    els.pdfPages = pages;
    els.pdfStatus = status;

    close.addEventListener('click', closePdfViewer);
    zoomIn.addEventListener('click', function () { setPdfZoom(0.25); });
    zoomOut.addEventListener('click', function () { setPdfZoom(-0.25); });
  }

  function loadPdfJs() {
    if (window.pdfjsLib) return Promise.resolve(window.pdfjsLib);
    if (pdfJsPromise) return pdfJsPromise;
    pdfJsPromise = new Promise(function (resolve, reject) {
      var s = document.createElement('script');
      s.src = 'lib/pdfjs/pdf.min.js';
      s.onload = function () {
        if (window.pdfjsLib) {
          try {
            window.pdfjsLib.GlobalWorkerOptions.workerSrc = 'lib/pdfjs/pdf.worker.min.js';
          } catch (e) { /* ignore */ }
          resolve(window.pdfjsLib);
        } else {
          reject(new Error('pdfjs-missing'));
        }
      };
      s.onerror = function () { reject(new Error('pdfjs-load')); };
      document.head.appendChild(s);
    });
    return pdfJsPromise;
  }

  function getPdfBytes(file) {
    return getCachedResponse(file.url).then(function (res) {
      if (res) return res.arrayBuffer();
      if (!navigator.onLine) {
        var err = new Error('offline');
        err.code = 'offline';
        throw err;
      }
      return fetch(file.url, { mode: 'cors', credentials: 'omit', cache: 'no-cache' }).then(function (r) {
        if (!r.ok) {
          var e = new Error('HTTP ' + r.status);
          e.code = 'http';
          throw e;
        }
        return r.arrayBuffer();
      }).catch(function (e) {
        if (e && e.code) throw e;
        var ce = new Error('cors');
        ce.code = 'cors';
        throw ce;
      });
    });
  }

  function openPdfViewer(file) {
    ensurePdfViewer();
    state.pdfFile = file;
    state.pdfOpen = true;
    state.pdfScale = 1;
    state.currentPdfPage = 1;
    els.pdfViewer.hidden = false;
    els.pdfTitle.textContent = file.title || V.fileNameFromUrl(file.url) || 'PDF';
    els.pdfCount.textContent = '';
    els.pdfPages.innerHTML = '';
    syncBodyLock();
    setPdfStatus('در حال آماده‌سازی…', true);

    getPdfBytes(file).then(function (bytes) {
      return loadPdfJs().then(function (lib) {
        if (state.pdfTask && state.pdfTask.destroy) {
          try { state.pdfTask.destroy(); } catch (e) { /* ignore */ }
        }
        state.pdfTask = lib.getDocument({ data: new Uint8Array(bytes), isEvalSupported: false });
        return state.pdfTask.promise;
      });
    }).then(function (doc) {
      if (!state.pdfOpen) {
        try { doc.destroy(); } catch (e) { /* ignore */ }
        return;
      }
      state.pdfDoc = doc;
      els.pdfCount.textContent = D.faDigits(doc.numPages) + ' صفحه';
      clearPdfStatus();
      return renderPdfPages();
    }).catch(function (err) {
      showPdfError(err);
    });
  }

  function setPdfStatus(message, spinner) {
    els.pdfStatus.hidden = false;
    els.pdfStatus.innerHTML = '';
    if (spinner) els.pdfStatus.appendChild(h('span', 'spinner'));
    els.pdfStatus.appendChild(h('div', null, message));
  }

  function clearPdfStatus() {
    els.pdfStatus.hidden = true;
    els.pdfStatus.innerHTML = '';
  }

  function showPdfError(err) {
    els.pdfPages.innerHTML = '';
    els.pdfStatus.hidden = false;
    els.pdfStatus.innerHTML = '';
    var message = 'نمایش PDF در اپ ممکن نشد.';
    if (err && err.code === 'offline') message = 'این فایل ذخیره نشده؛ برای دیدن آن به اینترنت وصل شوید.';
    else if (err && err.code === 'cors') message = 'Archive.org اجازهٔ خواندن مستقیم فایل را نداد؛ فایل را در مرورگر باز کنید.';
    else if (err && err.code === 'http') message = 'فایل PDF در دسترس نیست.';
    els.pdfStatus.appendChild(h('div', null, message));
    var file = state.pdfFile;
    if (file) {
      var openBtn = makeBtn('باز کردن در مرورگر', 'btn-sm btn-primary', 'eye');
      openBtn.addEventListener('click', function () { openExternal(file.url); });
      var dlBtn = makeBtn('دانلود', 'btn-sm', 'download');
      dlBtn.addEventListener('click', function () { downloadFile(file); });
      var row = h('div', 'group-actions');
      row.appendChild(openBtn);
      row.appendChild(dlBtn);
      els.pdfStatus.appendChild(row);
    }
  }

  function renderPdfPages() {
    var doc = state.pdfDoc;
    if (!doc) return Promise.resolve();
    var pagesEl = els.pdfPages;
    pagesEl.innerHTML = '';
    var width = Math.max(240, els.pdfBody.clientWidth - 20);
    var dpr = Math.min(2, window.devicePixelRatio || 1);
    var chain = Promise.resolve();
    var wraps = [];

    for (var n = 1; n <= doc.numPages; n++) {
      (function (pageNum) {
        chain = chain.then(function () {
          return doc.getPage(pageNum).then(function (page) {
            var base = page.getViewport({ scale: 1 });
            var fit = Math.max(0.35, Math.min(3, width / base.width));
            var vp = page.getViewport({ scale: fit * state.pdfScale });
            var canvas = document.createElement('canvas');
            canvas.width = Math.max(1, Math.floor(vp.width * dpr));
            canvas.height = Math.max(1, Math.floor(vp.height * dpr));
            canvas.style.width = Math.floor(vp.width) + 'px';
            canvas.style.height = Math.floor(vp.height) + 'px';
            var wrap = h('div', 'pdf-page-wrap');
            wrap.setAttribute('data-page', String(pageNum));
            wrap.appendChild(canvas);
            pagesEl.appendChild(wrap);
            wraps.push(wrap);
            var ctx = canvas.getContext('2d');
            return page.render({
              canvasContext: ctx,
              viewport: vp,
              transform: dpr !== 1 ? [dpr, 0, 0, dpr, 0, 0] : null
            }).promise;
          });
        });
      })(n);
    }

    return chain.then(function () {
      setupPdfCounter(wraps);
      updatePdfCounter(1);
    }).catch(function (err) {
      showPdfError(err);
    });
  }

  function setupPdfCounter(wraps) {
    if (pdfIO) {
      try { pdfIO.disconnect(); } catch (e) { /* ignore */ }
      pdfIO = null;
    }
    if (!('IntersectionObserver' in window) || !els.pdfBody) return;
    pdfIO = new IntersectionObserver(function (entries) {
      var best = null;
      entries.forEach(function (entry) {
        if (entry.isIntersecting && (!best || entry.intersectionRatio > best.intersectionRatio)) best = entry;
      });
      if (best) {
        var page = parseInt(best.target.getAttribute('data-page'), 10);
        if (page) updatePdfCounter(page);
      }
    }, { root: els.pdfBody, threshold: [0.25, 0.5, 0.75, 1] });
    wraps.forEach(function (w) { pdfIO.observe(w); });
  }

  function updatePdfCounter(page) {
    state.currentPdfPage = page;
    if (state.pdfDoc) {
      els.pdfCount.textContent = 'صفحه ' + D.faDigits(page) + ' از ' + D.faDigits(state.pdfDoc.numPages);
    }
  }

  function setPdfZoom(delta) {
    if (!state.pdfDoc) return;
    var next = Math.max(0.6, Math.min(2.5, state.pdfScale + delta));
    if (next === state.pdfScale) return;
    state.pdfScale = next;
    var page = state.currentPdfPage;
    renderPdfPages().then(function () {
      var target = els.pdfPages.querySelector('[data-page="' + page + '"]');
      if (target) els.pdfBody.scrollTop = Math.max(0, target.offsetTop - 8);
    });
  }

  function closePdfViewer() {
    if (!state.pdfOpen) return;
    state.pdfOpen = false;
    els.pdfViewer.hidden = true;
    els.pdfPages.innerHTML = '';
    els.pdfStatus.innerHTML = '';
    if (pdfIO) {
      try { pdfIO.disconnect(); } catch (e) { /* ignore */ }
      pdfIO = null;
    }
    if (state.pdfTask && state.pdfTask.destroy) {
      try { state.pdfTask.destroy(); } catch (e) { /* ignore */ }
    }
    state.pdfTask = null;
    state.pdfDoc = null;
    state.pdfFile = null;
    syncBodyLock();
  }

  /* ---------- Service Worker ---------- */
  function registerSW() {
    if (!('serviceWorker' in navigator) || location.protocol === 'file:') return;
    window.addEventListener('load', function () {
      navigator.serviceWorker.register('sw.js').then(function (reg) {
        try { reg.update(); } catch (e) { /* ignore */ }
        reg.addEventListener('updatefound', function () {
          var sw = reg.installing;
          if (!sw) return;
          sw.addEventListener('statechange', function () {
            if (sw.state === 'installed' && navigator.serviceWorker.controller) {
              toast('نسخهٔ جدید اپ آماده است و در اجرای بعدی فعال می‌شود.', 5000);
            }
          });
        });
        if (reg.waiting && navigator.serviceWorker.controller) {
          toast('نسخهٔ جدید اپ آماده است و در اجرای بعدی فعال می‌شود.', 5000);
        }
      }).catch(function (err) {
        if (window.console) console.warn('sw registration failed', err);
      });
    });
  }

  function requestPersist() {
    if (navigator.storage && typeof navigator.storage.persist === 'function') {
      try {
        navigator.storage.persist().catch(function () { /* ignore */ });
      } catch (e) { /* ignore */ }
    }
  }

  /* ---------- رویدادها ---------- */
  function bindEvents() {
    els.settingsBtn.addEventListener('click', openSettings);
    els.onboardForm.addEventListener('submit', onOnboardSubmit);
    els.obGrade.addEventListener('change', function () {
      populateClassSelect(els.obGrade, els.obClass, null);
    });

    window.addEventListener('online', function () {
      updateBanner();
      sync({ silent: true });
    });
    window.addEventListener('offline', function () {
      updateBanner();
    });

    document.addEventListener('visibilitychange', function () {
      if (document.visibilityState !== 'visible') return;
      if (!state.profile || !state.config) return;
      if (D.tehranDate() !== state.today) renderHome();
      sync({ silent: true });
    });

    window.addEventListener('popstate', function () {
      if (state.groupOpen) closeGroupPage(true);
    });

    document.addEventListener('keydown', function (e) {
      if (e.key !== 'Escape') return;
      if (state.viewerOpen) { closeImageViewer(); return; }
      if (state.pdfOpen) { closePdfViewer(); return; }
      if (state.sheetOpen) { closeSettings(); return; }
      if (state.groupOpen) { closeGroupPage(false); }
    });

    try {
      var mq = window.matchMedia('(prefers-color-scheme: dark)');
      var handler = function () { if (state.settings.theme === 'auto') applyTheme(); };
      if (mq.addEventListener) mq.addEventListener('change', handler);
      else if (mq.addListener) mq.addListener(handler);
    } catch (e) { /* ignore */ }

    setInterval(function () {
      if (document.visibilityState === 'hidden') return;
      if (!state.profile || !state.config) return;
      if (D.tehranDate() !== state.today) renderHome();
      sync({ silent: true });
    }, 15 * 60 * 1000);
  }

  /* ---------- راه‌اندازی ---------- */
  function cacheEls() {
    els.appShell = $('appShell');
    els.topbar = $('topbar');
    els.brandName = $('brandName');
    els.brandSub = $('brandSub');
    els.settingsBtn = $('settingsBtn');
    els.bannerArea = $('bannerArea');
    els.homeHead = $('homeHead');
    els.greeting = $('greeting');
    els.todayLine = $('todayLine');
    els.todayIcon = $('todayIcon');
    els.staleChip = $('staleChip');
    els.staleIcon = $('staleIcon');
    els.loadingScreen = $('loadingScreen');
    els.loadingText = $('loadingText');
    els.fatalArea = $('fatalArea');
    els.blocks = $('blocks');
    els.appFooter = $('appFooter');
    els.footerUpdated = $('footerUpdated');
    els.footerVersion = $('footerVersion');
    els.onboardScreen = $('onboardScreen');
    els.onboardForm = $('onboardForm');
    els.obFirst = $('obFirst');
    els.obLast = $('obLast');
    els.obGrade = $('obGrade');
    els.obClass = $('obClass');
    els.obError = $('obError');
    els.obErrorText = $('obErrorText');
    els.obSubmit = $('obSubmit');
  }

  function boot() {
    cacheEls();
    if (!els.settingsBtn.firstChild) els.settingsBtn.appendChild(B.icon('settings'));
    loadLocal();
    applyTheme();
    bindEvents();
    requestPersist();

    if (state.config && state.profile) {
      renderHome();
      sync({ silent: true });
    } else if (state.config) {
      showOnboarding();
      sync({ silent: true });
    } else {
      showLoading('در حال دریافت اطلاعات…');
      sync({ initial: true });
    }
    registerSW();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
  } else {
    boot();
  }
})();
