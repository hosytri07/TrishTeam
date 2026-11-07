/* bản cũ đặt service worker ở gốc; trang kho game không dùng nữa nên tự gỡ */
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', e => { e.waitUntil(self.registration.unregister()); });
