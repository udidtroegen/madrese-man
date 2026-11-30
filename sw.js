/* ============================================================
   sw.js — Service Worker شِل اپ
   قاعده: هر بار هر فایل شِل تغییر کرد، SHELL_VERSION را +۱ کنید.
   data/* هرگز در Service Worker لمس نمی‌شود.
   ============================================================ */
'use strict';

var SHELL_VERSION = 2;
var CACHE = 'shell-' + SHELL_VERSION;
var LIB_CACHE = 'lib-v1';

var SHELL = [
  './',
  'index.html',
  'offline.html',
  'install.html',
  'app.css',
  'app.js',
  'core/dates.js',
  'core/validate.js',
  'core/blocks.js',
  'manifest.webmanifest',
  'fonts/vazirmatn-regular.woff2',
  'fonts/vazirmatn-bold.woff2',
  'icons/icon.svg',
  'icons/icon-192.png',
  'icons/icon-512.png',
  'icons/icon-maskable-512.png'
];

self.addEventListener('install', function (event) {
  event.waitUntil(
    caches.open(CACHE).then(function (cache) {
      // cache:'reload' باعث می‌شود بعد از تغییر SHELL_VERSION، نسخهٔ تازه از
      // شبکه گرفته شود و کش HTTP مرورگر نسخهٔ قدیمی را برنگرداند.
      var requests = SHELL.map(function (url) {
        return new Request(url, { cache: 'reload' });
      });
      return cache.addAll(requests);
    })
  );
});

self.addEventListener('activate', function (event) {
  event.waitUntil(
    caches.keys().then(function (keys) {
      return Promise.all(keys.map(function (key) {
        if (key.indexOf('shell-') === 0 && key !== CACHE) return caches.delete(key);
        return null;
      }));
    }).then(function () {
      return self.clients.claim();
    })
  );
});

self.addEventListener('fetch', function (event) {
  var request = event.request;
  if (request.method !== 'GET') return;

  var url;
  try { url = new URL(request.url); } catch (e) { return; }

  if (url.origin !== self.location.origin) return; // archive.org و مانند آن: شبکهٔ مستقیم
  if (url.pathname.indexOf('/data/') >= 0) return; // داده فقط در اپ مدیریت می‌شود

  // PDF.js و کتابخانه‌های حجیم: فقط وقتی لازم شد، در کش جدا
  if (url.pathname.indexOf('/lib/') >= 0) {
    event.respondWith(
      caches.open(LIB_CACHE).then(function (cache) {
        return cache.match(request).then(function (cached) {
          if (cached) return cached;
          return fetch(request).then(function (response) {
            if (response && response.ok) cache.put(request, response.clone());
            return response;
          });
        });
      })
    );
    return;
  }

  event.respondWith(
    caches.match(request, { ignoreSearch: true }).then(function (cached) {
      if (cached) return cached;
      return fetch(request).then(function (response) {
        return response;
      }).catch(function () {
        if (request.mode === 'navigate') {
          return caches.match('index.html');
        }
        return Response.error();
      });
    })
  );
});
