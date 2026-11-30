/* ============================================================
   dates.js — تاریخ و زمان مشترک اپ و پنل
   همهٔ محاسبات «امروز/فردا» به وقت Asia/Tehran است.
   ES2017، بدون وابستگی، سازگار با file:// (اسکریپت کلاسیک)
   ============================================================ */
(function (global) {
  'use strict';

  var TZ = 'Asia/Tehran';
  var OFFSET = '+03:30'; // ایران از ۱۴۰۱ ساعت تابستانی ندارد
  var WEEKDAYS = ['sat', 'sun', 'mon', 'tue', 'wed', 'thu', 'fri'];
  var WEEKDAY_FA = {
    sat: 'شنبه', sun: 'یکشنبه', mon: 'دوشنبه', tue: 'سه‌شنبه',
    wed: 'چهارشنبه', thu: 'پنجشنبه', fri: 'جمعه'
  };
  var WEEKDAY_FROM_JS = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];
  var MONTHS_FA = ['فروردین', 'اردیبهشت', 'خرداد', 'تیر', 'مرداد', 'شهریور',
    'مهر', 'آبان', 'آذر', 'دی', 'بهمن', 'اسفند'];
  var FA_DIGITS = ['۰', '۱', '۲', '۳', '۴', '۵', '۶', '۷', '۸', '۹'];

  function pad2(n) { return (n < 10 ? '0' : '') + n; }

  function faDigits(s) {
    return String(s == null ? '' : s).replace(/[0-9]/g, function (d) {
      return FA_DIGITS[+d];
    });
  }

  function enDigits(s) {
    return String(s == null ? '' : s)
      .replace(/[۰-۹]/g, function (d) { return String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d)); })
      .replace(/[٠-٩]/g, function (d) { return String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)); });
  }

  /* ---------- تبدیل تقویم جلالی (الگوریتم jalaali-js، محلی) ---------- */
  function div(a, b) { return Math.trunc(a / b); }
  function mod(a, b) { return a - Math.trunc(a / b) * b; }

  function jalCal(jy) {
    var breaks = [-61, 9, 38, 199, 426, 686, 756, 818, 1111, 1181,
      1210, 1635, 2060, 2097, 2192, 2262, 2324, 2394, 2456, 3178];
    var bl = breaks.length;
    var gy = jy + 621;
    var leapJ = -14;
    var jp = breaks[0];
    var jm, jump, leap, n, i;

    if (jy < jp || jy >= breaks[bl - 1]) throw new Error('سال جلالی نامعتبر: ' + jy);

    for (i = 1; i < bl; i += 1) {
      jm = breaks[i];
      jump = jm - jp;
      if (jy < jm) break;
      leapJ = leapJ + div(jump, 33) * 8 + div(mod(jump, 33), 4);
      jp = jm;
    }
    n = jy - jp;
    leapJ = leapJ + div(n, 33) * 8 + div(mod(n, 33) + 3, 4);
    if (mod(jump, 33) === 4 && jump - n === 4) leapJ += 1;

    var leapG = div(gy, 4) - div((div(gy, 100) + 1) * 3, 4) - 150;
    var march = 20 + leapJ - leapG;

    if (jump - n < 6) n = n - jump + div(jump + 4, 33) * 33;
    leap = mod(mod(n + 1, 33) - 1, 4);
    if (leap === -1) leap = 4;

    return { leap: leap, gy: gy, march: march };
  }

  function g2d(gy, gm, gd) {
    var d = div((gy + div(gm - 8, 6) + 100100) * 1461, 4) +
      div(153 * mod(gm + 9, 12) + 2, 5) + gd - 34840408;
    d = d - div(div(gy + 100100 + div(gm - 8, 6), 100) * 3, 4) + 752;
    return d;
  }

  function d2g(jdn) {
    var j, i, gd, gm, gy;
    j = 4 * jdn + 139361631;
    j = j + div(div(4 * jdn + 183187720, 146097) * 3, 4) * 4 - 3908;
    i = div(mod(j, 1461), 4) * 5 + 308;
    gd = div(mod(i, 153), 5) + 1;
    gm = mod(div(i, 153), 12) + 1;
    gy = div(j, 1461) - 100100 + div(8 - gm, 6);
    return { gy: gy, gm: gm, gd: gd };
  }

  function j2d(jy, jm, jd) {
    var r = jalCal(jy);
    return g2d(r.gy, 3, r.march) + (jm - 1) * 31 - div(jm, 7) * (jm - 7) + jd - 1;
  }

  function d2j(jdn) {
    var gy = d2g(jdn).gy;
    var jy = gy - 621;
    var r = jalCal(jy);
    var jdn1f = g2d(gy, 3, r.march);
    var jd, jm, k;

    k = jdn - jdn1f;
    if (k >= 0) {
      if (k <= 185) {
        jm = 1 + div(k, 31);
        jd = mod(k, 31) + 1;
        return { jy: jy, jm: jm, jd: jd };
      }
      k -= 186;
    } else {
      jy -= 1;
      k += 179;
      if (r.leap === 1) k += 1;
    }
    jm = 7 + div(k, 30);
    jd = mod(k, 30) + 1;
    return { jy: jy, jm: jm, jd: jd };
  }

  function isLeapJalaaliYear(jy) { return jalCal(jy).leap === 0; }

  function jalaaliMonthLength(jy, jm) {
    if (jm <= 6) return 31;
    if (jm <= 11) return 30;
    return isLeapJalaaliYear(jy) ? 30 : 29;
  }

  function toJalaali(gy, gm, gd) { return d2j(g2d(gy, gm, gd)); }
  function toGregorian(jy, jm, jd) { return d2g(j2d(jy, jm, jd)); }

  /* ---------- اعتبارسنجی پایه ---------- */
  function isValidISODate(s) {
    if (typeof s !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
    var y = +s.slice(0, 4), m = +s.slice(5, 7), d = +s.slice(8, 10);
    if (m < 1 || m > 12 || d < 1 || d > 31) return false;
    var dt = new Date(Date.UTC(y, m - 1, d, 12));
    return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
  }

  function isValidTime(s) {
    if (typeof s !== 'string' || !/^\d{2}:\d{2}$/.test(s)) return false;
    var h = +s.slice(0, 2), mi = +s.slice(3, 5);
    return h >= 0 && h <= 23 && mi >= 0 && mi <= 59;
  }

  function isValidDateTime(s) {
    if (typeof s !== 'string') return false;
    return /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2})?(\+03:30|Z|[+-]\d{2}:\d{2})$/.test(s) &&
      !isNaN(new Date(s).getTime());
  }

  /* ---------- وقت تهران ---------- */
  var partsFmt = null;
  function tehranParts(date) {
    var d = date || new Date();
    try {
      if (!partsFmt) {
        partsFmt = new Intl.DateTimeFormat('en-GB', {
          timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit',
          hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false
        });
      }
      var p = {};
      partsFmt.formatToParts(d).forEach(function (x) { if (x.type !== 'literal') p[x.type] = x.value; });
      if (p.hour === '24') p.hour = '00';
      return {
        iso: p.year + '-' + p.month + '-' + p.day,
        time: p.hour + ':' + p.minute,
        seconds: p.second
      };
    } catch (e) {
      // پشتیبان ساده: آفست ثابت تهران
      var t = new Date(d.getTime() + 3.5 * 3600 * 1000);
      return {
        iso: t.getUTCFullYear() + '-' + pad2(t.getUTCMonth() + 1) + '-' + pad2(t.getUTCDate()),
        time: pad2(t.getUTCHours()) + ':' + pad2(t.getUTCMinutes()),
        seconds: pad2(t.getUTCSeconds())
      };
    }
  }

  function tehranDate(d) { return tehranParts(d).iso; }

  function tehranISOString(d) {
    var p = tehranParts(d);
    return p.iso + 'T' + p.time + ':' + (p.seconds || '00') + OFFSET;
  }

  /* ---------- عملیات تاریخ ---------- */
  function addDays(iso, n) {
    var d = new Date(iso + 'T12:00:00Z');
    d.setUTCDate(d.getUTCDate() + (n || 0));
    return d.toISOString().slice(0, 10);
  }

  function diffDays(a, b) {
    var da = new Date(a + 'T12:00:00Z').getTime();
    var db = new Date(b + 'T12:00:00Z').getTime();
    return Math.round((da - db) / 86400000);
  }

  function weekdayKey(iso) {
    return WEEKDAY_FROM_JS[new Date(iso + 'T12:00:00Z').getUTCDay()];
  }

  function weekdayFa(key) { return WEEKDAY_FA[key] || key; }

  /* ---------- شمسی ---------- */
  function isoToJalali(iso) {
    if (!isValidISODate(iso)) return null;
    return toJalaali(+iso.slice(0, 4), +iso.slice(5, 7), +iso.slice(8, 10));
  }

  function formatJalali(iso, opts) {
    var j = isoToJalali(iso);
    if (!j) return '';
    var s = faDigits(j.jd) + ' ' + MONTHS_FA[j.jm - 1] + ' ' + faDigits(j.jy);
    if (opts && opts.weekday) s = weekdayFa(weekdayKey(iso)) + '، ' + s;
    return s;
  }

  function formatJalaliNumeric(iso) {
    var j = isoToJalali(iso);
    if (!j) return '';
    return faDigits(j.jy) + '/' + faDigits(pad2(j.jm)) + '/' + faDigits(pad2(j.jd));
  }

  function isoToJalaliInput(iso) {
    var j = isoToJalali(iso);
    if (!j) return '';
    return j.jy + '/' + pad2(j.jm) + '/' + pad2(j.jd);
  }

  function parseJalali(input) {
    if (!input) return null;
    var s = enDigits(String(input)).trim()
      .replace(/[\/\-\.]/g, '/')
      .replace(/\s+/g, '');
    var m = /^(\d{4})\/(\d{1,2})\/(\d{1,2})$/.exec(s);
    if (!m) return null;
    var jy = +m[1], jm = +m[2], jd = +m[3];
    if (jy < 1300 || jy > 1500) return null;
    if (jm < 1 || jm > 12) return null;
    if (jd < 1 || jd > jalaaliMonthLength(jy, jm)) return null;
    var g = toGregorian(jy, jm, jd);
    return g.gy + '-' + pad2(g.gm) + '-' + pad2(g.gd);
  }

  function formatJalaliDateTime(value) {
    var d = value instanceof Date ? value : new Date(value);
    if (isNaN(d.getTime())) return '';
    var p = tehranParts(d);
    return formatJalali(p.iso) + '، ساعت ' + faDigits(p.time);
  }

  function formatJalaliFromTimestamp(ts) {
    if (!ts) return '';
    return formatJalaliDateTime(new Date(ts));
  }

  /* ---------- متن نسبی ---------- */
  function relativeDayText(iso, today) {
    var n = diffDays(iso, today || tehranDate());
    if (n === 0) return 'امروز';
    if (n === 1) return 'فردا';
    if (n === 2) return 'پس‌فردا';
    if (n === -1) return 'دیروز';
    if (n > 0) return faDigits(n) + ' روز مانده';
    return faDigits(-n) + ' روز گذشته';
  }

  function timeRange(start, end) {
    return faDigits(start) + ' تا ' + faDigits(end);
  }

  var api = {
    TZ: TZ,
    OFFSET: OFFSET,
    WEEKDAYS: WEEKDAYS,
    WEEKDAY_FA: WEEKDAY_FA,
    MONTHS_FA: MONTHS_FA,
    faDigits: faDigits,
    enDigits: enDigits,
    pad2: pad2,
    isValidISODate: isValidISODate,
    isValidTime: isValidTime,
    isValidDateTime: isValidDateTime,
    tehranParts: tehranParts,
    tehranDate: tehranDate,
    tehranISOString: tehranISOString,
    addDays: addDays,
    diffDays: diffDays,
    weekdayKey: weekdayKey,
    weekdayFa: weekdayFa,
    isoToJalali: isoToJalali,
    toJalaali: toJalaali,
    toGregorian: toGregorian,
    isLeapJalaaliYear: isLeapJalaaliYear,
    jalaaliMonthLength: jalaaliMonthLength,
    formatJalali: formatJalali,
    formatJalaliNumeric: formatJalaliNumeric,
    isoToJalaliInput: isoToJalaliInput,
    parseJalali: parseJalali,
    formatJalaliDateTime: formatJalaliDateTime,
    formatJalaliFromTimestamp: formatJalaliFromTimestamp,
    relativeDayText: relativeDayText,
    timeRange: timeRange
  };

  global.SADates = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : this);
