/**
 * TrishFinance — Phase 23.1.B App entry.
 *
 * AppGate: AuthProvider → check loading + firebaseUser → LoginScreen hoặc MainShell.
 * MainShell: sidebar 3 module (Nhà trọ / Tài chính / Bán hàng) + header + content.
 *
 * Database: localStorage `trishfinance_db` chứa toàn bộ FinanceDb. Sync Firestore
 * /finance_database/{uid} qua Settings modal (sẽ làm ở Phase 23.5).
 *
 * Mỗi user có database riêng — multi-tenant.
 *
 * 20-10 (v1.1.0) — thẻ TÀI KHOẢN: kho mật khẩu TrishAccount chuyển từ S-RETC Builder sang đây (chỉ bản desktop),
 * xem modules/taikhoan/TaiKhoanModule.tsx. Thẻ được giữ sống khi sang phân hệ khác để kho không bị khoá vì đổi thẻ.
 */

import { Component, Fragment, lazy, Suspense, useEffect, useMemo, useRef, useState, type ComponentType, type ErrorInfo, type ReactNode } from 'react';
import { getAppVersion, isTauri, openUrl } from './lib/platform';
import { AuthProvider, useAuth } from '@trishteam/auth/react';
import { getFirebaseDb } from '@trishteam/auth';
import { Building2, Wallet, ShoppingCart, LogOut, Sun, Moon, Settings as SettingsIcon, Shield, ExternalLink, Bell, Trophy, Package, Printer, Home, Mic, Sparkles, Coffee, Dumbbell, CreditCard, Briefcase, KeyRound, PanelLeftClose, PanelLeftOpen, Eye, EyeOff, SlidersHorizontal, Check, TriangleAlert, RotateCcw, RefreshCw, Hotel } from 'lucide-react';
import { LoginScreen } from '@trishteam/auth/react';
import { pullFinanceFromCloud, scheduleFinancePush, localDataOwnedBy } from './lib/cloud-sync';
import { DialogProvider } from './components/DialogProvider';
import { InstallPWA } from './components/InstallPWA';
import { UpdateButton } from './components/UpdateButton';
import { useFinanceDb, reloadFinanceDb, readFinanceDb, dateVN, daysUntil, money, today } from './state';
import { gymExpiring, loadGymMembers } from './lib/gym-remind';
import { LOAI_HINH, cauHinh, vietGio, viecKhachSan } from './lib/khachsan';
import { LEDGER_CATEGORY_LABEL } from './types';
// Phase 46.4 — AppShellSidebar đồng bộ với TrishAdmin
import { AppShellSidebar } from '@trishteam/design-system';

/**
 * 01-11 (1.4.0, anh Trí: "TrishFinance load rất lâu?") — MỖI PHÂN HỆ TẢI RIÊNG (React.lazy):
 * trước đây cả 13 phân hệ + recharts nằm chung một tệp JS ~1,67 MB phải tải + dịch hết mới vẽ được khung app.
 * Giờ khung app (menu, thanh trên) vẽ ngay; phân hệ đang mở tải song song lúc đăng nhập (preloadModule), phân hệ khác
 * tải khi bấm / rê chuột vào menu. Cài đặt app cũng tải khi mở.
 */
type LazyMod = () => Promise<{ default: ComponentType<any> }>;
const MODULE_LOADERS: Partial<Record<string, LazyMod>> = {
  dashboard: () => import('./modules/dashboard/DashboardModule').then((m) => ({ default: m.DashboardModule })),
  nhatro: () => import('./modules/nhatro/NhaTroModule').then((m) => ({ default: m.NhaTroModule })),
  // 01-11 (vòng 36) — Khách sạn · Nhà nghỉ · Homestay
  khachsan: () => import('./modules/khachsan/KhachSanModule').then((m) => ({ default: m.KhachSanModule })),
  taichinh: () => import('./modules/taichinh/TaiChinhModule').then((m) => ({ default: m.TaiChinhModule })),
  congtac: () => import('./modules/congtac/CongTacModule').then((m) => ({ default: m.CongTacModule })),
  banhang: () => import('./modules/banhang/BanHangModule').then((m) => ({ default: m.BanHangModule })),
  santhethao: () => import('./modules/santhethao/SanTheThaoModule').then((m) => ({ default: m.SanTheThaoModule })),
  khodientu: () => import('./modules/khodientu/KhoDienTuModule').then((m) => ({ default: m.KhoDienTuModule })),
  photocopy: () => import('./modules/photocopy/PhotocopyModule').then((m) => ({ default: m.PhotocopyModule })),
  karaoke: () => import('./modules/karaoke/KaraokeModule').then((m) => ({ default: m.KaraokeModule })),
  spa: () => import('./modules/spa/SpaModule').then((m) => ({ default: m.SpaModule })),
  cafe: () => import('./modules/cafe/CafeModule').then((m) => ({ default: m.CafeModule })),
  gym: () => import('./modules/gym/GymModule').then((m) => ({ default: m.GymModule })),
  bank: () => import('./modules/bank/BankImporter').then((m) => ({ default: m.BankImporter })),
};
const LAZY_MODULES: Record<string, ComponentType<any>> = Object.fromEntries(
  Object.entries(MODULE_LOADERS).map(([k, f]) => [k, lazy(f!)]),
);
/** Tải trước mã của một phân hệ (import() được trình duyệt nhớ — lần vẽ sau dùng lại, không tải hai lần). */
export function preloadModule(id: string): void {
  try { void MODULE_LOADERS[id]?.().catch(() => undefined); } catch { /* ignore */ }
}
// Phân hệ mở lần trước: bắt đầu tải ngay khi app khởi động, song song với bước đăng nhập / kéo mây.
try { preloadModule(localStorage.getItem('trishfinance:active_module') || 'dashboard'); } catch { /* ignore */ }

