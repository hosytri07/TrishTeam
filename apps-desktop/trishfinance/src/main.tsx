import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { installTauriTelemetry } from '@trishteam/telemetry/tauri';
import App from './App.tsx';
import packageJson from '../package.json' with { type: 'json' };
import '@trishteam/design-system';
import { applyAppAccent } from '@trishteam/design-system';
applyAppAccent('finance');
import './index.css';
// 02-11 — tinh chỉnh cho điện thoại (S-RETC MiniApp): mọi luật nằm dưới html.tf-mini → bản máy tính không bị ảnh hưởng.
import './mini/mobile.css';

// 01-11 — áp giao diện sáng/tối đã chọn TRƯỚC lần vẽ đầu (trước: đặt trong useEffect → người dùng nền tối thấy chớp trắng lúc mở app).
try { const t = localStorage.getItem('trishfinance_theme'); if (t === 'dark' || t === 'light') document.documentElement.setAttribute('data-theme', t); } catch { /* ignore */ }
// 02-11 — bản trong S-RETC MiniApp chưa chọn giao diện → theo sáng / tối của điện thoại ngay từ lần vẽ đầu.
if (__MINIAPP__) {
  try { if (!localStorage.getItem('trishfinance_theme') && window.matchMedia('(prefers-color-scheme: dark)').matches) document.documentElement.setAttribute('data-theme', 'dark'); } catch { /* ignore */ }
}

installTauriTelemetry({
  app: 'trishfinance',
  version: packageJson.version,
}).catch((err) => console.warn('[telemetry] init failed', err));

// Phase 40.1 — App.tsx tự manage AuthProvider + AppGate riêng
// (check finance_user flag riêng — KHÔNG generic TierGate).
createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
