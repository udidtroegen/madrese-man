/* ============================================================
   validate.js — اعتبارسنجی مشترک داده‌های اپ و پنل مدیریت
   خروجی: { ok, errors: [{path, message}], warnings: [...] }
   ============================================================ */
(function (global) {
  'use strict';

  var APP_SCHEMA_VERSION = 1;
  var STATES = ['open', 'closed', 'remote', 'delayed'];
  var STATE_FA = {
    open: 'باز',
    closed: 'تعطیل',
    remote: 'غیرحضوری',
    delayed: 'تأخیر'
  };
  var KINDS = ['image', 'pdf', 'file'];
  var KIND_FA = { image: 'تصویر', pdf: 'PDF', file: 'فایل' };
  var WEEKDAYS = ['sat', 'sun', 'mon', 'tue', 'wed', 'thu', 'fri'];
  var KNOWN_BLOCK_TYPES = ['status', 'tomorrowBells', 'homework', 'exams', 'announcements', 'resources'];
  var MAX_JSON_BYTES = 100 * 1024;
  var MAX_RESOURCE_GROUPS = 20;
  var MAX_FILES_PER_GROUP = 50;

  function isObj(v) { return v !== null && typeof v === 'object' && !Array.isArray(v); }
  function isStr(v) { return typeof v === 'string'; }
  function isNum(v) { return typeof v === 'number' && isFinite(v); }
  function isInt(v) { return isNum(v) && Math.floor(v) === v; }
  function isNonEmpty(v) { return isStr(v) && v.trim().length > 0; }
  function len(v) { return isStr(v) ? v.length : 0; }

  function push(list, path, message) {
    list.push({ path: path, message: message });
  }

  function validHost(host) {
    return isStr(host) && host.length <= 253 &&
      /^[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?(\.[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?)+$/i.test(host);
  }

  function hostAllowed(host, externalHosts) {
    if (!isStr(host)) return false;
    var h = host.toLowerCase();
    var list = Array.isArray(externalHosts) ? externalHosts : [];
    for (var i = 0; i < list.length; i++) {
      var a = String(list[i] || '').toLowerCase().replace(/^\.+/, '');
      if (!a) continue;
      if (h === a || h.slice(-(a.length + 1)) === '.' + a) return true;
    }
    return false;
  }

  function parseUrl(raw) {
    try { return new URL(String(raw)); } catch (e) { return null; }
  }

  function fileNameFromUrl(raw) {
    var u = parseUrl(raw);
    if (!u) return '';
    var parts = u.pathname.split('/').filter(Boolean);
    var last = parts.length ? parts[parts.length - 1] : '';
    try { last = decodeURIComponent(last); } catch (e) { /* keep */ }
    return last;
  }

  function extOf(name) {
    var m = /\.([a-z0-9]{1,8})$/i.exec(String(name || '').split('?')[0]);
    return m ? m[1].toLowerCase() : '';
  }

  function guessKind(name) {
    var ext = extOf(fileNameFromUrl(name) || name);
    if (['jpg', 'jpeg', 'png', 'gif', 'webp', 'bmp', 'svg', 'avif'].indexOf(ext) >= 0) return 'image';
    if (ext === 'pdf') return 'pdf';
    return 'file';
  }

  function titleFromFilename(raw) {
    var name = fileNameFromUrl(raw) || String(raw || '');
    name = name.split('?')[0].replace(/\.[a-z0-9]{1,8}$/i, '');
    try { name = decodeURIComponent(name); } catch (e) { /* keep */ }
    name = name.replace(/[_\-]+/g, ' ').replace(/\s+/g, ' ').trim();
    return name || 'فایل';
  }

  /* تبدیل لینک صفحهٔ آیتم archive.org به لینک مستقیم فایل + URL-encode */
  function normalizeArchiveUrl(raw) {
    var input = String(raw == null ? '' : raw).trim();
    if (!input) return { url: '', changed: false, error: 'نشانی خالی است' };
    if (!/^https?:\/\//i.test(input)) input = 'https://' + input.replace(/^\/+/, '');

    var u = parseUrl(input);
    if (!u) return { url: input, changed: false, error: 'نشانی نامعتبر است' };
    if (u.protocol !== 'https:') u.protocol = 'https:';

    var m = /^\/details\/([^\/]+)(?:\/(.+))?\/?$/.exec(u.pathname);
    if (m) u.pathname = '/download/' + m[1] + (m[2] ? '/' + m[2] : '');

    var segs = u.pathname.split('/');
    for (var i = 0; i < segs.length; i++) {
      if (!segs[i]) continue;
      try { segs[i] = encodeURIComponent(decodeURIComponent(segs[i])); }
      catch (e) { segs[i] = encodeURIComponent(segs[i]); }
    }
    u.pathname = segs.join('/');
    u.hash = '';

    var out = u.href;
    return { url: out, changed: out !== String(raw).trim() };
  }

  function checkExternalUrl(raw, externalHosts, path, errors, warnings) {
    if (!isNonEmpty(raw)) {
      push(errors, path, 'نشانی فایل خالی است.');
      return;
    }
    var u = parseUrl(raw);
    if (!u) { push(errors, path, 'نشانی فایل نامعتبر است.'); return; }
    if (u.protocol !== 'https:') {
      push(errors, path, 'نشانی منبع باید با https شروع شود.');
      return;
    }
    if (!hostAllowed(u.hostname, externalHosts)) {
      push(errors, path, 'میزبان «' + u.hostname + '» در فهرست میزبان‌های مجاز نیست.');
    }
    if (u.pathname.indexOf('/download/') !== 0) {
      push(warnings, path, 'لینک مستقیم فایل نیست؛ باید به شکل /download/<شناسه>/<نام‌فایل> باشد.');
    }
    var fn = fileNameFromUrl(raw);
    if (fn && !extOf(fn)) {
      push(warnings, path, 'نام فایل پسوند ندارد؛ نوع فایل قابل تشخیص نیست.');
    }
  }

  function validateOverride(o, path, errors, warnings, externalHostsUnused) {
    if (!isObj(o)) { push(errors, path, 'وضعیت باید یک شیء باشد.'); return; }
    var hasDate = isNonEmpty(o.date);
    var hasRange = isNonEmpty(o.from) || isNonEmpty(o.to);
    if (!hasDate && !hasRange) {
      push(errors, path + '.date', 'تاریخ وضعیت الزامی است.');
    }
    if (hasDate && !global.SADates.isValidISODate(o.date)) {
      push(errors, path + '.date', 'تاریخ وضعیت بدفرمت است (YYYY-MM-DD).');
    }
    if (hasRange) {
      if (hasDate) push(warnings, path, 'هم date و هم بازهٔ تاریخ داده شده؛ بازه نادیده گرفته می‌شود.');
      if (isNonEmpty(o.from) && !global.SADates.isValidISODate(o.from)) {
        push(errors, path + '.from', 'تاریخ شروع بازه بدفرمت است.');
      }
      if (isNonEmpty(o.to) && !global.SADates.isValidISODate(o.to)) {
        push(errors, path + '.to', 'تاریخ پایان بازه بدفرمت است.');
      }
      if (isNonEmpty(o.from) && isNonEmpty(o.to) &&
        global.SADates.isValidISODate(o.from) && global.SADates.isValidISODate(o.to) &&
        o.from > o.to) {
        push(errors, path, 'تاریخ شروع بازه بعد از تاریخ پایان است.');
      }
    }
    if (STATES.indexOf(o.state) < 0) {
      push(errors, path + '.state', 'حالت وضعیت باید یکی از open، closed، remote یا delayed باشد.');
    }
    if (o.message != null && (!isStr(o.message) || len(o.message) > 200)) {
      push(errors, path + '.message', 'پیام وضعیت حداکثر ۲۰۰ نویسه و متن ساده است.');
    }
  }

  function validateResources(list, config, path, errors, warnings) {
    if (list == null) return;
    if (!Array.isArray(list)) {
      push(errors, path, 'منابع باید آرایه باشند.');
      return;
    }
    if (list.length > MAX_RESOURCE_GROUPS) {
      push(errors, path, 'حداکثر ' + MAX_RESOURCE_GROUPS + ' گروه منابع مجاز است.');
    }
    var ids = {};
    var urls = {};
    var hosts = (config && config.externalHosts) || [];

    list.forEach(function (g, gi) {
      var gp = path + '[' + gi + ']';
      if (!isObj(g)) { push(errors, gp, 'گروه منبع باید شیء باشد.'); return; }

      if (!isNonEmpty(g.id)) push(errors, gp + '.id', 'شناسهٔ گروه الزامی است.');
      else if (ids[g.id]) push(errors, gp + '.id', 'شناسهٔ گروه تکراری است: ' + g.id);
      else ids[g.id] = true;

      if (!isNonEmpty(g.title)) push(errors, gp + '.title', 'عنوان گروه الزامی است.');
      else if (len(g.title) > 60) push(errors, gp + '.title', 'عنوان گروه حداکثر ۶۰ نویسه است.');

      if (g.subject != null && g.subject !== '') {
        var subjOk = (config.subjects || []).some(function (s) { return s.id === g.subject; });
        if (!subjOk) push(errors, gp + '.subject', 'درس «' + g.subject + '» در فهرست درس‌ها نیست.');
      }
      if (g.note != null && (!isStr(g.note) || len(g.note) > 300)) {
        push(errors, gp + '.note', 'یادداشت گروه حداکثر ۳۰۰ نویسه است.');
      }
      if (g.order != null && !isNum(g.order)) {
        push(errors, gp + '.order', 'ترتیب گروه باید عدد باشد.');
      }
      if (g.thumb != null && g.thumb !== '') {
        checkExternalUrl(g.thumb, hosts, gp + '.thumb', errors, warnings);
      }

      if (!Array.isArray(g.items)) {
        push(errors, gp + '.items', 'فهرست فایل‌های گروه باید آرایه باشد.');
        return;
      }
      if (g.items.length === 0) {
        push(warnings, gp + '.items', 'گروه بدون فایل است و در اپ نمایش داده نمی‌شود.');
      }
      if (g.items.length > MAX_FILES_PER_GROUP) {
        push(errors, gp + '.items', 'حداکثر ' + MAX_FILES_PER_GROUP + ' فایل در هر گروه مجاز است.');
      }

      var fileIds = {};
      g.items.forEach(function (f, fi) {
        var fp = gp + '.items[' + fi + ']';
        if (!isObj(f)) { push(errors, fp, 'فایل باید شیء باشد.'); return; }

        if (!isNonEmpty(f.id)) push(errors, fp + '.id', 'شناسهٔ فایل الزامی است.');
        else if (fileIds[f.id] || ids[f.id]) push(errors, fp + '.id', 'شناسهٔ فایل تکراری است: ' + f.id);
        else fileIds[f.id] = true;

        if (!isNonEmpty(f.title)) push(errors, fp + '.title', 'عنوان فایل الزامی است.');
        else if (len(f.title) > 80) push(errors, fp + '.title', 'عنوان فایل حداکثر ۸۰ نویسه است.');

        if (KINDS.indexOf(f.kind) < 0) {
          push(errors, fp + '.kind', 'نوع فایل باید image، pdf یا file باشد.');
        }
        if (!isNonEmpty(f.url)) {
          push(errors, fp + '.url', 'نشانی فایل الزامی است.');
        } else {
          checkExternalUrl(f.url, hosts, fp + '.url', errors, warnings);
          if (urls[f.url]) push(warnings, fp + '.url', 'این نشانی در جای دیگری هم استفاده شده است.');
          else urls[f.url] = true;
        }
        if (f.sizeKB != null && (!isNum(f.sizeKB) || f.sizeKB < 0)) {
          push(errors, fp + '.sizeKB', 'حجم فایل باید عدد مثبت (کیلوبایت) باشد.');
        }
        if (f.addedAt != null && f.addedAt !== '' && !global.SADates.isValidISODate(f.addedAt)) {
          push(errors, fp + '.addedAt', 'تاریخ افزودن فایل بدفرمت است.');
        }
      });
    });
  }

  function validateConfig(cfg) {
    var errors = [];
    var warnings = [];
    var E = errors, W = warnings;

    if (!isObj(cfg)) {
      push(E, '', 'فایل config باید یک شیء JSON باشد.');
      return { ok: false, errors: errors, warnings: warnings };
    }
    if (!isInt(cfg.schemaVersion) || cfg.schemaVersion < 1) {
      push(E, 'schemaVersion', 'نسخهٔ ساختار داده الزامی و باید عدد صحیح مثبت باشد.');
    } else if (cfg.schemaVersion > APP_SCHEMA_VERSION) {
      push(E, 'schemaVersion', 'نسخهٔ ساختار داده از نسخهٔ پشتیبانی‌شده (' + APP_SCHEMA_VERSION + ') جدیدتر است.');
    }
    if (!isInt(cfg.dataVersion) || cfg.dataVersion < 0) {
      push(E, 'dataVersion', 'شمارهٔ نسخهٔ داده باید عدد صحیح نامنفی باشد.');
    }
    if (!global.SADates.isValidDateTime(cfg.updatedAt)) {
      push(E, 'updatedAt', 'زمان به‌روزرسانی باید ISO با آفست باشد، مثلاً 2026-11-24T10:30:00+03:30.');
    }

    if (!isObj(cfg.school) || !isNonEmpty(cfg.school.name)) {
      push(E, 'school.name', 'نام مدرسه الزامی است.');
    } else if (len(cfg.school.name) > 80) {
      push(E, 'school.name', 'نام مدرسه حداکثر ۸۰ نویسه است.');
    }

    if (!Array.isArray(cfg.externalHosts) || cfg.externalHosts.length === 0) {
      push(E, 'externalHosts', 'فهرست میزبان‌های خارجی مجاز الزامی است.');
    } else {
      cfg.externalHosts.forEach(function (h, i) {
        if (!validHost(h)) push(E, 'externalHosts[' + i + ']', 'نام میزبان معتبر نیست: ' + h);
      });
      if (cfg.externalHosts.indexOf('archive.org') < 0) {
        push(W, 'externalHosts', 'archive.org در فهرست میزبان‌ها نیست؛ منابع نمونه باز نمی‌شوند.');
      }
    }

    if (!isObj(cfg.calendar)) {
      push(E, 'calendar', 'بخش تقویم الزامی است.');
    } else {
      var sd = cfg.calendar.schoolDays;
      if (!Array.isArray(sd) || sd.length === 0) {
        push(E, 'calendar.schoolDays', 'حداقل یک روز مدرسه لازم است.');
      } else {
        var seen = {};
        sd.forEach(function (d, i) {
          if (WEEKDAYS.indexOf(d) < 0) push(E, 'calendar.schoolDays[' + i + ']', 'روز هفته نامعتبر است: ' + d);
          else if (seen[d]) push(E, 'calendar.schoolDays[' + i + ']', 'روز تکراری است: ' + d);
          else seen[d] = true;
        });
      }
      if (cfg.calendar.holidays != null && !Array.isArray(cfg.calendar.holidays)) {
        push(E, 'calendar.holidays', 'تعطیلات رسمی باید آرایه باشند.');
      } else {
        var hd = {};
        (cfg.calendar.holidays || []).forEach(function (h, i) {
          var p = 'calendar.holidays[' + i + ']';
          if (!isObj(h)) { push(E, p, 'تعطیلی باید شیء باشد.'); return; }
          if (!global.SADates.isValidISODate(h.date)) push(E, p + '.date', 'تاریخ تعطیلی بدفرمت است.');
          else if (hd[h.date]) push(W, p + '.date', 'تاریخ تعطیلی تکراری است: ' + h.date);
          else hd[h.date] = true;
          if (!isNonEmpty(h.title)) push(E, p + '.title', 'عنوان تعطیلی الزامی است.');
          else if (len(h.title) > 80) push(E, p + '.title', 'عنوان تعطیلی حداکثر ۸۰ نویسه است.');
        });
      }
    }

    if (cfg.statusOverrides != null) {
      if (!Array.isArray(cfg.statusOverrides)) {
        push(E, 'statusOverrides', 'وضعیت‌های خاص باید آرایه باشند.');
      } else {
        cfg.statusOverrides.forEach(function (o, i) {
          validateOverride(o, 'statusOverrides[' + i + ']', E, W);
        });
      }
    }

    if (!Array.isArray(cfg.subjects) || cfg.subjects.length === 0) {
      push(E, 'subjects', 'حداقل یک درس لازم است.');
    } else {
      var sids = {};
      cfg.subjects.forEach(function (s, i) {
        var p = 'subjects[' + i + ']';
        if (!isObj(s)) { push(E, p, 'درس باید شیء باشد.'); return; }
        if (!isNonEmpty(s.id) || !/^[a-z0-9][a-z0-9_-]{0,31}$/i.test(s.id)) {
          push(E, p + '.id', 'شناسهٔ درس باید انگلیسی و کوتاه باشد (حروف، رقم، - و _).');
        } else if (sids[s.id]) push(E, p + '.id', 'شناسهٔ درس تکراری است: ' + s.id);
        else sids[s.id] = true;
        if (!isNonEmpty(s.title)) push(E, p + '.title', 'عنوان درس الزامی است.');
        else if (len(s.title) > 60) push(E, p + '.title', 'عنوان درس حداکثر ۶۰ نویسه است.');
      });
    }

    if (!isObj(cfg.bellSchedules) || !Array.isArray(cfg.bellSchedules.default)) {
      push(E, 'bellSchedules.default', 'جدول زنگ پیش‌فرض الزامی است.');
    }
    if (isObj(cfg.bellSchedules)) {
      Object.keys(cfg.bellSchedules).forEach(function (key) {
        var arr = cfg.bellSchedules[key];
        var p = 'bellSchedules.' + key;
        if (!/^[a-z0-9_-]{1,32}$/i.test(key)) push(E, p, 'نام جدول زنگ باید انگلیسی و کوتاه باشد.');
        if (!Array.isArray(arr) || arr.length === 0) {
          push(E, p, 'جدول زنگ باید حداقل یک زنگ داشته باشد.');
          return;
        }
        var slots = {};
        arr.forEach(function (b, i) {
          var bp = p + '[' + i + ']';
          if (!isObj(b)) { push(E, bp, 'زنگ باید شیء باشد.'); return; }
          if (!isInt(b.slot) || b.slot < 1 || b.slot > 20) push(E, bp + '.slot', 'شمارهٔ زنگ باید بین ۱ و ۲۰ باشد.');
          else if (slots[b.slot]) push(E, bp + '.slot', 'شمارهٔ زنگ تکراری است: ' + b.slot);
          else slots[b.slot] = true;
          if (!global.SADates.isValidTime(b.start)) push(E, bp + '.start', 'ساعت شروع بدفرمت است (HH:MM).');
          if (!global.SADates.isValidTime(b.end)) push(E, bp + '.end', 'ساعت پایان بدفرمت است (HH:MM).');
          if (global.SADates.isValidTime(b.start) && global.SADates.isValidTime(b.end) && b.start >= b.end) {
            push(E, bp, 'ساعت شروع باید قبل از پایان باشد.');
          }
        });
      });
    }

    if (!Array.isArray(cfg.grades) || cfg.grades.length === 0) {
      push(E, 'grades', 'حداقل یک پایه با یک کلاس لازم است.');
    } else {
      var cids = {};
      var cfiles = {};
      cfg.grades.forEach(function (g, gi) {
        var gp = 'grades[' + gi + ']';
        if (!isObj(g)) { push(E, gp, 'پایه باید شیء باشد.'); return; }
        if (!isNonEmpty(g.id)) push(E, gp + '.id', 'شناسهٔ پایه الزامی است.');
        if (!isNonEmpty(g.title)) push(E, gp + '.title', 'عنوان پایه الزامی است.');
        if (!Array.isArray(g.classes) || g.classes.length === 0) {
          push(E, gp + '.classes', 'هر پایه باید حداقل یک کلاس داشته باشد.');
          return;
        }
        g.classes.forEach(function (c, ci) {
          var cp = gp + '.classes[' + ci + ']';
          if (!isObj(c)) { push(E, cp, 'کلاس باید شیء باشد.'); return; }
          if (!isNonEmpty(c.id) || !/^[a-z0-9][a-z0-9_-]{0,31}$/i.test(c.id)) {
            push(E, cp + '.id', 'شناسهٔ کلاس باید انگلیسی و کوتاه باشد.');
          } else if (cids[c.id]) push(E, cp + '.id', 'شناسهٔ کلاس تکراری است: ' + c.id);
          else cids[c.id] = true;
          if (!isNonEmpty(c.title)) push(E, cp + '.title', 'عنوان کلاس الزامی است.');
          if (!isNonEmpty(c.file) || !/^[a-z0-9_-]{1,40}\.json$/i.test(c.file)) {
            push(E, cp + '.file', 'نام فایل کلاس باید مانند 8-a.json باشد.');
          } else if (cfiles[c.file]) {
            push(E, cp + '.file', 'نام فایل کلاس تکراری است: ' + c.file);
          } else cfiles[c.file] = true;
          if (!isInt(c.version) || c.version < 0) {
            push(E, cp + '.version', 'نسخهٔ فایل کلاس باید عدد صحیح نامنفی باشد.');
          }
        });
      });
    }

    if (!Array.isArray(cfg.layout)) {
      push(E, 'layout', 'چیدمان صفحه باید آرایه باشد.');
    } else {
      var bids = {};
      var enabledCount = 0;
      cfg.layout.forEach(function (b, i) {
        var p = 'layout[' + i + ']';
        if (!isObj(b)) { push(E, p, 'بلوک چیدمان باید شیء باشد.'); return; }
        if (!isNonEmpty(b.id)) push(E, p + '.id', 'شناسهٔ بلوک الزامی است.');
        else if (bids[b.id]) push(E, p + '.id', 'شناسهٔ بلوک تکراری است: ' + b.id);
        else bids[b.id] = true;
        if (KNOWN_BLOCK_TYPES.indexOf(b.type) < 0) {
          push(E, p + '.type', 'نوع بلوک ناشناخته است: ' + b.type);
        }
        if (typeof b.enabled !== 'boolean') push(E, p + '.enabled', 'وضعیت روشن/خاموش بلوک باید true یا false باشد.');
        else if (b.enabled) enabledCount++;
        if (b.title != null && (!isStr(b.title) || len(b.title) > 60)) {
          push(E, p + '.title', 'عنوان بلوک حداکثر ۶۰ نویسه است.');
        }
        if (b.params != null && !isObj(b.params)) {
          push(E, p + '.params', 'پارامترهای بلوک باید شیء باشند.');
        }
        if (b.params && b.params.columns != null &&
          (!isInt(b.params.columns) || b.params.columns < 1 || b.params.columns > 4)) {
          push(E, p + '.params.columns', 'تعداد ستون‌ها باید بین ۱ و ۴ باشد.');
        }
        if (b.params && b.params.maxItems != null &&
          (!isInt(b.params.maxItems) || b.params.maxItems < 1 || b.params.maxItems > 50)) {
          push(E, p + '.params.maxItems', 'حداکثر تعداد آیتم باید بین ۱ و ۵۰ باشد.');
        }
      });
      if (enabledCount === 0) push(W, 'layout', 'هیچ بلوکی روشن نیست؛ صفحهٔ اصلی خالی می‌شود.');
    }

    validateResources(cfg.resources, cfg, 'resources', E, W);

    return { ok: errors.length === 0, errors: errors, warnings: warnings };
  }

  function validateClass(cls, cfg, expectedClassId) {
    var errors = [];
    var warnings = [];
    var E = errors, W = warnings;
    var subjects = (cfg && cfg.subjects) || [];
    var schedules = (cfg && cfg.bellSchedules) || {};

    function subjectExists(id) {
      return subjects.some(function (s) { return s.id === id; });
    }

    if (!isObj(cls)) {
      push(E, '', 'فایل کلاس باید یک شیء JSON باشد.');
      return { ok: false, errors: errors, warnings: warnings };
    }
    if (!isInt(cls.schemaVersion) || cls.schemaVersion < 1) {
      push(E, 'schemaVersion', 'نسخهٔ ساختار داده الزامی است.');
    } else if (cls.schemaVersion > APP_SCHEMA_VERSION) {
      push(E, 'schemaVersion', 'نسخهٔ ساختار داده از نسخهٔ پشتیبانی‌شده جدیدتر است.');
    }
    if (!isNonEmpty(cls.classId)) push(E, 'classId', 'شناسهٔ کلاس در فایل الزامی است.');
    else if (expectedClassId && cls.classId !== expectedClassId) {
      push(E, 'classId', 'شناسهٔ کلاس در فایل با config هم‌خوان نیست (' + cls.classId + ' ≠ ' + expectedClassId + ').');
    }
    if (!isInt(cls.dataVersion) || cls.dataVersion < 0) {
      push(E, 'dataVersion', 'شمارهٔ نسخهٔ داده باید عدد صحیح نامنفی باشد.');
    }
    if (!global.SADates.isValidDateTime(cls.updatedAt)) {
      push(E, 'updatedAt', 'زمان به‌روزرسانی بدفرمت است.');
    }

    if (cls.statusOverrides != null) {
      if (!Array.isArray(cls.statusOverrides)) push(E, 'statusOverrides', 'وضعیت‌های خاص باید آرایه باشند.');
      else cls.statusOverrides.forEach(function (o, i) {
        validateOverride(o, 'statusOverrides[' + i + ']', E, W);
      });
    }

    if (!isObj(cls.weekly)) {
      push(E, 'weekly', 'برنامهٔ هفتگی الزامی است.');
    } else {
      var keys = Object.keys(cls.weekly);
      if (keys.length === 0) push(W, 'weekly', 'برنامهٔ هفتگی خالی است.');
      keys.forEach(function (day) {
        var p = 'weekly.' + day;
        if (WEEKDAYS.indexOf(day) < 0) {
          push(W, p, 'روز هفتهٔ ناشناخته نادیده گرفته می‌شود: ' + day);
          return;
        }
        var w = cls.weekly[day];
        if (!isObj(w)) { push(E, p, 'برنامهٔ روز باید شیء باشد.'); return; }
        var schedule = w.bells;
        if (!isNonEmpty(schedule) || !Array.isArray(schedules[schedule])) {
          push(E, p + '.bells', 'جدول زنگ «' + schedule + '» در config وجود ندارد.');
          schedule = null;
        }
        if (!Array.isArray(w.periods)) {
          push(E, p + '.periods', 'زنگ‌های روز باید آرایه باشند.');
          return;
        }
        var slotSeen = {};
        w.periods.forEach(function (pr, i) {
          var pp = p + '.periods[' + i + ']';
          if (!isObj(pr)) { push(E, pp, 'زنگ باید شیء باشد.'); return; }
          if (!isInt(pr.slot) || pr.slot < 1) push(E, pp + '.slot', 'شمارهٔ زنگ نامعتبر است.');
          else if (slotSeen[pr.slot]) push(E, pp + '.slot', 'این زنگ در همین روز تکرار شده است.');
          else slotSeen[pr.slot] = true;
          if (schedule && Array.isArray(schedules[schedule])) {
            var found = schedules[schedule].some(function (b) { return b.slot === pr.slot; });
            if (!found && isInt(pr.slot)) push(E, pp + '.slot', 'شمارهٔ زنگ در جدول «' + schedule + '» نیست.');
          }
          if (!isNonEmpty(pr.subject)) push(E, pp + '.subject', 'درس زنگ الزامی است.');
          else if (!subjectExists(pr.subject)) push(E, pp + '.subject', 'درس «' + pr.subject + '» در فهرست درس‌ها نیست.');
          if (pr.teacher != null && (!isStr(pr.teacher) || len(pr.teacher) > 60)) {
            push(E, pp + '.teacher', 'نام معلم حداکثر ۶۰ نویسه است.');
          }
        });
      });
    }

    var hwIds = {};
    if (cls.homework != null && !Array.isArray(cls.homework)) {
      push(E, 'homework', 'مشق‌ها باید آرایه باشند.');
    } else {
      (cls.homework || []).forEach(function (h, i) {
        var p = 'homework[' + i + ']';
        if (!isObj(h)) { push(E, p, 'مشق باید شیء باشد.'); return; }
        if (!isNonEmpty(h.id)) push(E, p + '.id', 'شناسهٔ مشق الزامی است.');
        else if (hwIds[h.id]) push(E, p + '.id', 'شناسهٔ مشق تکراری است: ' + h.id);
        else hwIds[h.id] = true;
        if (!isNonEmpty(h.subject) || !subjectExists(h.subject)) {
          push(E, p + '.subject', 'درس مشق در فهرست درس‌ها نیست.');
        }
        if (!isNonEmpty(h.title)) push(E, p + '.title', 'عنوان مشق الزامی است.');
        else if (len(h.title) > 120) push(E, p + '.title', 'عنوان مشق حداکثر ۱۲۰ نویسه است.');
        if (h.details != null && (!isStr(h.details) || len(h.details) > 1000)) {
          push(E, p + '.details', 'توضیحات مشق حداکثر ۱۰۰۰ نویسه است.');
        }
        if (!global.SADates.isValidISODate(h.assigned)) push(E, p + '.assigned', 'تاریخ تکلیف بدفرمت است.');
        if (!global.SADates.isValidISODate(h.due)) push(E, p + '.due', 'موعد مشق بدفرمت است.');
        if (global.SADates.isValidISODate(h.assigned) && global.SADates.isValidISODate(h.due) && h.due < h.assigned) {
          push(W, p + '.due', 'موعد مشق قبل از تاریخ تکلیف است.');
        }
      });
    }

    var exIds = {};
    if (cls.exams != null && !Array.isArray(cls.exams)) {
      push(E, 'exams', 'امتحان‌ها باید آرایه باشند.');
    } else {
      (cls.exams || []).forEach(function (x, i) {
        var p = 'exams[' + i + ']';
        if (!isObj(x)) { push(E, p, 'امتحان باید شیء باشد.'); return; }
        if (!isNonEmpty(x.id)) push(E, p + '.id', 'شناسهٔ امتحان الزامی است.');
        else if (exIds[x.id]) push(E, p + '.id', 'شناسهٔ امتحان تکراری است: ' + x.id);
        else exIds[x.id] = true;
        if (!isNonEmpty(x.subject) || !subjectExists(x.subject)) {
          push(E, p + '.subject', 'درس امتحان در فهرست درس‌ها نیست.');
        }
        if (!isNonEmpty(x.title)) push(E, p + '.title', 'عنوان امتحان الزامی است.');
        else if (len(x.title) > 120) push(E, p + '.title', 'عنوان امتحان حداکثر ۱۲۰ نویسه است.');
        if (!global.SADates.isValidISODate(x.date)) push(E, p + '.date', 'تاریخ امتحان بدفرمت است.');
        if (x.time != null && x.time !== '' && !global.SADates.isValidTime(x.time)) {
          push(E, p + '.time', 'ساعت امتحان بدفرمت است (HH:MM).');
        }
        if (x.topics != null && (!isStr(x.topics) || len(x.topics) > 500)) {
          push(E, p + '.topics', 'موضوعات امتحان حداکثر ۵۰۰ نویسه است.');
        }
      });
    }

    var anIds = {};
    if (cls.announcements != null && !Array.isArray(cls.announcements)) {
      push(E, 'announcements', 'اعلان‌ها باید آرایه باشند.');
    } else {
      (cls.announcements || []).forEach(function (a, i) {
        var p = 'announcements[' + i + ']';
        if (!isObj(a)) { push(E, p, 'اعلان باید شیء باشد.'); return; }
        if (!isNonEmpty(a.id)) push(E, p + '.id', 'شناسهٔ اعلان الزامی است.');
        else if (anIds[a.id]) push(E, p + '.id', 'شناسهٔ اعلان تکراری است: ' + a.id);
        else anIds[a.id] = true;
        if (!isNonEmpty(a.title)) push(E, p + '.title', 'عنوان اعلان الزامی است.');
        else if (len(a.title) > 120) push(E, p + '.title', 'عنوان اعلان حداکثر ۱۲۰ نویسه است.');
        if (a.body != null && (!isStr(a.body) || len(a.body) > 1000)) {
          push(E, p + '.body', 'متن اعلان حداکثر ۱۰۰۰ نویسه است.');
        }
        if (a.date != null && a.date !== '' && !global.SADates.isValidISODate(a.date)) {
          push(E, p + '.date', 'تاریخ اعلان بدفرمت است.');
        }
      });
    }

    validateResources(cls.resources, cfg, 'resources', E, W);

    return { ok: errors.length === 0, errors: errors, warnings: warnings };
  }

  function mergeResults(results) {
    var errors = [];
    var warnings = [];
    results.forEach(function (r) {
      (r.errors || []).forEach(function (e) { errors.push(e); });
      (r.warnings || []).forEach(function (w) { warnings.push(w); });
    });
    return { ok: errors.length === 0, errors: errors, warnings: warnings };
  }

  var api = {
    APP_SCHEMA_VERSION: APP_SCHEMA_VERSION,
    STATES: STATES,
    STATE_FA: STATE_FA,
    KINDS: KINDS,
    KIND_FA: KIND_FA,
    WEEKDAYS: WEEKDAYS,
    KNOWN_BLOCK_TYPES: KNOWN_BLOCK_TYPES,
    MAX_JSON_BYTES: MAX_JSON_BYTES,
    MAX_RESOURCE_GROUPS: MAX_RESOURCE_GROUPS,
    MAX_FILES_PER_GROUP: MAX_FILES_PER_GROUP,
    isObj: isObj,
    isNonEmpty: isNonEmpty,
    validHost: validHost,
    hostAllowed: hostAllowed,
    fileNameFromUrl: fileNameFromUrl,
    extOf: extOf,
    guessKind: guessKind,
    titleFromFilename: titleFromFilename,
    normalizeArchiveUrl: normalizeArchiveUrl,
    validateConfig: validateConfig,
    validateClass: validateClass,
    validateResources: validateResources,
    mergeResults: mergeResults
  };

  global.SAValidate = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : this);
