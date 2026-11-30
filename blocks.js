/* ============================================================
   blocks.js — موتور بلوک‌های صفحهٔ اصلی (مشترک اپ و پیش‌نمایش پنل)
   Blocks.register(type, { defaults, render(ctx, params) })
   ============================================================ */
(function (global) {
  'use strict';

  var D = global.SADates;
  var V = global.SAValidate;
  var registry = {};
  var order = [];

  /* ---------- ابزار DOM ---------- */
  function el(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  }

  var ICONS = {
    bell: 'M12 22a2.5 2.5 0 0 0 2.45-2h-4.9A2.5 2.5 0 0 0 12 22zm7-6V11a7 7 0 1 0-14 0v5l-2 2v1h18v-1l-2-2z',
    book: 'M4 4h7a2 2 0 0 1 2 2v14a3 3 0 0 0-3-3H4V4zm16 0h-7a2 2 0 0 0-2 2v14a3 3 0 0 1 3-3h6V4z',
    exam: 'M6 2h9l5 5v15H6V2zm8 1.5V8h4.5L14 3.5zM8 12h8v2H8v-2zm0 4h8v2H8v-2z',
    megaphone: 'M3 11v2a2 2 0 0 0 2 2h1l2 5h2l-1.5-5H10l9 4V5l-9 4H5a2 2 0 0 0-2 2z',
    folder: 'M3 5h6l2 2h10v12H3V5z',
    image: 'M4 4h16v16H4V4zm2 12l4-5 3 4 2-2 3 4H6z',
    pdf: 'M6 2h9l5 5v15H6V2zm8 1.5V8h4.5L14 3.5zM8 13h2a2 2 0 0 1 0 4H9v2H8v-6zm1 1v2h1a1 1 0 0 0 0-2H9zm4-1h2a2 2 0 0 1 2 2v2a2 2 0 0 1-2 2h-2v-6zm1 1v4h1a1 1 0 0 0 1-1v-2a1 1 0 0 0-1-1h-1zm4-1h3v1h-2v1h2v1h-2v3h-1v-6z',
    file: 'M6 2h9l5 5v15H6V2zm8 1.5V8h4.5L14 3.5z',
    download: 'M12 3v10l3.5-3.5 1.4 1.4L12 16.8l-4.9-5 1.4-1.3L12 13V3zM5 19h14v2H5v-2z',
    eye: 'M12 5c5 0 9 4.5 10 7-1 2.5-5 7-10 7S3 14.5 2 12c1-2.5 5-7 10-7zm0 3a4 4 0 1 0 0 8 4 4 0 0 0 0-8z',
    close: 'M18.3 5.7L12 12l6.3 6.3-1.4 1.4L10.6 13.4 4.3 19.7 2.9 18.3 9.2 12 2.9 5.7 4.3 4.3l6.3 6.3 6.3-6.3z',
    check: 'M9 16.2L4.8 12l-1.4 1.4L9 19 21 7l-1.4-1.4z',
    clock: 'M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20zm1 5v5.6l4 2.3-1 1.7-5-2.9V7h2z',
    alert: 'M12 2L1 21h22L12 2zm1 14h-2v2h2v-2zm0-7h-2v5h2V9z',
    back: 'M20 11H7.8l5.6-5.6L12 4l-8 8 8 8 1.4-1.4L7.8 13H20v-2z',
    chevron: 'M9.3 4.3L7.9 5.7l6.3 6.3-6.3 6.3 1.4 1.4 7.7-7.7z',
    refresh: 'M12 5V2L7 6l5 4V7a5 5 0 1 1-5 5H5a7 7 0 1 0 7-7z',
    settings: 'M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8zm9.4 4a7.6 7.6 0 0 0-.1-1.2l2-1.6-2-3.4-2.4 1a7.4 7.4 0 0 0-2-1.2L16.5 3h-4l-.4 2.6a7.4 7.4 0 0 0-2 1.2l-2.4-1-2 3.4 2 1.6a7.6 7.6 0 0 0 0 2.4l-2 1.6 2 3.4 2.4-1a7.4 7.4 0 0 0 2 1.2l.4 2.6h4l.4-2.6a7.4 7.4 0 0 0 2-1.2l2.4 1 2-3.4-2-1.6c.1-.4.1-.8.1-1.2z'
  };

  function icon(name, cls) {
    var ns = 'http://www.w3.org/2000/svg';
    var svg = document.createElementNS(ns, 'svg');
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('aria-hidden', 'true');
    svg.setAttribute('focusable', 'false');
    svg.setAttribute('class', 'icon' + (cls ? ' ' + cls : ''));
    var p = document.createElementNS(ns, 'path');
    p.setAttribute('d', ICONS[name] || ICONS.file);
    p.setAttribute('fill', 'currentColor');
    svg.appendChild(p);
    return svg;
  }

  function clone(o) {
    return JSON.parse(JSON.stringify(o == null ? {} : o));
  }

  function blockTitle(params, fallback) {
    return (params && typeof params.title === 'string' && params.title.trim()) || fallback;
  }

  function blockHead(title, ic) {
    var h = el('div', 'block-head');
    var t = el('h2', 'block-title');
    if (ic) t.appendChild(icon(ic));
    t.appendChild(el('span', null, title));
    h.appendChild(t);
    return h;
  }

  function emptyState(text) {
    var d = el('div', 'empty-state');
    d.appendChild(icon('folder'));
    d.appendChild(el('p', null, text));
    return d;
  }

  /* ---------- منطق وضعیت روز ---------- */
  function findOverride(list, iso) {
    if (!Array.isArray(list)) return null;
    for (var i = 0; i < list.length; i++) {
      var o = list[i];
      if (!o || typeof o !== 'object') continue;
      if (o.date === iso) return o;
      if (o.from && o.to && iso >= o.from && iso <= o.to) return o;
      if (o.from && !o.to && iso >= o.from) return o;
      if (o.to && !o.from && iso <= o.to) return o;
    }
    return null;
  }

  function dayStatus(config, cls, iso) {
    var o = findOverride(cls && cls.statusOverrides, iso) ||
      findOverride(config && config.statusOverrides, iso);
    if (o && o.state) {
      return { state: o.state, message: o.message || '', source: 'override', holiday: '' };
    }
    var cal = (config && config.calendar) || {};
    var holidays = Array.isArray(cal.holidays) ? cal.holidays : [];
    for (var i = 0; i < holidays.length; i++) {
      if (holidays[i] && holidays[i].date === iso) {
        return { state: 'closed', message: holidays[i].title || 'تعطیل رسمی', source: 'holiday', holiday: holidays[i].title || '' };
      }
    }
    var days = Array.isArray(cal.schoolDays) ? cal.schoolDays : [];
    if (days.indexOf(D.weekdayKey(iso)) < 0) {
      return { state: 'closed', message: 'روز غیرمدرسه', source: 'calendar', holiday: '' };
    }
    return { state: 'open', message: '', source: 'default', holiday: '' };
  }

  function nextOpenDay(config, cls, fromIso, maxDays) {
    var limit = maxDays || 14;
    var d = fromIso;
    for (var i = 0; i < limit; i++) {
      d = D.addDays(d, 1);
      if (dayStatus(config, cls, d).state !== 'closed') return d;
    }
    return null;
  }

  function subjectTitle(config, id) {
    var list = (config && config.subjects) || [];
    for (var i = 0; i < list.length; i++) if (list[i].id === id) return list[i].title;
    return id || 'درس';
  }

  function classEntry(config, classId) {
    var grades = (config && config.grades) || [];
    for (var i = 0; i < grades.length; i++) {
      var cs = grades[i].classes || [];
      for (var j = 0; j < cs.length; j++) if (cs[j].id === classId) return cs[j];
    }
    return null;
  }

  function bellMap(config, scheduleId) {
    var arr = ((config && config.bellSchedules) || {})[scheduleId] || [];
    var m = {};
    arr.forEach(function (b) { m[b.slot] = b; });
    return m;
  }

  /* ---------- بلوک وضعیت ---------- */
  registry.status = {
    defaults: {},
    render: function (ctx, params) {
      var card = el('div', 'card status-card');
      card.appendChild(blockHead(blockTitle(params, 'وضعیت مدرسه'), 'clock'));

      var tomorrow = D.addDays(ctx.today, 1);
      var days = [
        { label: 'امروز', iso: ctx.today },
        { label: 'فردا', iso: tomorrow }
      ];
      var next = null;

      days.forEach(function (row) {
        var st = dayStatus(ctx.config, ctx.cls, row.iso);
        var item = el('div', 'status-row');
        var info = el('div', 'status-info');
        info.appendChild(el('span', 'status-label', row.label));
        info.appendChild(el('span', 'status-date', D.formatJalali(row.iso, { weekday: true })));
        var chip = el('span', 'chip state-' + st.state, (V.STATE_FA[st.state] || st.state));
        item.appendChild(info);
        item.appendChild(chip);
        if (st.message) {
          item.appendChild(el('div', 'status-message', st.message));
        }
        card.appendChild(item);

        if (row.label === 'فردا' && st.state === 'closed') {
          next = nextOpenDay(ctx.config, ctx.cls, row.iso, 14);
        }
      });

      if (next) {
        var note = el('div', 'status-note');
        note.appendChild(icon('chevron'));
        note.appendChild(el('span', null, 'اولین روز باز: ' + D.formatJalali(next, { weekday: true })));
        card.appendChild(note);
      }
      return card;
    }
  };

  /* ---------- بلوک زنگ‌های فردا ---------- */
  registry.tomorrowBells = {
    defaults: { showTeacher: false },
    render: function (ctx, params) {
      var card = el('div', 'card bells-card');
      card.appendChild(blockHead(blockTitle(params, 'زنگ‌های فردا'), 'bell'));

      var tomorrow = D.addDays(ctx.today, 1);
      var st = dayStatus(ctx.config, ctx.cls, tomorrow);
      var target = tomorrow;
      var isFallback = false;

      if (st.state === 'closed') {
        target = nextOpenDay(ctx.config, ctx.cls, tomorrow, 14);
        isFallback = true;
      }

      if (!target) {
        card.appendChild(emptyState('تا دو هفته آینده روز بازی پیدا نشد.'));
        return card;
      }

      var head = el('div', 'bells-day');
      head.appendChild(el('span', 'bells-day-name', D.formatJalali(target, { weekday: true })));
      if (isFallback) {
        var tst = dayStatus(ctx.config, ctx.cls, target);
        head.appendChild(el('span', 'chip state-' + tst.state, V.STATE_FA[tst.state] || tst.state));
      }
      card.appendChild(head);

      if (isFallback) {
        var msg = st.message || 'تعطیل';
        card.appendChild(el('div', 'inline-note', 'فردا تعطیل است (' + msg + ')؛ برنامهٔ اولین روز باز:'));
      }

      var wd = D.weekdayKey(target);
      var weekly = (ctx.cls && ctx.cls.weekly) || {};
      var day = weekly[wd];
      var periods = (day && day.periods) || [];
      var bells = bellMap(ctx.config, (day && day.bells) || 'default');

      if (!periods.length) {
        card.appendChild(emptyState('برای این روز درسی ثبت نشده است.'));
        return card;
      }

      periods = periods.slice().sort(function (a, b) {
        var ba = bells[a.slot] || {}, bb = bells[b.slot] || {};
        return String(ba.start || '').localeCompare(String(bb.start || '')) || a.slot - b.slot;
      });

      var list = el('ul', 'bells-list');
      periods.forEach(function (p) {
        var b = bells[p.slot] || {};
        var li = el('li', 'bell-row');
        li.appendChild(el('span', 'bell-slot', D.faDigits(p.slot)));
        var main = el('div', 'bell-main');
        main.appendChild(el('span', 'bell-subject', subjectTitle(ctx.config, p.subject)));
        if (params && params.showTeacher && p.teacher) {
          main.appendChild(el('span', 'bell-teacher', p.teacher));
        }
        li.appendChild(main);
        var time = el('span', 'bell-time');
        if (b.start && b.end) {
          time.appendChild(el('span', 'bell-start', D.faDigits(b.start)));
          time.appendChild(el('span', 'bell-dash', '–'));
          time.appendChild(el('span', 'bell-end', D.faDigits(b.end)));
        }
        li.appendChild(time);
        list.appendChild(li);
      });
      card.appendChild(list);
      return card;
    }
  };

  /* ---------- بلوک مشق ---------- */
  registry.homework = {
    defaults: { maxItems: 10, showPast: false },
    render: function (ctx, params) {
      var maxItems = (params && params.maxItems) || 10;
      var showPast = !!(params && params.showPast);
      var card = el('div', 'card homework-card');
      card.appendChild(blockHead(blockTitle(params, 'مشق‌ها'), 'book'));

      var items = ((ctx.cls && ctx.cls.homework) || []).slice();
      items = items.filter(function (h) { return h && h.due && (showPast || h.due >= ctx.today); });
      items.sort(function (a, b) {
        return String(a.due).localeCompare(String(b.due)) ||
          String(a.title || '').localeCompare(String(b.title || ''), 'fa');
      });
      items = items.slice(0, maxItems);

      if (!items.length) {
        card.appendChild(emptyState(showPast ? 'مشقی ثبت نشده است.' : 'مشق باقی‌مانده‌ای نیست. 🎉'));
        return card;
      }

      var list = el('ul', 'item-list');
      items.forEach(function (h) {
        var li = el('li', 'hw-row');
        var top = el('div', 'item-top');
        top.appendChild(el('span', 'subject-chip', subjectTitle(ctx.config, h.subject)));
        var due = el('span', 'due-chip' + (h.due < ctx.today ? ' overdue' : ''));
        due.appendChild(icon('clock'));
        due.appendChild(el('span', null, D.relativeDayText(h.due, ctx.today)));
        top.appendChild(due);
        li.appendChild(top);
        li.appendChild(el('div', 'item-title', h.title));
        if (h.details) li.appendChild(el('div', 'item-details', h.details));
        li.appendChild(el('div', 'item-meta', 'موعد: ' + D.formatJalali(h.due, { weekday: true })));
        list.appendChild(li);
      });
      card.appendChild(list);
      return card;
    }
  };

  /* ---------- بلوک امتحان ---------- */
  registry.exams = {
    defaults: { maxItems: 10, showPast: false },
    render: function (ctx, params) {
      var maxItems = (params && params.maxItems) || 10;
      var showPast = !!(params && params.showPast);
      var card = el('div', 'card exams-card');
      card.appendChild(blockHead(blockTitle(params, 'امتحان‌ها'), 'exam'));

      var items = ((ctx.cls && ctx.cls.exams) || []).slice();
      items = items.filter(function (x) { return x && x.date && (showPast || x.date >= ctx.today); });
      items.sort(function (a, b) {
        return String(a.date).localeCompare(String(b.date)) ||
          String(a.time || '').localeCompare(String(b.time || ''));
      });
      items = items.slice(0, maxItems);

      if (!items.length) {
        card.appendChild(emptyState(showPast ? 'امتحانی ثبت نشده است.' : 'امتحان پیش‌رویی نیست.'));
        return card;
      }

      var list = el('ul', 'item-list');
      items.forEach(function (x) {
        var j = D.isoToJalali(x.date);
        var li = el('li', 'exam-row' + (x.date < ctx.today ? ' is-past' : ''));
        var dateBox = el('div', 'exam-date');
        dateBox.appendChild(el('span', 'exam-day', D.faDigits(j ? j.jd : '—')));
        dateBox.appendChild(el('span', 'exam-month', j ? D.MONTHS_FA[j.jm - 1] : ''));
        li.appendChild(dateBox);

        var main = el('div', 'exam-main');
        var top = el('div', 'item-top');
        top.appendChild(el('span', 'subject-chip', subjectTitle(ctx.config, x.subject)));
        var left = el('span', 'exam-count');
        if (x.date < ctx.today) left.textContent = 'برگزار شد';
        else if (x.date === ctx.today) left.textContent = 'امروز';
        else left.textContent = D.faDigits(D.diffDays(x.date, ctx.today)) + ' روز مانده';
        top.appendChild(left);
        main.appendChild(top);
        main.appendChild(el('div', 'item-title', x.title));
        var meta = D.formatJalali(x.date, { weekday: true });
        if (x.time) meta += ' · ساعت ' + D.faDigits(x.time);
        main.appendChild(el('div', 'item-meta', meta));
        if (x.topics) main.appendChild(el('div', 'item-details', x.topics));
        li.appendChild(main);
        list.appendChild(li);
      });
      card.appendChild(list);
      return card;
    }
  };

  /* ---------- بلوک اعلان ---------- */
  registry.announcements = {
    defaults: { maxItems: 5 },
    render: function (ctx, params) {
      var maxItems = (params && params.maxItems) || 5;
      var card = el('div', 'card announcements-card');
      card.appendChild(blockHead(blockTitle(params, 'اعلان‌ها'), 'megaphone'));

      var items = ((ctx.cls && ctx.cls.announcements) || []).slice();
      items.sort(function (a, b) {
        return String(b.date || '').localeCompare(String(a.date || ''));
      });
      items = items.slice(0, maxItems);

      if (!items.length) {
        card.appendChild(emptyState('اعلانی وجود ندارد.'));
        return card;
      }

      var list = el('ul', 'item-list');
      items.forEach(function (a) {
        var li = el('li', 'ann-row');
        li.appendChild(el('div', 'item-title', a.title));
        if (a.body) li.appendChild(el('div', 'item-details', a.body));
        if (a.date) li.appendChild(el('div', 'item-meta', D.formatJalali(a.date, { weekday: true })));
        list.appendChild(li);
      });
      card.appendChild(list);
      return card;
    }
  };

  /* ---------- بلوک منابع ---------- */
  function allResourceGroups(ctx) {
    var out = [];
    (ctx.config && ctx.config.resources || []).forEach(function (g) {
      out.push({ group: g, shared: true });
    });
    (ctx.cls && ctx.cls.resources || []).forEach(function (g) {
      out.push({ group: g, shared: false });
    });
    out = out.filter(function (x) { return x.group && Array.isArray(x.group.items) && x.group.items.length; });
    out.sort(function (a, b) {
      var ao = typeof a.group.order === 'number' ? a.group.order : 0;
      var bo = typeof b.group.order === 'number' ? b.group.order : 0;
      return ao - bo || String(a.group.title || '').localeCompare(String(b.group.title || ''), 'fa');
    });
    return out.map(function (x) { return x.group; });
  }

  registry.resources = {
    defaults: { columns: 2 },
    render: function (ctx, params) {
      var cols = (params && params.columns) || 2;
      var card = el('div', 'card resources-card');
      card.appendChild(blockHead(blockTitle(params, 'فایل‌ها و منابع کلاس'), 'folder'));

      var groups = allResourceGroups(ctx);
      if (!groups.length) {
        card.appendChild(emptyState('منبعی برای این کلاس ثبت نشده است.'));
        return card;
      }

      var grid = el('div', 'resource-grid cols-' + cols);
      groups.forEach(function (g) {
        var btn = el('button', 'resource-card');
        btn.type = 'button';
        btn.setAttribute('aria-label', g.title);

        var thumbWrap = el('div', 'resource-thumb');
        if (g.thumb) {
          var img = el('img', 'resource-thumb-img');
          img.src = g.thumb;
          img.alt = '';
          img.loading = 'lazy';
          img.referrerPolicy = 'no-referrer';
          thumbWrap.appendChild(img);
          img.addEventListener('error', function () {
            thumbWrap.innerHTML = '';
            thumbWrap.appendChild(icon('folder'));
          });
        } else {
          thumbWrap.appendChild(icon('folder'));
        }
        var badges = el('div', 'resource-badges');
        var isNew = g.items.some(function (f) {
          if (!f.addedAt) return false;
          var diff = D.diffDays(ctx.today, f.addedAt);
          return diff >= 0 && diff <= 3;
        });
        if (isNew) badges.appendChild(el('span', 'badge badge-new', 'جدید'));
        var savedBadge = el('span', 'badge badge-saved');
        savedBadge.appendChild(icon('check'));
        savedBadge.appendChild(el('span', null, 'ذخیره'));
        savedBadge.hidden = true;
        badges.appendChild(savedBadge);
        thumbWrap.appendChild(badges);
        btn.appendChild(thumbWrap);

        var body = el('div', 'resource-body');
        body.appendChild(el('div', 'resource-title', g.title));
        var sub = [];
        if (g.subject) sub.push(subjectTitle(ctx.config, g.subject));
        sub.push(D.faDigits(g.items.length) + ' فایل');
        body.appendChild(el('div', 'resource-sub', sub.join(' · ')));
        if (g.note) body.appendChild(el('div', 'resource-note', g.note));
        btn.appendChild(body);

        btn.addEventListener('click', function () {
          if (ctx.actions && typeof ctx.actions.openGroup === 'function') {
            ctx.actions.openGroup(g);
          }
        });

        if (ctx.services && typeof ctx.services.resourceSavedState === 'function') {
          Promise.resolve(ctx.services.resourceSavedState(g)).then(function (st) {
            if (st && st.total > 0 && st.saved === st.total) savedBadge.hidden = false;
          }).catch(function () { /* ignore */ });
        }

        grid.appendChild(btn);
      });
      card.appendChild(grid);
      return card;
    }
  };

  /* ---------- API ---------- */
  function register(type, def) {
    if (!type || !def || typeof def.render !== 'function') return;
    if (!registry[type]) order.push(type);
    registry[type] = { defaults: def.defaults || {}, render: def.render };
  }

  function defaultsFor(type) {
    return clone((registry[type] && registry[type].defaults) || {});
  }

  function renderBlock(type, ctx, params) {
    var def = registry[type];
    if (!def) return null;
    return def.render(ctx, clone(params || {}));
  }

  function renderAll(ctx, container) {
    container.innerHTML = '';
    var layout = (ctx.config && ctx.config.layout) || [];
    var rendered = 0;
    layout.forEach(function (item) {
      if (!item || item.enabled === false) return;
      if (!registry[item.type]) return; // بلوک ناشناخته رد می‌شود
      var wrap = el('section', 'block block-' + item.type);
      wrap.setAttribute('data-block-id', item.id || item.type);
      try {
        var node = renderBlock(item.type, ctx, item.params || {});
        if (node) wrap.appendChild(node);
        rendered++;
      } catch (e) {
        var errCard = el('div', 'card block-error');
        errCard.appendChild(icon('alert'));
        errCard.appendChild(el('span', null, 'نمایش این بخش ممکن نشد.'));
        wrap.appendChild(errCard);
        if (global.console && console.warn) console.warn('block error:', item.type, e);
      }
      container.appendChild(wrap);
    });
    return rendered;
  }

  var api = {
    register: register,
    has: function (type) { return !!registry[type]; },
    types: function () { return order.slice(); },
    defaultsFor: defaultsFor,
    render: renderBlock,
    renderAll: renderAll,
    dayStatus: dayStatus,
    nextOpenDay: nextOpenDay,
    findOverride: findOverride,
    subjectTitle: subjectTitle,
    classEntry: classEntry,
    allResourceGroups: allResourceGroups,
    el: el,
    icon: icon,
    clone: clone,
    blockTitle: blockTitle
  };

  global.SABlocks = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : this);