const SettingsModal = lazy(() => import('./pages/SettingsModal').then((m) => ({ default: m.SettingsModal })));
// 20-10 — thẻ Tài khoản tải riêng (chỉ desktop dùng) → bản web/PWA không kéo code kho mật khẩu.
const TaiKhoanModule = lazy(() => import('./modules/taikhoan/TaiKhoanModule').then((m) => ({ default: m.TaiKhoanModule })));
// 02-11 — bản trong S-RETC MiniApp: ĐỦ mọi phân hệ như app máy tính (kinh doanh, tài chính cá nhân, công trình…), chỉ
// TINH CHỈNH cho màn hình điện thoại (chữ / nút nhỏ lại, không trượt ngang) — mini/mobile.css, áp khi <html> có lớp tf-mini.
// (Bản 01-11 thay bằng giao diện rút gọn 3 màn — anh Trí: "gọn quá" → bỏ, mã cũ chuyển vào _to_delete.)
if (__MINIAPP__ && typeof document !== 'undefined') document.documentElement.classList.add('tf-mini');

/** Khung chờ khi phân hệ đang tải (vài trăm ms lần đầu). */
function ModuleLoading({ label }: { label: string }): JSX.Element {
  return (
    <div className="fin-skel" aria-busy="true" aria-label={`Đang mở ${label}`}>
      <div className="fin-skel-row">{[0, 1, 2, 3].map((i) => <span key={i} />)}</div>
      <div className="fin-skel-block" />
      <div className="fin-skel-note">Đang mở {label}…</div>
    </div>
  );
}

// Phase 40.5 — Thêm 3 module mới: santhethao / khodientu / photocopy
// Phase 40.11 — Dashboard tổng hợp. Phase 40.12 — 4 module ngành mới.
// Phase 40.13 — Bank CSV import.
export type ModuleId =
  | 'dashboard'
  | 'taichinh'
  | 'congtac'
  | 'nhatro'
  | 'khachsan'
  | 'banhang'
  | 'santhethao'
  | 'khodientu'
  | 'photocopy'
  | 'karaoke'
  | 'spa'
  | 'cafe'
  | 'gym'
  | 'bank'
  | 'taikhoan';

interface ModuleDef { id: ModuleId; group: 'canhan' | 'kinhdoanh'; icon: any; label: string; sub: string }

/**
 * 20-10 — một phân hệ lỗi khi vẽ (vd thiếu dữ liệu cũ) không còn làm TRẮNG cả app: báo lỗi trong khung,
 * các phân hệ khác + menu vẫn dùng được; "Thử lại" vẽ lại phân hệ đó.
 */
class ModuleBoundary extends Component<{ name: string; children: ReactNode }, { err: Error | null }> {
  state: { err: Error | null } = { err: null };
  static getDerivedStateFromError(err: Error): { err: Error } { return { err }; }
  componentDidCatch(err: Error, info: ErrorInfo): void { console.error('[trishfinance] module crash', this.props.name, err, info.componentStack); }
  render(): ReactNode {
    if (!this.state.err) return this.props.children;
    return (
      <div className="card fin-crash">
        <TriangleAlert style={{ width: 28, height: 28, color: '#f59e0b' }} />
        <div style={{ minWidth: 0 }}>
          <h3>Phân hệ “{this.props.name}” gặp lỗi khi hiển thị</h3>
          <p>Dữ liệu không bị ảnh hưởng. Bấm “Thử lại”; nếu vẫn lỗi, gửi dòng dưới cho admin.</p>
          <code>{String(this.state.err?.message || this.state.err)}</code>
          <div><button type="button" className="btn-secondary" onClick={() => this.setState({ err: null })}><RotateCcw className="h-4 w-4" /> Thử lại</button></div>
        </div>
      </div>
    );
  }
}

export default function App(): JSX.Element {
  return (
    <div className="ts-app fin-app">
      <AuthProvider>
        <DialogProvider>
          <AppGate />
        </DialogProvider>
      </AuthProvider>
    </div>
  );
}

