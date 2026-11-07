/* TrishTEAM Game · module dùng chung: tài khoản S-RETC (Firebase trishteam-17c2d), lưu game, bảng xếp hạng, hộp thư, cài lên máy.
   Dữ liệu chỉ nằm trong các collection hk_* đã có rule sẵn:
     hk_users/{uid}/saves/{game}-{slot}   lưu game (chỉ chính chủ)
     hk_rooms/{game}-{bảng}/p/{uid}        bảng xếp hạng / hồ sơ công khai (by == uid)
     hk_rooms/{game}-in-{uid}/ev/{id}      hộp thư: quà, lượt thích (by == người gửi) */
(function () {
  const CFG = { apiKey: 'AIzaSyBj3hf6kRsGf-_X_pLLJ2TpN_Br1x4b96s', authDomain: 'trishteam-17c2d.firebaseapp.com', projectId: 'trishteam-17c2d', storageBucket: 'trishteam-17c2d.firebasestorage.app', messagingSenderId: '487461805589', appId: '1:487461805589:web:576e851228487f253a781c' };
  const V = '10.14.1', B = `https://www.gstatic.com/firebasejs/${V}/`;
  let AU, FS, auth, fs, boot = null, user = null, game = 'game', title = 'Game';
  const subs = [], esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  const LS = { get(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }, set(k, v) { try { localStorage.setItem(k, v); return true; } catch (e) { return false; } }, del(k) { try { localStorage.removeItem(k); } catch (e) { } } };
  const offline = /^(file:|about:)/.test(location.protocol) || window.TT_OFFLINE;

  function start() {
    if (boot) return boot;
    if (offline) { boot = Promise.resolve(null); return boot; }
    boot = Promise.all([import(B + 'firebase-app.js'), import(B + 'firebase-auth.js'), import(B + 'firebase-firestore.js')]).then(([A, au, f]) => {
      AU = au; FS = f;
      const app = A.getApps().length ? A.getApp() : A.initializeApp(CFG);
      auth = AU.getAuth(app); fs = FS.getFirestore(app);
      AU.getRedirectResult(auth).catch(() => { });
      return new Promise(res => {
        let first = true;
        AU.onAuthStateChanged(auth, u => {
          user = u ? { uid: u.uid, name: (u.displayName || (u.email || '').split('@')[0] || 'Người chơi').slice(0, 24), email: u.email || '' } : null;
          chipRender();
          if (first) { first = false; res(user); } else subs.forEach(f => { try { f(user); } catch (e) { } });
        });
      });
    }).catch(e => { console.warn('TT: không tải được Firebase', e); return null; });
    return Promise.race([boot, new Promise(r => setTimeout(() => r(null), 9000))]);
  }

  /* ---------------- LƯU GAME ---------------- */
  const lkey = (slot, uid) => `tt-${game}-${slot}-${uid || 'khach'}`;
  const pend = {}; let flushT = null;
  function readLocal(slot, uid) { try { const s = LS.get(lkey(slot, uid)); return s ? JSON.parse(s) : null; } catch (e) { return null; } }
  async function load(slot) {
    await start();
    const loc = readLocal(slot, user && user.uid);
    if (!user) return loc;
    let cloud = null;
    try { const s = await FS.getDoc(FS.doc(fs, 'hk_users', user.uid, 'saves', `${game}-${slot}`)); if (s.exists()) cloud = JSON.parse(s.data().j); } catch (e) { console.warn('TT load', e); }
    let best = cloud && (!loc || (cloud.savedAt || 0) >= (loc.savedAt || 0)) ? cloud : loc;
    if (!best) { const g = readLocal(slot, null); if (g) { best = g; save(slot, g, true); } }
    return best;
  }
  function save(slot, data, now) {
    data.savedAt = Date.now();
    const j = JSON.stringify(data);
    LS.set(lkey(slot, user && user.uid), j);
    if (!user || !fs) return;
    pend[slot] = j;
    if (now) return flush();
    if (!flushT) flushT = setTimeout(flush, 20000);
  }
  async function flush() {
    clearTimeout(flushT); flushT = null; if (!user || !fs) return;
    for (const slot of Object.keys(pend)) {
      const j = pend[slot]; delete pend[slot];
      try { await FS.setDoc(FS.doc(fs, 'hk_users', user.uid, 'saves', `${game}-${slot}`), { j, at: Date.now(), v: 1 }); } catch (e) { console.warn('TT save', e); }
    }
  }
  addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') flush(); });
  addEventListener('pagehide', () => flush());

  /* ---------------- BẢNG XẾP HẠNG / HỒ SƠ CÔNG KHAI ---------------- */
  function board(name) {
    const col = () => FS.collection(fs, 'hk_rooms', `${game}-${name}`, 'p');
    return {
      async put(data) { await start(); if (!user || !fs) return false; try { await FS.setDoc(FS.doc(col(), user.uid), { ...JSON.parse(JSON.stringify(data)), by: user.uid, peer: user.uid, name: user.name, at: Date.now() }); return true; } catch (e) { console.warn('TT board', e); return false; } },
      async top(field, n) { await start(); if (!fs || !user) return []; try { const s = await FS.getDocs(FS.query(col(), FS.orderBy(field, 'desc'), FS.limit(n || 20))); return s.docs.map(d => ({ id: d.id, ...d.data() })); } catch (e) { console.warn('TT top', e); return []; } },
      async get(uid) { await start(); if (!fs || !user) return null; try { const s = await FS.getDoc(FS.doc(col(), uid)); return s.exists() ? { id: s.id, ...s.data() } : null; } catch (e) { return null; } }
    };
  }
  /* ---------------- HỘP THƯ ---------------- */
  const mail = {
    async send(to, data) { await start(); if (!user || !fs || !to || to === user.uid) return false; try { await FS.addDoc(FS.collection(fs, 'hk_rooms', `${game}-in-${to}`, 'ev'), { by: user.uid, peer: user.uid, name: user.name, to, t: Date.now(), data: JSON.parse(JSON.stringify(data || {})) }); return true; } catch (e) { console.warn('TT mail', e); return false; } },
    async inbox(since) { await start(); if (!user || !fs) return []; try { const s = await FS.getDocs(FS.query(FS.collection(fs, 'hk_rooms', `${game}-in-${user.uid}`, 'ev'), FS.where('t', '>', since || 0), FS.orderBy('t'), FS.limit(100))); return s.docs.map(d => d.data()); } catch (e) { console.warn('TT inbox', e); return []; } }
  };

  /* ---------------- GIAO DIỆN TÀI KHOẢN ---------------- */
  let chipEl = null, modal = null;
  const CSS = `.ttchip{display:inline-flex;align-items:center;gap:6px;font:600 13px/1.2 var(--tt-font,'Be Vietnam Pro',system-ui,sans-serif);border-radius:999px;padding:6px 12px;border:1px solid var(--tt-line,#c9a36a);background:var(--tt-chip,rgba(255,255,255,.85));color:var(--tt-ink,#3a2412);cursor:pointer;max-width:200px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
  .ttm{position:fixed;inset:0;z-index:999;display:grid;place-items:center;background:rgba(20,12,6,.55);padding:16px;font:500 14px/1.5 'Be Vietnam Pro',system-ui,sans-serif}
  .ttm[hidden]{display:none}
  .ttm .bx{width:min(380px,100%);display:grid;gap:10px;background:#fffaf0;color:#3a2412;border-radius:18px;padding:20px;box-shadow:0 24px 60px rgba(0,0,0,.35);border:2px solid #f0c27a}
  .ttm h2{margin:0;font:800 21px/1.2 'Be Vietnam Pro',system-ui,sans-serif;color:#b8441e}
  .ttm input{width:100%;box-sizing:border-box;border:1.5px solid #e6c896;border-radius:10px;padding:10px 12px;font:500 15px 'Be Vietnam Pro',system-ui,sans-serif;background:#fff;color:#3a2412}
  .ttm button{font:700 14px 'Be Vietnam Pro',system-ui,sans-serif;border-radius:10px;padding:10px 14px;border:0;background:linear-gradient(180deg,#ff8a3d,#e0531e);color:#fff;cursor:pointer}
  .ttm button.g{background:#f3e6cf;color:#5a3a1a}
  .ttm .row{display:flex;gap:8px;flex-wrap:wrap}
  .ttm .mut{color:#8a6a4a;font-size:12.5px;margin:0}
  .ttm .msg{min-height:1.2em;color:#c0392b;font-size:12.5px}
  .ttm a{color:#b8441e}`;
  function css() { if (document.getElementById('ttcss')) return; const s = document.createElement('style'); s.id = 'ttcss'; s.textContent = CSS; document.head.appendChild(s); }
  function chipRender() {
    if (!chipEl) return;
    chipEl.innerHTML = user ? `👤 <b style="font-weight:700">${esc(user.name)}</b>` : offline ? '👤 Chơi khách' : '🔑 Đăng nhập S-RETC';
    chipEl.title = user ? 'Tài khoản S-RETC · bấm để đăng xuất' : 'Đăng nhập để lưu theo tài khoản, chơi trên mọi máy';
  }
  function openLogin() {
    css();
    if (user) { if (confirm(`Đăng xuất tài khoản ${user.name}?`)) { flush().then(() => AU.signOut(auth)).then(() => location.reload()); } return; }
    if (offline) { alert('Bản chạy thử trên máy: chỉ lưu trong trình duyệt này.'); return; }
    if (!modal) {
      modal = document.createElement('div'); modal.className = 'ttm';
      modal.innerHTML = `<div class="bx"><h2>Tài khoản S-RETC</h2><p class="mut">Dùng chung tài khoản của website trishteam.io.vn và các ứng dụng S-RETC. Đăng nhập một lần là chơi được mọi game trong kho, tiến trình lưu theo tài khoản.</p>
      <button type="button" data-k="g">Đăng nhập bằng Google</button>
      <input type="email" autocomplete="email" placeholder="Email" data-k="e"><input type="password" autocomplete="current-password" placeholder="Mật khẩu" data-k="p">
      <div class="row"><button type="button" data-k="l">Đăng nhập</button><button type="button" class="g" data-k="f">Quên mật khẩu</button></div>
      <div class="msg"></div><p class="mut">Chưa có tài khoản? Đăng ký trong app S-RETC hoặc <a href="https://trishteam.io.vn/miniapp/" target="_blank" rel="noopener">S-RETC MiniApp</a>.</p>
      <button type="button" class="g" data-k="x">Chơi khách (chỉ lưu trên máy này)</button></div>`;
      document.body.appendChild(modal);
      const q = k => modal.querySelector(`[data-k="${k}"]`), msg = t => { modal.querySelector('.msg').textContent = t || ''; };
      const err = e => { const c = (e && e.code) || ''; msg(c.includes('wrong-password') || c.includes('invalid-credential') ? 'Sai email hoặc mật khẩu.' : c.includes('user-not-found') ? 'Không có tài khoản này.' : c.includes('too-many') ? 'Thử quá nhiều lần, đợi một lát.' : c.includes('network') ? 'Mất mạng, thử lại.' : 'Không đăng nhập được: ' + (c || e)); };
      q('g').onclick = async () => { await start(); msg('Đang mở Google…'); const p = new AU.GoogleAuthProvider(); try { await AU.signInWithPopup(auth, p); } catch (e) { if (String(e && e.code).includes('popup')) AU.signInWithRedirect(auth, p); else err(e); } };
      q('l').onclick = async () => { await start(); const e = q('e').value.trim(), p = q('p').value; if (!e || !p) { msg('Nhập email và mật khẩu.'); return; } msg('Đang đăng nhập…'); try { await AU.signInWithEmailAndPassword(auth, e, p); } catch (x) { err(x); } };
      q('f').onclick = async () => { await start(); const e = q('e').value.trim(); if (!e) { msg('Nhập email trước.'); return; } try { await AU.sendPasswordResetEmail(auth, e); msg('Đã gửi thư đặt lại mật khẩu.'); } catch (x) { err(x); } };
      q('x').onclick = () => { modal.hidden = true; };
      modal.addEventListener('click', e => { if (e.target === modal) modal.hidden = true; });
      modal.addEventListener('keydown', e => e.stopPropagation());
    }
    modal.hidden = false;
  }

  /* ---------------- CÀI LÊN MÁY ---------------- */
  let deferred = null;
  addEventListener('beforeinstallprompt', e => { e.preventDefault(); deferred = e; });
  const standalone = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
  async function install() {
    if (deferred) { deferred.prompt(); try { await deferred.userChoice; } catch (e) { } deferred = null; return; }
    const ua = navigator.userAgent, ios = /iPad|iPhone|iPod/.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
    alert(ios ? 'Trên iPhone: mở bằng Safari → bấm nút Chia sẻ → "Thêm vào MH chính".' : 'Trên Android: mở bằng Chrome → menu ⋮ → "Cài đặt ứng dụng". Trên máy tính: biểu tượng cài đặt ở cuối thanh địa chỉ Chrome/Edge.');
  }
  if ('serviceWorker' in navigator && location.protocol === 'https:') addEventListener('load', () => navigator.serviceWorker.register('sw.js').catch(() => { }));

  window.TT = {
    init(o) { game = o.game; title = o.title || title; css(); return start(); },
    get user() { return user; },
    onUser(f) { subs.push(f); },
    chip(el) { chipEl = el; el.classList.add('ttchip'); el.onclick = openLogin; chipRender(); },
    login: openLogin, load, save, flush, board, mail, install, standalone, esc,
    get canInstall() { return !standalone(); }
  };
})();
