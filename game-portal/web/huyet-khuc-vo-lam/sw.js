/* Tên cũ Huyết Khúc Võ Lâm: game đã chuyển sang /dai-viet-su-ky/. Service worker cũ tự gỡ và xóa bộ nhớ đệm. */
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', e => { e.waitUntil(caches.keys().then(ks => Promise.all(ks.map(k => caches.delete(k)))).then(() => self.registration.unregister()).then(() => self.clients.matchAll()).then(cs => cs.forEach(c => c.navigate('../dai-viet-su-ky/').catch(() => { })))); });