/** Giao diện mặc định khi chưa chọn: bản trong S-RETC MiniApp theo sáng / tối của điện thoại (như MiniApp); bản khác: sáng. */
function themeMacDinh(): 'light' | 'dark' {
  if (!__MINIAPP__) return 'light';
  try { return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'; } catch { return 'light'; }
}

// Phase 78.13.16 — TrishFinance ecosystem app: role=user|admin auto-access.
// Trial / chưa login bị block. Bỏ kiểm tra `finance_user` flag legacy
// (Phase 23.10) vì sau consolidation TrishFinance là 1 trong 4 app chính.
/** 01-11 — quyền dùng app đã xác nhận lần trước trên máy này (theo uid) → vào ngay, không chờ tải hồ sơ từ mây. */
// 01-11 — bản trong S-RETC MiniApp (build:miniapp) dùng khoá nhớ riêng vì điều kiện quyền khác (xem AppGate).
const ROLE_KEY = __MINIAPP__ ? 'trishfinance:miniapp_ok:' : 'trishfinance:role_ok:';
/** Đang chạy trong khung của S-RETC MiniApp (thẻ Tài chính). */
const IN_MINIAPP_FRAME = __MINIAPP__ && typeof window !== 'undefined' && window.self !== window.top;
function roleOkCached(uid: string): boolean { try { return localStorage.getItem(ROLE_KEY + uid) === '1'; } catch { return false; } }
function setRoleOkCached(uid: string, ok: boolean): void {
  try { if (ok) localStorage.setItem(ROLE_KEY + uid, '1'); else localStorage.removeItem(ROLE_KEY + uid); } catch { /* ignore */ }
}

function AppGate(): JSX.Element {
  const { firebaseUser, profile, loading, profileError } = useAuth();
  const uid = firebaseUser?.uid ?? '';
  const role = (profile as any)?.role;
  // Phase 78.13.16 — role=user hoặc admin → access. Legacy finance_user flag vẫn honor cho backward compat.
  // 01-11 — bản trong S-RETC MiniApp: phải được quản trị DUYỆT RIÊNG (cờ finance_user — chỉ quản trị ghi được), role
  // 'user' thôi chưa đủ. Duyệt ở S-RETC › Quản trị › Người dùng; người dùng gửi yêu cầu ở thẻ Tài chính của MiniApp.
  const allowed = __MINIAPP__
    ? role === 'admin' || (profile as any)?.finance_user === true
    : role === 'admin' || role === 'user' || (profile as any)?.finance_user === true;
  // Nhớ kết quả khi hồ sơ tải được thật (không phải hồ sơ tạm do mất mạng) — bị thu quyền thì xoá nhớ.
  useEffect(() => {
    if (!uid || loading || !profile || profileError) return;
    setRoleOkCached(uid, allowed);
  }, [uid, loading, profile, profileError, allowed]);

  if (!firebaseUser) {
    if (loading) {
      return (
        <div className="min-h-screen flex items-center justify-center" style={{ background: 'var(--color-surface-bg)', color: 'var(--color-text-muted)', fontSize: 13 }}>
          Đang kết nối...
        </div>
      );
    }
    return <LoginScreen appName="TrishFinance" appShellId="finance" tagline="Quản lý nhà trọ · Khách sạn · Tài chính cá nhân · Bán hàng" />;
  }
  const cachedOk = roleOkCached(uid);
  // 01-11 — trước: luôn chờ đọc hồ sơ (Firestore) xong mới vào; mạng chậm / mất mạng là đứng màn "Đang kết nối" tới ~10 s
  // rồi còn bị chặn vì hồ sơ tạm là 'trial'. Giờ: máy này từng xác nhận quyền → vào ngay; hồ sơ tải xong vẫn kiểm tra lại.
  if (loading) {
    if (cachedOk) return <SyncGate />;
    return (
      <div className="min-h-screen flex items-center justify-center" style={{ background: 'var(--color-surface-bg)', color: 'var(--color-text-muted)', fontSize: 13 }}>
        Đang kết nối...
      </div>
    );
  }
  if (allowed) return <SyncGate />;
  if (profileError && cachedOk) return <SyncGate />; // mất mạng: hồ sơ tạm 'trial' nhưng quyền đã xác nhận trước đó
  return <NoPermissionBlocked />;
}

/**
 * 02-09 — Kéo dữ liệu mây sau đăng nhập.
 * 01-11 (1.4.0) — máy này đã có dữ liệu của ĐÚNG tài khoản đang đăng nhập → vẽ app NGAY với dữ liệu trên máy, kéo mây chạy nền;
 * kéo xong có thay đổi thì nạp lại kho dùng chung (mọi màn đang mở cập nhật theo) rồi đẩy nốt các sửa đổi gõ trong lúc chờ.
 * Máy mới / vừa đổi tài khoản (dữ liệu trên máy không phải của người này) → vẫn chờ kéo xong (tối đa 8 s) như cũ,
 * không để lộ dữ liệu người trước hay hiện kho rỗng rồi nhảy.
 */
function SyncGate(): JSX.Element {
  const { firebaseUser } = useAuth();
  const uid = firebaseUser?.uid ?? '';
  const [ready, setReady] = useState(() => !!uid && localDataOwnedBy(uid));
  const [syncing, setSyncing] = useState(true);
  useEffect(() => {
    let alive = true;
    const timeout = setTimeout(() => { if (alive) setReady(true); }, 8000);
    pullFinanceFromCloud()
      // 20-10 — kéo xong (kể cả khi đã quá 8 s và app đã mở) → nạp lại kho dùng chung, không để bản cũ ghi đè.
      .then((changed) => {
        if (!changed) return;
        reloadFinanceDb();
        // kéo xong huỷ lượt đẩy đang chờ → đẩy lại các phần máy này vừa sửa (phần không đổi so với mây tự bỏ qua)
        scheduleFinancePush(readFinanceDb());
      })
      .catch(() => undefined)
      .finally(() => { clearTimeout(timeout); if (alive) { setReady(true); setSyncing(false); } });
    return () => { alive = false; clearTimeout(timeout); };
  }, []);
  if (!ready) {
    return (
      <div className="min-h-screen flex items-center justify-center" style={{ background: 'var(--color-surface-bg)', color: 'var(--color-text-muted)', fontSize: 13 }}>
        ☁️ Đang đồng bộ dữ liệu...
      </div>
    );
  }
  return <MainShell syncing={syncing} />;
}

function NoPermissionBlocked(): JSX.Element {
  const { profile, firebaseUser, signOut } = useAuth();
  const role = (profile as any)?.role;
  return (
    <div className="min-h-screen flex items-center justify-center p-6" style={{ background: 'var(--color-surface-bg)' }}>
      <div className="card" style={{ maxWidth: 480, width: '100%', textAlign: 'center' }}>
        <div style={{ width: 72, height: 72, margin: '0 auto', borderRadius: 16, background: 'rgba(239,68,68,0.15)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
          <Shield style={{ width: 32, height: 32, color: '#ef4444' }} />
        </div>
        <h1 style={{ fontSize: 20, fontWeight: 600, marginTop: 16, color: 'var(--color-text-primary)' }}>Cần quyền truy cập</h1>
        {__MINIAPP__ ? (
          <p style={{ fontSize: 13, color: 'var(--color-text-muted)', marginTop: 8, lineHeight: 1.6 }}>
            Tài chính trong <b>S-RETC MiniApp</b> cần <b>quản trị duyệt</b> cho từng tài khoản.<br />
            Mở MiniApp → thẻ <b>Tài chính</b> → <b>Gửi yêu cầu</b>; duyệt xong là dùng được.
          </p>
        ) : (
          <p style={{ fontSize: 13, color: 'var(--color-text-muted)', marginTop: 8, lineHeight: 1.6 }}>
            TrishFinance là app riêng — không thuộc hệ sinh thái TrishTEAM.<br />
            Chỉ tài khoản được <b>admin cấp quyền TrishFinance</b> mới sử dụng được.<br />
            Liên hệ admin để được cấp quyền.
          </p>
        )}
        <div style={{ marginTop: 16, padding: 12, borderRadius: 10, background: 'var(--color-surface-row)', textAlign: 'left' }}>
          <div style={{ fontSize: 11, color: 'var(--color-text-muted)', textTransform: 'uppercase', letterSpacing: 0.04, fontWeight: 600 }}>Tài khoản hiện tại</div>
          <div style={{ fontSize: 13, color: 'var(--color-text-primary)', fontWeight: 600, marginTop: 4 }}>{(profile as any)?.display_name || firebaseUser?.email}</div>
          <div style={{ fontSize: 12, color: 'var(--color-text-muted)' }}>Email: {firebaseUser?.email}</div>
          <div style={{ fontSize: 12, color: 'var(--color-text-muted)' }}>Role: <b>{role || 'trial'}</b> · TrishFinance: <b style={{ color: '#ef4444' }}>chưa được cấp</b></div>
        </div>
        <div className="flex gap-2 mt-4">
          {__MINIAPP__ ? (
            <a className="btn-primary" style={{ flex: 1, justifyContent: 'center', textDecoration: 'none' }} href="/miniapp?tab=finance" target={IN_MINIAPP_FRAME ? '_top' : undefined}>
              <ExternalLink className="h-4 w-4" /> Mở S-RETC MiniApp
            </a>
          ) : (
            <button className="btn-primary" style={{ flex: 1, justifyContent: 'center' }} onClick={() => void openUrl('https://trishteam.io.vn/contact')}>
              <ExternalLink className="h-4 w-4" /> Liên hệ admin
            </button>
          )}
          <button className="btn-secondary" onClick={() => void signOut()}>
            <LogOut className="h-4 w-4" /> Đăng xuất
          </button>
        </div>
      </div>
    </div>
  );
}

function MainShell({ syncing = false }: { syncing?: boolean }): JSX.Element {
  const { profile, firebaseUser, signOut } = useAuth();
  const finance = useFinanceDb();
  const [active, setActive] = useState<ModuleId>(() => {
    try {
      const m = (localStorage.getItem('trishfinance:active_module') as ModuleId) || 'dashboard';
      return m === 'taikhoan' && !isTauri() ? 'dashboard' : m; // 20-10: thẻ Tài khoản chỉ có trên desktop
    } catch { return 'dashboard'; }
  });
  // 20-10 — thẻ Tài khoản: dựng lần đầu khi mở, sau đó giữ sống (ẩn) để kho không khoá vì đổi phân hệ.
  const [taiKhoanMounted, setTaiKhoanMounted] = useState(active === 'taikhoan');
  useEffect(() => { if (active === 'taikhoan') setTaiKhoanMounted(true); }, [active]);
  const [theme, setTheme] = useState<'light' | 'dark'>(() => {
    try { return (localStorage.getItem('trishfinance_theme') as 'light' | 'dark') || themeMacDinh(); } catch { return themeMacDinh(); }
  });
  const [appVersion, setAppVersion] = useState('1.0.0');
  const [showSettings, setShowSettings] = useState(false);
  const [showNotifs, setShowNotifs] = useState(false);
  // Phase 27.1.C — Mobile sidebar toggle (chỉ active trên ≤768px qua CSS)
  const [sidebarOpen, setSidebarOpen] = useState(false);
  useEffect(() => {
    document.body.setAttribute('data-sidebar-open', sidebarOpen ? 'true' : 'false');
    return () => { document.body.removeAttribute('data-sidebar-open'); };
  }, [sidebarOpen]);
  // 20-10 — phân hệ ẩn khỏi menu + menu thu gọn (nhớ theo máy)
  const [hidden, setHidden] = useState<ModuleId[]>(() => {
    try { const v = JSON.parse(localStorage.getItem('trishfinance:hidden_modules') || '[]'); return Array.isArray(v) ? v : []; } catch { return []; }
  });
  useEffect(() => { try { localStorage.setItem('trishfinance:hidden_modules', JSON.stringify(hidden)); } catch { /* ignore */ } }, [hidden]);
  const [editNav, setEditNav] = useState(false);
  const [rail, setRail] = useState<boolean>(() => { try { return localStorage.getItem('trishfinance:nav_rail') === '1'; } catch { return false; } });
  useEffect(() => {
    document.documentElement.toggleAttribute('data-fin-rail', rail);
    try { localStorage.setItem('trishfinance:nav_rail', rail ? '1' : '0'); } catch { /* ignore */ }
  }, [rail]);

  // 31-10 (1.4.0) — kho Gym nằm riêng (localStorage) → tính lại thông báo mỗi phút + khi đổi phân hệ
  const [notifTick, setNotifTick] = useState(0);
  useEffect(() => { const t = setInterval(() => setNotifTick((x) => x + 1), 60_000); return () => clearInterval(t); }, []);
  // Notifications: hóa đơn quá hạn / sắp đến hạn + tồn kho thấp + mượn quá hạn
  const notifications = useMemo(() => {
    const out: Array<{ id: string; severity: 'high' | 'med' | 'low'; title: string; sub: string; module: ModuleId; }> = [];
    const tdy = today();
    // Hóa đơn nhà trọ quá hạn / sắp đến hạn
    for (const h of finance.db.hoaDons) {
      if (h.status === 'da_tt') continue;
      const days = daysUntil(h.hanTT);
      const phong = finance.db.phongs.find(p => p.id === h.phongId);
      if (days < 0) {
        out.push({ id: 'hd-' + h.id, severity: 'high', title: `Hóa đơn ${phong?.code || '?'} quá hạn ${Math.abs(days)} ngày`, sub: `${money(h.total)} · Hạn: ${dateVN(h.hanTT)}`, module: 'nhatro' });
      } else if (days <= 3) {
        out.push({ id: 'hd-' + h.id, severity: 'med', title: `HĐ ${phong?.code || '?'} sắp đến hạn (${days} ngày)`, sub: `${money(h.total)} · Hạn: ${dateVN(h.hanTT)}`, module: 'nhatro' });
      }
    }
    // 31-10 (anh Trí: "tự động các kinh doanh") — hợp đồng sắp / đã hết hạn + phòng đang thuê chưa lập hoá đơn tháng này
    for (const hd of finance.db.hopDongs ?? []) {
      if (hd.status !== 'dang_hd' || !hd.endDate) continue;
      const days = daysUntil(hd.endDate);
      if (days > 30) continue;
      const phong = finance.db.phongs.find(p => p.id === hd.phongId);
      out.push({ id: 'hdg-' + hd.id, severity: days < 0 ? 'high' : 'med', title: days < 0 ? `Hợp đồng ${phong?.code || '?'} đã hết hạn ${Math.abs(days)} ngày` : `Hợp đồng ${phong?.code || '?'} hết hạn sau ${days} ngày`, sub: `Gia hạn hoặc kết thúc · ${dateVN(hd.endDate)}`, module: 'nhatro' });
    }
    {
      const now = new Date(); const th = now.getMonth() + 1, nm = now.getFullYear();
      if (now.getDate() >= 3) {
        const thue = finance.db.phongs.filter(p => p.status === 'dang_thue');
        const chua = thue.filter(p => !finance.db.hoaDons.some(h => h.phongId === p.id && h.thang === th && h.nam === nm));
        if (chua.length) out.push({ id: `hdthang-${nm}-${th}`, severity: 'med', title: `${chua.length} phòng chưa lập hoá đơn tháng ${th}`, sub: `${chua.slice(0, 4).map(p => p.code).join(', ')}${chua.length > 4 ? '…' : ''} · Nhà trọ → Hoá đơn → Lập hàng loạt`, module: 'nhatro' });
      }
    }
    // 01-11 (1.4.0) — phòng đặt cọc giữ chỗ tới ngày hẹn vào ở (≤ 2 ngày) mà chưa lập hợp đồng
    for (const p of finance.db.phongs) {
      const c = p.datCoc;
      if (!c || c.closed || !c.moveInDate || finance.db.hopDongs.some(h => h.phongId === p.id && h.status === 'dang_hd')) continue;
      const days = daysUntil(c.moveInDate);
      if (days > 2) continue;
      out.push({ id: 'coc-' + c.id, severity: days < 0 ? 'high' : 'med', title: `Phòng ${p.code}${c.name ? ` (${c.name})` : ''} ${days < 0 ? `quá ngày hẹn vào ở ${-days} ngày` : days === 0 ? 'hẹn vào ở hôm nay' : `hẹn vào ở sau ${days} ngày`}`, sub: `Đã cọc ${money(c.amount)} · Nhà trọ → Phòng → Lập hợp đồng`, module: 'nhatro' });
    }
    // 31-10 (1.4.0) — Gym: nhắc gia hạn hội viên còn ≤ 5 ngày / vừa hết hạn (3 ngày) chưa gia hạn
    {
      const due = gymExpiring(loadGymMembers(), tdy, 5, 3);
      const when = (d: number): string => (d < 0 ? `đã hết hạn ${-d} ngày` : d === 0 ? 'hết hạn hôm nay' : `hết hạn sau ${d} ngày`);
      if (due.length <= 3) {
        for (const m of due) out.push({ id: 'gym-' + m.id, severity: m.daysLeft < 0 ? 'high' : 'med', title: `Gym: ${m.name} ${when(m.daysLeft)}`, sub: `Thẻ ${m.cardNumber}${m.phone ? ` · ${m.phone}` : ''} · nhắc gia hạn gói`, module: 'gym' });
      } else {
        out.push({ id: `gym-due-${tdy}`, severity: due.some(m => m.daysLeft < 0) ? 'high' : 'med', title: `${due.length} hội viên Gym sắp / vừa hết hạn`, sub: `${due.slice(0, 4).map(m => m.name).join(', ')}… · Gym → Sắp hết hạn`, module: 'gym' });
      }
    }
    // 01-11 (vòng 36) — Khách sạn · Nhà nghỉ: khách sắp đến / quá giờ đến, sắp / quá giờ trả phòng, phòng bẩn, chưa thông báo lưu trú
    if ((finance.db.ksPhong ?? []).length) {
      const cfg = cauHinh(finance.db.ksConfig);
      for (const v of viecKhachSan({ ds: finance.db.ksLuuTru ?? [], phongs: finance.db.ksPhong ?? [], cfg, now: vietGio(new Date()), ten: cfg.ten || LOAI_HINH[cfg.loaiHinh].label })) {
        out.push({ ...v, module: 'khachsan' });
      }
    }
    // Sản phẩm tồn thấp
    const lowStock = finance.db.products.filter(p => p.active && p.stock <= p.minStock).slice(0, 5);
    for (const p of lowStock) {
      out.push({ id: 'p-' + p.id, severity: p.stock === 0 ? 'high' : 'med', title: `Tồn thấp: ${p.name}`, sub: `Còn ${p.stock} ${p.unit} (min ${p.minStock})`, module: 'banhang' });
    }
    // Ngân sách vượt
    const tm = new Date();
    for (const b of finance.db.budgets.filter(b => b.thang === tm.getMonth() + 1 && b.nam === tm.getFullYear())) {
      const spent = finance.db.ledger.filter(l => {
        const ld = new Date(l.date);
        return l.kind === 'chi' && l.category === b.category && ld.getMonth() + 1 === b.thang && ld.getFullYear() === b.nam;
      }).reduce((s, l) => s + l.amount, 0);
      if (spent > b.limit) {
        out.push({ id: 'bg-' + b.id, severity: 'med', title: `Vượt ngân sách ${LEDGER_CATEGORY_LABEL[b.category] ?? b.category}`, sub: `${money(spent)} / ${money(b.limit)}`, module: 'taichinh' });
      }
    }
    return out.sort((a, b) => a.severity === 'high' ? -1 : b.severity === 'high' ? 1 : 0);
  }, [finance.db, notifTick, active]); // eslint-disable-line react-hooks/exhaustive-deps
  const overdueCount = useMemo(() => finance.db.hoaDons.filter((h) => h.status !== 'da_tt' && daysUntil(h.hanTT) < 0).length, [finance.db]);
  const ksUrgent = notifications.filter((n) => n.module === 'khachsan' && n.severity === 'high').length;
  const ksLoaiHinh = finance.db.ksConfig?.loaiHinh;

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
    try { localStorage.setItem('trishfinance_theme', theme); } catch {}
  }, [theme]);
  useEffect(() => {
    void getAppVersion().then(setAppVersion).catch(() => {});
  }, []);
  useEffect(() => {
    try { localStorage.setItem('trishfinance:active_module', active); } catch {}
  }, [active]);

  // Phase 23.6 — role badge thật (admin / user). Trial đã bị block ở AppGate.
  const role = (profile as any)?.role;
  const r = role === 'admin'
    ? { label: 'Admin', bg: 'rgba(239,68,68,0.15)', color: '#dc2626' }
    : role === 'user'
    ? { label: 'User', bg: 'var(--color-accent-soft)', color: 'var(--color-accent-primary)' }
    : { label: role || 'guest', bg: 'rgba(99,102,241,0.15)', color: '#4338ca' };

  const MODULES: ModuleDef[] = [
    { id: 'dashboard', group: 'canhan', icon: Home, label: 'Trang chủ', sub: 'Tổng quan · Thu chi · Cảnh báo' },
    { id: 'taichinh', group: 'canhan', icon: Wallet, label: 'Tài chính cá nhân', sub: 'Sổ thu chi · Ví · Ngân sách' },
    { id: 'congtac', group: 'canhan', icon: Briefcase, label: 'Công tác · Công trình', sub: 'Ứng tiền · Chi chuyến · Tiền còn lại' },
    // 20-10 — kho mật khẩu (TrishAccount cũ) — chỉ bản desktop
    ...(isTauri() ? [{ id: 'taikhoan' as ModuleId, group: 'canhan' as const, icon: KeyRound, label: 'Tài khoản', sub: 'Kho mật khẩu · Mã 2FA · Đồng bộ Drive' }] : []),
    { id: 'bank', group: 'canhan', icon: CreditCard, label: 'Import sao kê', sub: 'CSV VCB · TCB · MB Bank → Sổ thu chi' },
    { id: 'nhatro', group: 'kinhdoanh', icon: Building2, label: 'Nhà trọ', sub: 'Phòng · Khách · Hợp đồng · Hóa đơn' },
    // 01-11 (vòng 36) — một phân hệ cho cả 3 loại hình; tên trên menu theo loại hình chọn trong Cài đặt của phân hệ
    { id: 'khachsan', group: 'kinhdoanh', icon: Hotel, label: ksLoaiHinh ? LOAI_HINH[ksLoaiHinh].label : 'Khách sạn · Nhà nghỉ', sub: 'Sơ đồ phòng · Đặt phòng · Khai báo lưu trú' },
    { id: 'banhang', group: 'kinhdoanh', icon: ShoppingCart, label: 'Bán hàng', sub: 'POS · Sản phẩm · Đơn hàng' },
    { id: 'santhethao', group: 'kinhdoanh', icon: Trophy, label: 'Sân thể thao', sub: 'Đặt sân · Lịch trống · Doanh thu' },
    { id: 'khodientu', group: 'kinhdoanh', icon: Package, label: 'Kho điện tử', sub: 'Nhập xuất · Tồn kho · Serial · Bảo hành' },
    { id: 'photocopy', group: 'kinhdoanh', icon: Printer, label: 'Photocopy', sub: 'In · Copy · Scan · Gói sinh viên' },
    { id: 'karaoke', group: 'kinhdoanh', icon: Mic, label: 'Karaoke', sub: 'Đặt phòng · Tính giờ · Đồ uống' },
    { id: 'spa', group: 'kinhdoanh', icon: Sparkles, label: 'Spa / Salon', sub: 'Lịch hẹn · Liệu trình · Thẻ thành viên' },
    { id: 'cafe', group: 'kinhdoanh', icon: Coffee, label: 'Cafe / Bar', sub: 'Menu · Bàn · Order · Bill' },
    { id: 'gym', group: 'kinhdoanh', icon: Dumbbell, label: 'Gym / Fitness', sub: 'Thẻ tập · PT · Lịch lớp' },
  ];
  const visibleModules = MODULES.filter((m) => m.id === 'dashboard' || m.id === active || !hidden.includes(m.id));
  const activeDef = MODULES.find((m) => m.id === active);
  const toggleHidden = (id: ModuleId): void => setHidden((h) => (h.includes(id) ? h.filter((x) => x !== id) : [...h, id]));

  // 20-10 — menu trái gọn: nhóm Cá nhân / Kinh doanh, mỗi phân hệ 1 dòng (mô tả hiện khi rê chuột),
  // ẩn/hiện phân hệ không dùng, thu gọn thành cột biểu tượng (rộng chỗ cho Tài khoản / bảng lớn).
  const navItem = (m: ModuleDef): JSX.Element => {
    const isActive = active === m.id;
    const Icon = m.icon;
    const isHidden = hidden.includes(m.id);
    return (
      <div key={m.id} className={`fin-nav-row${editNav && isHidden ? ' off' : ''}`}>
        <button type="button" className={`fin-nav${isActive ? ' on' : ''}`} onClick={() => setActive(m.id)} onMouseEnter={() => preloadModule(m.id)} onFocus={() => preloadModule(m.id)} title={`${m.label} — ${m.sub}`}>
          <Icon className="fin-nav-ic" />
          <span className="fin-nav-lb">{m.label}</span>
          {m.id === 'nhatro' && overdueCount > 0 && <em className="fin-nav-badge" title={`${overdueCount} hoá đơn quá hạn`}>{overdueCount}</em>}
          {m.id === 'khachsan' && ksUrgent > 0 && <em className="fin-nav-badge" title={`${ksUrgent} việc gấp (quá giờ trả phòng, quá hạn thông báo lưu trú…)`}>{ksUrgent}</em>}
        </button>
        {editNav && m.id !== 'dashboard' && (
          <button type="button" className="fin-nav-eye" onClick={() => toggleHidden(m.id)} title={isHidden ? 'Hiện phân hệ này' : 'Ẩn phân hệ này'}>
            {isHidden ? <EyeOff size={14} /> : <Eye size={14} />}
          </button>
        )}
      </div>
    );
  };
  const groupList = (g: ModuleDef['group']): ModuleDef[] => (editNav ? MODULES : visibleModules).filter((m) => m.group === g);

  // 02-11 — S-RETC MiniApp (điện thoại): thanh PHÂN HỆ cuộn ngang ở đầu trang thay cho menu trái + thanh đáy
  // (thanh đáy cũ rộng hơn màn hình → cả trang trượt ngang, và chồng lên thanh thẻ của MiniApp).
  // Đủ mọi phân hệ như bản máy tính; "Ẩn / hiện" chọn phân hệ hiện trên thanh (nhớ theo máy như menu trái).
  const modsRef = useRef<HTMLElement>(null);
  useEffect(() => {
    if (!__MINIAPP__) return;
    const el = modsRef.current?.querySelector('.is-on') as HTMLElement | null;
    el?.scrollIntoView({ block: 'nearest', inline: 'center' });
  }, [active, editNav]);
  const miniMods = __MINIAPP__ ? (
    <nav className="tfm-mods" aria-label="Phân hệ" ref={modsRef}>
      {(['canhan', 'kinhdoanh'] as const).map((g) => {
        const list = groupList(g);
        if (!list.length) return null;
        return (
          <Fragment key={g}>
            <span className="tfm-mods__g">{g === 'canhan' ? 'Cá nhân' : 'Kinh doanh'}</span>
            {list.map((m) => {
              const Icon = m.icon;
              const off = hidden.includes(m.id);
              const badge = m.id === 'nhatro' ? overdueCount : m.id === 'khachsan' ? ksUrgent : 0;
              return (
                <button key={m.id} type="button"
                  className={`tfm-mod${!editNav && active === m.id ? ' is-on' : ''}${editNav && off ? ' is-off' : ''}`}
                  onClick={() => (editNav ? (m.id !== 'dashboard' && toggleHidden(m.id)) : setActive(m.id))}
                  title={editNav ? (off ? 'Bấm để hiện phân hệ này' : 'Bấm để ẩn phân hệ này') : m.sub}>
                  {editNav ? (off ? <EyeOff size={14} /> : <Eye size={14} />) : <Icon size={15} />}
                  <span>{m.label}</span>
                  {!editNav && badge > 0 ? <em>{badge}</em> : null}
                </button>
              );
            })}
          </Fragment>
        );
      })}
      <button type="button" className={`tfm-mod tfm-mod--edit${editNav ? ' is-on' : ''}`} onClick={() => setEditNav((v) => !v)}>
        {editNav ? <Check size={14} /> : <SlidersHorizontal size={14} />}<span>{editNav ? 'Xong' : 'Ẩn / hiện'}</span>
      </button>
    </nav>
  ) : null;
  const sidebarContent = (
    <div className="fin-side">
      <div className="fin-side-scroll">
        <div className="fin-side-h">Cá nhân</div>
        {groupList('canhan').map(navItem)}
        {groupList('kinhdoanh').length > 0 && <div className="fin-side-h">Kinh doanh</div>}
        {groupList('kinhdoanh').map(navItem)}
        {!editNav && hidden.length > 0 && <div className="fin-side-note">{hidden.length} phân hệ đang ẩn</div>}
      </div>
      <div className="fin-side-foot">
        <button type="button" className={`fin-nav${editNav ? ' on' : ''}`} onClick={() => { setEditNav((v) => !v); setRail(false); }} title="Chọn phân hệ hiện trên menu (ẩn những phân hệ không dùng)">
          {editNav ? <Check className="fin-nav-ic" /> : <SlidersHorizontal className="fin-nav-ic" />}
          <span className="fin-nav-lb">{editNav ? 'Xong' : 'Ẩn / hiện phân hệ'}</span>
        </button>
        <button type="button" className="fin-nav" onClick={() => setRail((v) => !v)} title={rail ? 'Mở rộng menu' : 'Thu gọn menu thành biểu tượng'}>
          {rail ? <PanelLeftOpen className="fin-nav-ic" /> : <PanelLeftClose className="fin-nav-ic" />}
          <span className="fin-nav-lb">Thu gọn menu</span>
        </button>
      </div>
    </div>
  );

  // Topbar right actions (notif + theme toggle + settings + user + logout)
  // 30-10 (1.2.0): cùng kiểu thanh trên các app S-RETC — nút vuông nhỏ, chip người dùng dạng viên, đăng xuất đỏ khi rê.
  const topbarRight = (
    <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
      {syncing && <span className="fin-sync" title="Đang kéo dữ liệu mới nhất từ mây — vẫn dùng app bình thường"><RefreshCw className="h-3.5 w-3.5" /> Đang đồng bộ</span>}
      <UpdateButton />
      <div className="fin-bell">
        <button className="btn-secondary" onClick={() => setShowNotifs(v => !v)} title="Thông báo" style={{ padding: '6px 9px' }} aria-label={`Thông báo (${notifications.length})`}>
          <Bell className="h-4 w-4" />
        </button>
        {notifications.length > 0 && <span className="fin-bell-n">{notifications.length > 9 ? '9+' : notifications.length}</span>}
        {showNotifs && (
          <div className="fin-pop">
            <div className="fin-pop-h">
              <b>Thông báo ({notifications.length})</b>
              <button className="icon-btn" onClick={() => setShowNotifs(false)} aria-label="Đóng">×</button>
            </div>
            {notifications.length === 0 ? (
              <div className="fin-pop-empty">✓ Mọi thứ ổn — không có cảnh báo nào.</div>
            ) : (
              <div style={{ paddingBottom: 6 }}>
                {notifications.map(n => (
                  <button key={n.id} type="button" className="fin-pop-it" onClick={() => { setActive(n.module); setShowNotifs(false); }}>
                    <span className="fin-pop-dot" style={{ background: n.severity === 'high' ? '#ef4444' : '#f59e0b' }} />
                    <span style={{ minWidth: 0, flex: 1 }}>
                      <div className="fin-pop-t">{n.title}</div>
                      <div className="fin-pop-s">{n.sub}</div>
                    </span>
                  </button>
                ))}
              </div>
            )}
          </div>
        )}
      </div>
      <button className="btn-secondary" onClick={() => setTheme(theme === 'light' ? 'dark' : 'light')} title={theme === 'light' ? 'Giao diện tối' : 'Giao diện sáng'} style={{ padding: '6px 9px' }}>
        {theme === 'light' ? <Moon className="h-4 w-4" /> : <Sun className="h-4 w-4" />}
      </button>
      <button className="btn-secondary" onClick={() => setShowSettings(true)} title="Cài đặt" style={{ padding: '6px 9px' }}>
        <SettingsIcon className="h-4 w-4" />
      </button>
      <div className="fin-user" title={firebaseUser?.email ?? ''}>
        <span className="fin-user-av">{(profile?.display_name || firebaseUser?.email || '?').charAt(0).toUpperCase()}</span>
        <span className="fin-user-nm">{profile?.display_name || firebaseUser?.email}</span>
        <span className="fin-user-role" style={{ background: r.bg, color: r.color }} title={`Role: ${r.label}`}><Shield className="h-2.5 w-2.5" /> {r.label}</span>
      </div>
      <button className="btn-secondary fin-out" onClick={() => void signOut()} title="Đăng xuất" style={{ padding: '6px 9px' }}>
        <LogOut className="h-4 w-4" />
      </button>
    </div>
  );

  return (
    <AppShellSidebar
      appId="finance"
      version={appVersion}
      sidebar={sidebarContent}
      topbarRight={topbarRight}
      footerDb={getFirebaseDb()}
    >
      <main className={`fin-main${active === 'taikhoan' ? ' fill' : ''}`}>
        {miniMods}
        <header className="fin-head">
          {activeDef && <activeDef.icon className="fin-head-ic" />}
          <h1>{activeDef?.label || ''}</h1>
          <p>{activeDef?.sub || ''}</p>
        </header>

        {active !== 'taikhoan' && <div className="fin-body">
          <ModuleBoundary key={active} name={activeDef?.label ?? active}>
            {/* 01-11 — phân hệ tải riêng: khung chờ nhỏ thay vì trắng / đứng cả app */}
            <Suspense fallback={<ModuleLoading label={activeDef?.label ?? ''} />}>
              {(() => {
                const Mod = LAZY_MODULES[active];
                if (!Mod) return null;
                return active === 'dashboard'
                  ? <Mod todo={notifications} onGo={(m: string) => setActive(m as ModuleId)} />
                  : <Mod />;
              })()}
            </Suspense>
          </ModuleBoundary>
        </div>}
        {taiKhoanMounted && isTauri() && (
          <div className="fin-ta-host" hidden={active !== 'taikhoan'}>
            <ModuleBoundary name="Tài khoản">
              <Suspense fallback={<div style={{ padding: 24, fontSize: 13, color: 'var(--color-text-muted)' }}>Đang mở kho tài khoản…</div>}>
                <TaiKhoanModule active={active === 'taikhoan'} theme={theme} />
              </Suspense>
            </ModuleBoundary>
          </div>
        )}
      </main>

      {/* Phase 27.2.A — Bottom nav cho mobile (chỉ show ≤768px qua CSS) */}
      <nav className="mobile-bottom-nav" aria-label="Bottom navigation">
        {visibleModules.map((m) => {
          const isActive = active === m.id;
          const Icon = m.icon;
          return (
            <button
              key={m.id}
              type="button"
              onClick={() => { setActive(m.id); setSidebarOpen(false); }}
              className="mobile-bottom-nav-item"
              data-active={isActive ? 'true' : 'false'}
            >
              <Icon style={{ width: 22, height: 22 }} />
              <span>{m.label.split(' ').slice(-2).join(' ')}</span>
            </button>
          );
        })}
      </nav>

      {/* Phase 27.2.D — Backdrop khi sidebar mở trên mobile (click để đóng) */}
      {sidebarOpen && (
        <div
          className="mobile-sidebar-backdrop"
          onClick={() => setSidebarOpen(false)}
          aria-hidden="true"
        />
      )}

      {showSettings && (
        <Suspense fallback={null}>
          <SettingsModal
            theme={theme}
            setTheme={setTheme}
            appVersion={appVersion}
            onClose={() => setShowSettings(false)}
          />
        </Suspense>
      )}

      {/* Phase 27.3.C — Install PWA banner (Android Chrome / iOS Safari hint) */}
      {/* 01-11 — trong khung MiniApp thì không mời cài riêng (MiniApp đã là app cài được) */}
      {!IN_MINIAPP_FRAME && <InstallPWA />}
    </AppShellSidebar>
  );
}

// ============================================================
// Phase 40.5 — ComingSoonModule (MVP scaffold cho module mới)
// ============================================================
interface ComingSoonModuleProps {
  icon: any;
  title: string;
  tagline: string;
  features: string[];
}

function ComingSoonModule({ icon: Icon, title, tagline, features }: ComingSoonModuleProps): JSX.Element {
  return (
    <div style={{ maxWidth: 720, margin: '0 auto' }}>
      <div
        style={{
          padding: 32,
          borderRadius: 16,
          background: 'linear-gradient(135deg, rgba(16,185,129,0.08) 0%, rgba(59,130,246,0.05) 100%)',
          border: '1px solid var(--color-border-subtle)',
          textAlign: 'center',
        }}
      >
        <div
          style={{
            width: 72,
            height: 72,
            margin: '0 auto 16px',
            borderRadius: 18,
            background: 'var(--color-accent-soft)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <Icon style={{ width: 36, height: 36, color: 'var(--color-accent-primary)' }} />
        </div>
        <h1 style={{ fontSize: 22, fontWeight: 700, color: 'var(--color-text-primary)', margin: 0 }}>
          {title}
        </h1>
        <p style={{ fontSize: 14, color: 'var(--color-text-secondary)', marginTop: 6, marginBottom: 0 }}>
          {tagline}
        </p>
        <div
          style={{
            display: 'inline-block',
            marginTop: 16,
            padding: '6px 14px',
            background: 'rgba(245, 158, 11, 0.15)',
            color: '#D97706',
            borderRadius: 8,
            fontSize: 12,
            fontWeight: 600,
            letterSpacing: 0.3,
          }}
        >
          🚧 Đang phát triển — sẽ ra mắt phiên bản tiếp theo
        </div>
      </div>

      <div
        style={{
          marginTop: 24,
          padding: 24,
          background: 'var(--color-surface-card)',
          border: '1px solid var(--color-border-subtle)',
          borderRadius: 14,
        }}
      >
        <h2 style={{ fontSize: 15, fontWeight: 700, color: 'var(--color-text-primary)', marginTop: 0, marginBottom: 12 }}>
          ✨ Tính năng dự kiến
        </h2>
        <ul style={{ margin: 0, padding: 0, listStyle: 'none' }}>
          {features.map((f, i) => (
            <li
              key={i}
              style={{
                padding: '8px 0',
                borderBottom: i < features.length - 1 ? '1px solid var(--color-border-subtle)' : 'none',
                display: 'flex',
                gap: 10,
                alignItems: 'flex-start',
                fontSize: 13,
                color: 'var(--color-text-secondary)',
                lineHeight: 1.5,
              }}
            >
              <span style={{ color: 'var(--color-accent-primary)', fontWeight: 700, flexShrink: 0 }}>•</span>
              <span>{f}</span>
            </li>
          ))}
        </ul>
      </div>

      <div
        style={{
          marginTop: 16,
          padding: 14,
          background: 'rgba(99, 102, 241, 0.06)',
          border: '1px solid rgba(99, 102, 241, 0.2)',
          borderRadius: 10,
          fontSize: 12,
          color: 'var(--color-text-secondary)',
          textAlign: 'center',
          lineHeight: 1.6,
        }}
      >
        💡 Bạn có ý tưởng hoặc tính năng cụ thể cho module này? Liên hệ admin Trí qua{' '}
        <strong>hosytri77@gmail.com</strong> để góp ý.
      </div>
    </div>
  );
}
