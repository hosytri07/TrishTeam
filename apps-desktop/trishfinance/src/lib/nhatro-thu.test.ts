import { describe, expect, it } from 'vitest';
import { freshDb } from '../state';
import type { FinanceDb, HoaDonNhaTro } from '../types';
import { ghiThuHoaDon, paidOf } from './nhatro-thu';

const hd = (p: Partial<HoaDonNhaTro>): HoaDonNhaTro => ({ id: 'h1', invCode: 'INV1', phongId: 'p1', thang: 11, nam: 2026, rentPrice: 2_000_000, dienKwh: 0, dienAmount: 0, nuocAmount: 0, internet: 0, veSinh: 0, custom: [], total: 2_500_000, status: 'chua_tt', hanTT: '2026-11-05', createdAt: '', ...p } as HoaDonNhaTro);

describe('ghiThuHoaDon — thu tiền hoá đơn nhà trọ (dùng chung máy tính + điện thoại)', () => {
  const base = (): FinanceDb => { const d = freshDb(); d.hoaDons = [hd({})]; return d; };
  it('thu thiếu: vẫn Chưa TT; thu đủ: Đã TT + ngày trả; mỗi phiếu 1 dòng sổ thu đúng tài khoản', () => {
    const d = base();
    const t1 = ghiThuHoaDon(d, { hoaDonId: 'h1', amount: 1_000_000, accountId: 'bank', date: '2026-11-01' }, '2026-11-01');
    expect(d.hoaDons[0]!.status).toBe('chua_tt');
    expect(paidOf(d, 'h1')).toBe(1_000_000);
    ghiThuHoaDon(d, { hoaDonId: 'h1', amount: 1_500_000, accountId: 'cash', date: '2026-11-02' }, '2026-11-02');
    expect(d.hoaDons[0]!.status).toBe('da_tt');
    expect(d.hoaDons[0]!.paidAt).toBe('2026-11-02');
    expect(d.ledger.map((l) => [l.kind, l.category, l.amount, l.accountId, l.fromModule])).toEqual([
      ['thu', 'cho_thue', 1_500_000, 'cash', 'nhatro'], ['thu', 'cho_thue', 1_000_000, 'bank', 'nhatro'],
    ]);
    expect(d.ledger[1]!.refId).toBe(t1);
    expect(d.logs.length).toBe(2);
  });
  it('không gắn tài khoản → accountId để trống', () => {
    const d = base();
    ghiThuHoaDon(d, { hoaDonId: 'h1', amount: 2_500_000, accountId: '', date: '2026-11-01' }, '2026-11-01');
    expect(d.ledger[0]!.accountId).toBeUndefined();
    expect(d.hoaDons[0]!.paidAccountId).toBeUndefined();
  });
});
