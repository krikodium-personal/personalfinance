import { useEffect, useRef, useState } from 'react';
import { CATEGORIES, MONTHS } from '../constants';
import type { Category, ThemePalette, Transaction } from '../types';
import { fmt, parseTxDate } from '../utils';
import { APP_COMMIT } from '../version';
import { Icon, Spinner } from './ui';

interface HomeTabProps {
  transactions: Transaction[];
  categories: Category[];
  loading: boolean;
  t: ThemePalette;
  accent: string;
  radius: number;
  onDelete: (id: string | string[]) => void;
  onEdit: (tx: Transaction) => void;
  onAddDateContextChange?: (date: string | null) => void;
}

const fallbackCategory: Category = { id: 'other', label: 'Otras', icon: '📦', color: '#a0a0a0', subcategories: [] };
const usdSaleExpensePrefix = 'Venta USD a ';
const usdSaleIncomePrefix = 'Ingreso ARS por venta USD a ';

type DisplayItem =
  | { kind: 'single'; tx: Transaction }
  | { kind: 'dollar_sale'; expenseUsd: Transaction; incomeArs: Transaction; vendor: string; timestamp: Date };

const extractSaleVendor = (tx: Transaction): string | null => {
  const firstSegment = (tx.desc || '').split(' · ')[0]?.trim() || '';
  if (!firstSegment) return null;
  if (firstSegment.startsWith(usdSaleIncomePrefix)) {
    return firstSegment.slice(usdSaleIncomePrefix.length).trim() || null;
  }
  if (firstSegment.startsWith(usdSaleExpensePrefix)) {
    return firstSegment.slice(usdSaleExpensePrefix.length).trim() || null;
  }
  return null;
};

export function HomeTab({ transactions, categories, loading, t, accent, radius, onDelete, onEdit, onAddDateContextChange }: HomeTabProps) {
  const now = new Date();
  const currentMonth = now.getMonth();
  const currentYear = now.getFullYear();
  const [filterMonth, setFilterMonth] = useState(now.getMonth());
  const [filterYear, setFilterYear] = useState(now.getFullYear());
  const [balanceView, setBalanceView] = useState<'monthly' | 'annual'>('monthly');
  const [listView, setListView] = useState<'standard' | 'extraordinary'>('standard');
  const [categoryFilter, setCategoryFilter] = useState<string | null>(null);
  const [showCategoryFilter, setShowCategoryFilter] = useState(false);
  const [selectedDollarSale, setSelectedDollarSale] = useState<DisplayItem | null>(null);
  const [pendingDeleteIds, setPendingDeleteIds] = useState<string[] | null>(null);
  const monthRefs = useRef<Record<number, HTMLButtonElement | null>>({});
  const [pendingDeleteLabel, setPendingDeleteLabel] = useState('');

  const availableYears = (() => {
    const years = new Set<number>([currentYear]);
    transactions.forEach(tx => years.add(parseTxDate(tx.date).getFullYear()));
    return Array.from(years).sort((a, b) => a - b);
  })();
  const yearIndex = availableYears.indexOf(filterYear);
  const prevYear = yearIndex > 0 ? availableYears[yearIndex - 1] : null;
  const nextYear = yearIndex >= 0 && yearIndex < availableYears.length - 1 ? availableYears[yearIndex + 1] : null;

  useEffect(() => {
    if (!onAddDateContextChange) return;
    const isCurrentMonth = filterMonth === currentMonth && filterYear === currentYear;
    if (isCurrentMonth) {
      onAddDateContextChange(null);
      return;
    }
    const month = String(filterMonth + 1).padStart(2, '0');
    onAddDateContextChange(`${filterYear}-${month}-01`);
  }, [currentMonth, currentYear, filterMonth, filterYear, onAddDateContextChange]);

  const hasScrolledRef = useRef(false);
  useEffect(() => {
    monthRefs.current[filterMonth]?.scrollIntoView({
      behavior: hasScrolledRef.current ? 'smooth' : 'auto',
      inline: 'center',
      block: 'nearest',
    });
    hasScrolledRef.current = true;
  }, [filterMonth]);

  const filtered = transactions.filter(tx => {
    const d = parseTxDate(tx.date);
    return d.getMonth() === filterMonth && d.getFullYear() === filterYear;
  });

  const calcBalance = (txList: Transaction[]) => ({
    arsIncome: txList.filter(tx => tx.type === 'income' && tx.currency !== 'USD').reduce((s, tx) => s + tx.amount, 0),
    arsExpense: txList.filter(tx => tx.type === 'expense' && tx.currency !== 'USD').reduce((s, tx) => s + tx.amount, 0),
    usdIncome: txList.filter(tx => tx.type === 'income' && tx.currency === 'USD').reduce((s, tx) => s + tx.amount, 0),
    usdExpense: txList.filter(tx => tx.type === 'expense' && tx.currency === 'USD').reduce((s, tx) => s + tx.amount, 0),
  });

  const filteredStd = filtered.filter(tx => !tx.extraordinary);
  const filteredExt = filtered.filter(tx => tx.extraordinary);

  const yearly = transactions.filter(tx => parseTxDate(tx.date).getFullYear() === filterYear);
  const yearlyStd = yearly.filter(tx => !tx.extraordinary);
  const yearlyExt = yearly.filter(tx => tx.extraordinary);

  const stdMonth = calcBalance(filteredStd);
  const extMonth = calcBalance(filteredExt);
  const stdYear = calcBalance(yearlyStd);
  const extYear = calcBalance(yearlyExt);

  const std = balanceView === 'monthly' ? stdMonth : stdYear;
  const ext = balanceView === 'monthly' ? extMonth : extYear;

  const arsIncome = std.arsIncome;
  const arsExpense = std.arsExpense;
  const usdIncome = std.usdIncome;
  const usdExpense = std.usdExpense;

  const arsNet = (std.arsIncome + ext.arsIncome) - (std.arsExpense + ext.arsExpense);
  const usdNet = (std.usdIncome + ext.usdIncome) - (std.usdExpense + ext.usdExpense);

  // Arrastre: lo acumulado antes del período mostrado (mes o año). Los balances no se reinician por año.
  const periodStart = balanceView === 'monthly' ? new Date(filterYear, filterMonth, 1) : new Date(filterYear, 0, 1);
  const carry = calcBalance(transactions.filter(tx => parseTxDate(tx.date) < periodStart));
  const carryArs = carry.arsIncome - carry.arsExpense;
  const carryUsd = carry.usdIncome - carry.usdExpense;
  const accumArs = carryArs + arsNet;
  const accumUsd = carryUsd + usdNet;

  const hasExtraordinary = ext.arsIncome + ext.arsExpense + ext.usdIncome + ext.usdExpense > 0;

  const balanceLabel = balanceView === 'monthly' ? 'SALDO ACUMULADO' : `SALDO ACUMULADO ${filterYear}`;

  const sortedAll = [...filtered].sort(
    (a, b) =>
      new Date(b.createdAt || b.date).getTime() - new Date(a.createdAt || a.date).getTime(),
  );
  const viewFiltered = sortedAll.filter(tx =>
    listView === 'extraordinary' ? tx.extraordinary : !tx.extraordinary,
  );
  const sorted = viewFiltered.filter(tx => !categoryFilter || tx.category === categoryFilter);

  const categoryCounts = viewFiltered.reduce<Record<string, number>>((acc, tx) => {
    acc[tx.category] = (acc[tx.category] || 0) + 1;
    return acc;
  }, {});
  const categoriesInList = categories;

  const displayItems: DisplayItem[] = [];
  const usedTxIds = new Set<string>();

  const askDelete = (ids: string[], label: string) => {
    setPendingDeleteIds(ids);
    setPendingDeleteLabel(label);
  };

  sorted.forEach(tx => {
    if (usedTxIds.has(tx.id)) return;

    const vendor = extractSaleVendor(tx);
    if (!vendor) {
      displayItems.push({ kind: 'single', tx });
      usedTxIds.add(tx.id);
      return;
    }

    const isExpenseUsd = tx.type === 'expense' && tx.currency === 'USD';
    const isIncomeArs = tx.type === 'income' && tx.currency !== 'USD';
    if (!isExpenseUsd && !isIncomeArs) {
      displayItems.push({ kind: 'single', tx });
      usedTxIds.add(tx.id);
      return;
    }

    const pair = sorted.find(candidate => {
      if (candidate.id === tx.id || usedTxIds.has(candidate.id)) return false;
      if (candidate.date !== tx.date) return false;
      if (extractSaleVendor(candidate) !== vendor) return false;
      return (
        (isExpenseUsd && candidate.type === 'income' && candidate.currency !== 'USD') ||
        (isIncomeArs && candidate.type === 'expense' && candidate.currency === 'USD')
      );
    });

    if (!pair) {
      displayItems.push({ kind: 'single', tx });
      usedTxIds.add(tx.id);
      return;
    }

    const expenseUsd = isExpenseUsd ? tx : pair;
    const incomeArs = isIncomeArs ? tx : pair;
    const txDate = new Date(tx.createdAt || tx.date).getTime();
    const pairDate = new Date(pair.createdAt || pair.date).getTime();
    displayItems.push({
      kind: 'dollar_sale',
      expenseUsd,
      incomeArs,
      vendor,
      timestamp: new Date(Math.max(txDate, pairDate)),
    });
    usedTxIds.add(tx.id);
    usedTxIds.add(pair.id);
  });

  return (
    <div style={{ padding: '0 16px' }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 12, paddingTop: 12 }}>
        <button
          onClick={() => { if (prevYear === null) return; setFilterYear(prevYear); setFilterMonth(11); }}
          disabled={prevYear === null}
          aria-label="Año anterior"
          style={{ border: 'none', background: 'transparent', cursor: prevYear === null ? 'default' : 'pointer', fontSize: 20, lineHeight: 1, padding: '2px 10px', color: prevYear === null ? t.border : t.textSecondary }}
        >
          ‹
        </button>
        <span style={{ fontSize: 14, fontWeight: 700, color: t.text, minWidth: 48, textAlign: 'center' }}>{filterYear}</span>
        <button
          onClick={() => { if (nextYear === null) return; setFilterYear(nextYear); setFilterMonth(0); }}
          disabled={nextYear === null}
          aria-label="Año siguiente"
          style={{ border: 'none', background: 'transparent', cursor: nextYear === null ? 'default' : 'pointer', fontSize: 20, lineHeight: 1, padding: '2px 10px', color: nextYear === null ? t.border : t.textSecondary }}
        >
          ›
        </button>
      </div>
      <div style={{ display: 'flex', gap: 8, overflowX: 'auto', padding: '8px 0 16px' }}>
        {MONTHS.map((m, i) => (
          (() => {
            const isSelected = filterMonth === i;
            const isCurrentMonth = i === now.getMonth() && filterYear === currentYear;
            return (
              <button
                key={m}
                ref={el => { monthRefs.current[i] = el; }}
                onClick={() => setFilterMonth(i)}
                style={{
                  flexShrink: 0,
                  padding: '6px 14px',
                  border: isCurrentMonth && !isSelected ? `1px solid ${accent}` : 'none',
                  cursor: 'pointer',
                  fontSize: 13,
                  fontWeight: isCurrentMonth ? 700 : 500,
                  borderRadius: 20,
                  background: isSelected ? accent : isCurrentMonth ? `${accent}1a` : t.inputBg,
                  color: isSelected ? '#fff' : isCurrentMonth ? accent : t.textSecondary,
                }}
              >
                {m}
              </button>
            );
          })()
        ))}
      </div>

      <div style={{ background: t.card, borderRadius: radius, marginBottom: 12, overflow: 'hidden' }}>
        <div style={{ background: accent, padding: 24, color: '#fff' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
            <div style={{ fontSize: 12, opacity: 0.75, fontWeight: 500 }}>{balanceLabel}</div>
            <div style={{ display: 'flex', gap: 6, background: 'rgba(255,255,255,0.16)', padding: 3, borderRadius: 999 }}>
              <button
                onClick={() => setBalanceView('monthly')}
                style={{
                  border: 'none',
                  cursor: 'pointer',
                  borderRadius: 999,
                  padding: '5px 10px',
                  fontSize: 11,
                  fontWeight: 600,
                  background: balanceView === 'monthly' ? '#fff' : 'transparent',
                  color: balanceView === 'monthly' ? accent : '#fff',
                }}
              >
                Mensual
              </button>
              <button
                onClick={() => setBalanceView('annual')}
                style={{
                  border: 'none',
                  cursor: 'pointer',
                  borderRadius: 999,
                  padding: '5px 10px',
                  fontSize: 11,
                  fontWeight: 600,
                  background: balanceView === 'annual' ? '#fff' : 'transparent',
                  color: balanceView === 'annual' ? accent : '#fff',
                }}
              >
                Anual
              </button>
            </div>
          </div>
          <div style={{ display: 'flex', alignItems: 'baseline', gap: 18, flexWrap: 'wrap', rowGap: 8 }}>
            <div style={{ display: 'flex', alignItems: 'baseline', gap: 8, minWidth: 0 }}>
              <span style={{ fontSize: 13, fontWeight: 600, opacity: 0.85 }}>ARS</span>
              <span
                style={{
                  fontSize: 'clamp(18px, 4.6vw, 28px)',
                  fontWeight: 700,
                  letterSpacing: -1,
                  whiteSpace: 'nowrap',
                  lineHeight: 1.05,
                }}
              >
                {fmt(accumArs, 'ARS')}
              </span>
            </div>
            <div style={{ display: 'flex', alignItems: 'baseline', gap: 8, minWidth: 0 }}>
              <span style={{ fontSize: 13, fontWeight: 600, opacity: 0.85 }}>USD</span>
              <span
                style={{
                  fontSize: 'clamp(18px, 4.6vw, 28px)',
                  fontWeight: 700,
                  letterSpacing: -1,
                  whiteSpace: 'nowrap',
                  lineHeight: 1.05,
                }}
              >
                {fmt(accumUsd, 'USD')}
              </span>
            </div>
          </div>
          <div style={{ marginTop: 12, paddingTop: 10, borderTop: '1px solid rgba(255,255,255,0.2)', display: 'flex', flexDirection: 'column', gap: 3, fontSize: 12 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, opacity: 0.8 }}>
              <span>{balanceView === 'monthly' ? 'Saldo anterior al mes' : `Saldo anterior a ${filterYear}`}</span>
              <span style={{ whiteSpace: 'nowrap' }}>{fmt(carryArs, 'ARS')} · {fmt(carryUsd, 'USD')}</span>
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, fontWeight: 700 }}>
              <span>{balanceView === 'monthly' ? 'Neto del mes' : `Neto de ${filterYear}`}</span>
              <span style={{ whiteSpace: 'nowrap' }}>{fmt(arsNet, 'ARS')} · {fmt(usdNet, 'USD')}</span>
            </div>
          </div>
        </div>
        <div style={{ padding: 16 }}>
          <div style={{ fontSize: 10, fontWeight: 600, color: t.textSecondary, letterSpacing: 0.5, marginBottom: 8, textTransform: 'uppercase' }}>
            Ordinarios
          </div>
          <div style={{ display: 'flex', gap: 10 }}>
            <div style={{ flex: 1, minWidth: 0, textAlign: 'right' }}>
              <div style={{ fontSize: 11, color: t.textSecondary }}>
                <span style={{ color: '#16a34a', fontWeight: 700 }}>↑</span> ARS Ingresos
              </div>
              <div style={{ fontSize: 16, fontWeight: 600, color: t.text, whiteSpace: 'nowrap' }}>{fmt(arsIncome, 'ARS')}</div>
            </div>
            <div style={{ width: 1, background: t.border }} />
            <div style={{ flex: 1, minWidth: 0, textAlign: 'right' }}>
              <div style={{ fontSize: 11, color: t.textSecondary }}>
                <span style={{ color: '#dc2626', fontWeight: 700 }}>↓</span> ARS Gastos
              </div>
              <div style={{ fontSize: 16, fontWeight: 600, color: t.text, whiteSpace: 'nowrap' }}>{fmt(arsExpense, 'ARS')}</div>
            </div>
          </div>
          <div style={{ height: 1, background: t.border, margin: '12px 0' }} />
          <div style={{ display: 'flex', gap: 10 }}>
            <div style={{ flex: 1, minWidth: 0, textAlign: 'right' }}>
              <div style={{ fontSize: 11, color: t.textSecondary }}>
                <span style={{ color: '#16a34a', fontWeight: 700 }}>↑</span> USD Ingresos
              </div>
              <div style={{ fontSize: 16, fontWeight: 600, color: t.text, whiteSpace: 'nowrap' }}>{fmt(usdIncome, 'USD')}</div>
            </div>
            <div style={{ width: 1, background: t.border }} />
            <div style={{ flex: 1, minWidth: 0, textAlign: 'right' }}>
              <div style={{ fontSize: 11, color: t.textSecondary }}>
                <span style={{ color: '#dc2626', fontWeight: 700 }}>↓</span> USD Gastos
              </div>
              <div style={{ fontSize: 16, fontWeight: 600, color: t.text, whiteSpace: 'nowrap' }}>{fmt(usdExpense, 'USD')}</div>
            </div>
          </div>

          {hasExtraordinary && (
            <>
              <div style={{ height: 1, background: t.border, margin: '12px 0' }} />
              <div style={{ fontSize: 10, fontWeight: 600, color: t.textSecondary, letterSpacing: 0.5, marginBottom: 8, textTransform: 'uppercase' }}>
                Extraordinario
              </div>
              <div style={{ display: 'flex', gap: 10 }}>
                <div style={{ flex: 1, minWidth: 0, textAlign: 'right' }}>
                  <div style={{ fontSize: 11, color: t.textSecondary }}>
                    <span style={{ color: '#16a34a', fontWeight: 700 }}>↑</span> ARS Ingresos
                  </div>
                  <div style={{ fontSize: 16, fontWeight: 600, color: t.text, whiteSpace: 'nowrap' }}>{fmt(ext.arsIncome, 'ARS')}</div>
                </div>
                <div style={{ width: 1, background: t.border }} />
                <div style={{ flex: 1, minWidth: 0, textAlign: 'right' }}>
                  <div style={{ fontSize: 11, color: t.textSecondary }}>
                    <span style={{ color: '#dc2626', fontWeight: 700 }}>↓</span> ARS Gastos
                  </div>
                  <div style={{ fontSize: 16, fontWeight: 600, color: t.text, whiteSpace: 'nowrap' }}>{fmt(ext.arsExpense, 'ARS')}</div>
                </div>
              </div>
              {(ext.usdIncome > 0 || ext.usdExpense > 0) && (
                <>
                  <div style={{ height: 1, background: t.border, margin: '12px 0' }} />
                  <div style={{ display: 'flex', gap: 10 }}>
                    <div style={{ flex: 1, minWidth: 0, textAlign: 'right' }}>
                      <div style={{ fontSize: 11, color: t.textSecondary }}>
                        <span style={{ color: '#16a34a', fontWeight: 700 }}>↑</span> USD Ingresos
                      </div>
                      <div style={{ fontSize: 16, fontWeight: 600, color: t.text, whiteSpace: 'nowrap' }}>{fmt(ext.usdIncome, 'USD')}</div>
                    </div>
                    <div style={{ width: 1, background: t.border }} />
                    <div style={{ flex: 1, minWidth: 0, textAlign: 'right' }}>
                      <div style={{ fontSize: 11, color: t.textSecondary }}>
                        <span style={{ color: '#dc2626', fontWeight: 700 }}>↓</span> USD Gastos
                      </div>
                      <div style={{ fontSize: 16, fontWeight: 600, color: t.text, whiteSpace: 'nowrap' }}>{fmt(ext.usdExpense, 'USD')}</div>
                    </div>
                  </div>
                </>
              )}
            </>
          )}
        </div>
      </div>

      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12, marginTop: 4, gap: 8 }}>
        <div style={{ fontSize: 12, fontWeight: 600, color: t.textSecondary, flexShrink: 0 }}>MOVIMIENTOS</div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0 }}>
          <div style={{ display: 'flex', background: t.inputBg, borderRadius: 999, padding: 3, gap: 2, flexShrink: 0 }}>
            <button
              onClick={() => setListView('standard')}
              style={{
                border: 'none',
                cursor: 'pointer',
                borderRadius: 999,
                padding: '5px 12px',
                fontSize: 11,
                fontWeight: 600,
                background: listView === 'standard' ? accent : 'transparent',
                color: listView === 'standard' ? '#fff' : t.textSecondary,
              }}
            >
              Ordinarios
            </button>
            <button
              onClick={() => setListView('extraordinary')}
              style={{
                border: 'none',
                cursor: 'pointer',
                borderRadius: 999,
                padding: '5px 12px',
                fontSize: 11,
                fontWeight: 600,
                background: listView === 'extraordinary' ? accent : 'transparent',
                color: listView === 'extraordinary' ? '#fff' : t.textSecondary,
              }}
            >
              Extraordinario
            </button>
          </div>
          <div style={{ position: 'relative', flexShrink: 0 }}>
            <button
              onClick={() => setShowCategoryFilter(v => !v)}
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                width: 30,
                height: 30,
                border: `1.5px solid ${categoryFilter ? accent : t.border}`,
                borderRadius: '50%',
                background: categoryFilter ? `${accent}18` : t.inputBg,
                cursor: 'pointer',
                position: 'relative',
              }}
            >
              <Icon name="filter" size={14} color={categoryFilter ? accent : t.textSecondary} />
              {categoryFilter && (
                <span style={{
                  position: 'absolute', top: -2, right: -2, width: 8, height: 8,
                  borderRadius: '50%', background: accent, border: `1.5px solid ${t.card}`,
                }} />
              )}
            </button>
            {showCategoryFilter && (
              <>
                <div onClick={() => setShowCategoryFilter(false)} style={{ position: 'fixed', inset: 0, zIndex: 90 }} />
                <div style={{
                  position: 'absolute', top: 36, right: 0, zIndex: 91,
                  background: t.card, borderRadius: radius * 0.6, boxShadow: t.shadow,
                  border: `1px solid ${t.border}`, padding: 6, minWidth: 180,
                  maxHeight: 280, overflowY: 'auto',
                }}>
                  {categoriesInList.map(c => (
                    <button
                      key={c.id}
                      onClick={() => { setCategoryFilter(c.id); setShowCategoryFilter(false); }}
                      style={{
                        width: '100%', display: 'flex', alignItems: 'center', gap: 8, textAlign: 'left', border: 'none',
                        background: categoryFilter === c.id ? `${accent}14` : 'transparent',
                        color: categoryFilter === c.id ? accent : t.text, borderRadius: 8, padding: '8px 10px', fontSize: 13, fontWeight: 500, cursor: 'pointer',
                      }}
                    >
                      <span>{c.icon}</span>
                      <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', flex: 1 }}>{c.label}</span>
                      <span style={{ fontSize: 12, color: t.textSecondary, flexShrink: 0 }}>({categoryCounts[c.id] || 0})</span>
                    </button>
                  ))}
                  <button
                    onClick={() => { setCategoryFilter(null); setShowCategoryFilter(false); }}
                    style={{
                      width: '100%', textAlign: 'center', border: 'none', background: 'transparent',
                      color: accent, borderRadius: 8, padding: '8px 10px', fontSize: 12, fontWeight: 600, cursor: 'pointer',
                      marginTop: 4, borderTop: `1px solid ${t.border}`, paddingTop: 10,
                    }}
                  >
                    Limpiar filtros
                  </button>
                </div>
              </>
            )}
          </div>
        </div>
      </div>

      {loading && (
        <div style={{ display: 'flex', justifyContent: 'center', padding: '40px 0' }}>
          <Spinner color={accent} />
        </div>
      )}

      {!loading && displayItems.length === 0 && (
        <div style={{ textAlign: 'center', color: t.textSecondary, padding: '40px 0', fontSize: 14 }}>
          {categoryFilter
            ? 'No hay movimientos con esa categoría este mes'
            : listView === 'extraordinary'
              ? 'No hay movimientos extraordinarios este mes'
              : 'No hay movimientos ordinarios este mes'}
        </div>
      )}

      <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
        {displayItems.map(item => {
          if (item.kind === 'dollar_sale') {
            const opDate = parseTxDate(item.incomeArs.date);
            const timestampLabel = opDate.toLocaleDateString('es-AR', {
              day: '2-digit',
              month: '2-digit',
              year: '2-digit',
            });
            return (
              <div
                key={`${item.expenseUsd.id}-${item.incomeArs.id}`}
                onClick={() => setSelectedDollarSale(item)}
                style={{ background: t.card, borderRadius: radius * 0.75, padding: '14px 16px', display: 'flex', alignItems: 'center', gap: 12, cursor: 'pointer' }}
              >
                <div
                  style={{
                    width: 42,
                    height: 42,
                    borderRadius: 12,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    flexShrink: 0,
                    background: '#166534',
                  }}
                >
                  <Icon name="exchange" size={18} color="#fff" />
                </div>

                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ fontSize: 14, fontWeight: 500, color: t.text, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                    Venta USD a {item.vendor}
                  </div>
                  <div style={{ marginTop: 2, display: 'flex', alignItems: 'baseline', gap: 4 }}>
                    <span style={{ fontSize: 13, fontWeight: 600, color: t.text }}>Operación cambio</span>
                    <span style={{ fontSize: 12, color: t.textSecondary }}>· {timestampLabel}</span>
                  </div>
                </div>

                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: 2 }}>
                    <div style={{ fontSize: 15, fontWeight: 600, color: accent }}>+{fmt(item.incomeArs.amount, 'ARS')}</div>
                    <div style={{ fontSize: 15, fontWeight: 600, color: t.text }}>-{fmt(item.expenseUsd.amount, 'USD')}</div>
                  </div>
                  <button
                    onClick={e => {
                      e.stopPropagation();
                      askDelete([item.expenseUsd.id, item.incomeArs.id], `la operación “Venta USD a ${item.vendor}”`);
                    }}
                    style={{ background: 'none', border: 'none', cursor: 'pointer', color: t.textSecondary, opacity: 0.5 }}
                  >
                    <Icon name="trash" size={15} />
                  </button>
                </div>
              </div>
            );
          }
          const tx = item.tx;
          const cat =
            categories.find(category => category.id === tx.category) ||
            CATEGORIES.find(category => category.id === tx.category) ||
            fallbackCategory;
          const txDate = parseTxDate(tx.date);
          const timestampLabel = txDate.toLocaleDateString('es-AR', {
            day: '2-digit',
            month: '2-digit',
            year: '2-digit',
          });

          return (
            <div
              key={tx.id}
              onClick={() => onEdit(tx)}
              style={{ background: t.card, borderRadius: radius * 0.75, padding: '14px 16px', display: 'flex', alignItems: 'center', gap: 12, cursor: 'pointer' }}
            >
              <div
                style={{
                  width: 42,
                  height: 42,
                  borderRadius: 12,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  fontSize: 20,
                  flexShrink: 0,
                  background: tx.category === 'ahorro' ? `${accent}20` : tx.type === 'income' ? `${accent}20` : `${cat.color}18`,
                }}
              >
                {tx.category === 'ahorro'
                  ? <Icon name="savings" size={22} color={accent} />
                  : tx.type === 'income' ? '💰' : cat.icon}
              </div>

              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ fontSize: 14, fontWeight: 500, color: t.text, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{tx.desc}</div>
                <div style={{ marginTop: 2, display: 'flex', alignItems: 'baseline', gap: 4 }}>
                  <span style={{ fontSize: 13, fontWeight: 600, color: t.text }}>{tx.category === 'ahorro' ? 'Ahorro' : tx.type === 'income' ? 'Ingreso' : cat.label}</span>
                  <span style={{ fontSize: 12, color: t.textSecondary }}>· {timestampLabel}</span>
                </div>
              </div>

              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <div style={{ fontSize: 16, fontWeight: 600, color: tx.type === 'income' ? accent : t.text }}>
                  {tx.type === 'income' ? '+' : '-'}
                  {fmt(tx.amount, tx.currency)}
                </div>
                <button
                  onClick={e => {
                    e.stopPropagation();
                    askDelete([tx.id], 'este movimiento');
                  }}
                  style={{ background: 'none', border: 'none', cursor: 'pointer', color: t.textSecondary, opacity: 0.5 }}
                >
                  <Icon name="trash" size={15} />
                </button>
              </div>
            </div>
          );
        })}
      </div>

      <div style={{ textAlign: 'center', color: t.textSecondary, fontSize: 11, padding: '24px 0 8px' }}>
        {APP_COMMIT}
      </div>

      {selectedDollarSale && selectedDollarSale.kind === 'dollar_sale' && (
        <div
          onClick={() => setSelectedDollarSale(null)}
          style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.45)', display: 'flex', alignItems: 'flex-end', justifyContent: 'center', zIndex: 120 }}
        >
          <div
            onClick={event => event.stopPropagation()}
            style={{ width: '100%', maxWidth: 390, margin: '0 12px 20px', background: t.card, borderRadius: radius, padding: 20, display: 'flex', flexDirection: 'column', gap: 12 }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <div style={{ fontSize: 17, fontWeight: 700, color: t.text }}>Detalle venta de dólares</div>
              <button onClick={() => setSelectedDollarSale(null)} style={{ border: 'none', background: 'none', color: t.textSecondary, cursor: 'pointer' }}>
                <Icon name="x" size={20} />
              </button>
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 14 }}>
              <span style={{ color: t.textSecondary }}>Comprador</span>
              <span style={{ color: t.text, fontWeight: 600 }}>{selectedDollarSale.vendor}</span>
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 14 }}>
              <span style={{ color: t.textSecondary }}>USD vendidos</span>
              <span style={{ color: t.text, fontWeight: 600 }}>{fmt(selectedDollarSale.expenseUsd.amount, 'USD')}</span>
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 14 }}>
              <span style={{ color: t.textSecondary }}>ARS recibidos</span>
              <span style={{ color: accent, fontWeight: 700 }}>{fmt(selectedDollarSale.incomeArs.amount, 'ARS')}</span>
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 14 }}>
              <span style={{ color: t.textSecondary }}>Tipo de cambio</span>
              <span style={{ color: t.text, fontWeight: 600 }}>
                {selectedDollarSale.expenseUsd.amount > 0
                  ? `${fmt(selectedDollarSale.incomeArs.amount / selectedDollarSale.expenseUsd.amount, 'ARS')} por USD`
                  : '—'}
              </span>
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 14 }}>
              <span style={{ color: t.textSecondary }}>Fecha</span>
              <span style={{ color: t.text, fontWeight: 600 }}>
                {new Date(selectedDollarSale.incomeArs.date).toLocaleDateString('es-AR')}
              </span>
            </div>
            <button
              onClick={() => {
                const dateLabel = new Date(selectedDollarSale.incomeArs.date).toLocaleDateString('es-AR');
                const msg = [
                  'Detalle venta de dolares',
                  `Comprador: ${selectedDollarSale.vendor}`,
                  `USD vendidos: ${fmt(selectedDollarSale.expenseUsd.amount, 'USD')}`,
                  `ARS recibidos: ${fmt(selectedDollarSale.incomeArs.amount, 'ARS')}`,
                  `Tipo de cambio: ${selectedDollarSale.expenseUsd.amount > 0 ? `${fmt(selectedDollarSale.incomeArs.amount / selectedDollarSale.expenseUsd.amount, 'ARS')} por USD` : '—'}`,
                  `Fecha: ${dateLabel}`,
                ].join('\n');
                const url = `https://wa.me/?text=${encodeURIComponent(msg)}`;
                window.open(url, '_blank', 'noopener,noreferrer');
              }}
              style={{ marginTop: 4, border: 'none', background: '#16a34a', color: '#fff', borderRadius: 10, padding: '10px 12px', cursor: 'pointer', fontWeight: 600 }}
            >
              Compartir por WhatsApp
            </button>
            <button
              onClick={() => {
                setSelectedDollarSale(null);
                askDelete(
                  [selectedDollarSale.expenseUsd.id, selectedDollarSale.incomeArs.id],
                  `la operación “Venta USD a ${selectedDollarSale.vendor}”`,
                );
              }}
              style={{ marginTop: 6, border: 'none', background: '#dc2626', color: '#fff', borderRadius: 10, padding: '10px 12px', cursor: 'pointer', fontWeight: 600 }}
            >
              Borrar operación completa
            </button>
          </div>
        </div>
      )}

      {pendingDeleteIds && (
        <div
          onClick={() => {
            setPendingDeleteIds(null);
            setPendingDeleteLabel('');
          }}
          style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.45)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 130 }}
        >
          <div
            onClick={event => event.stopPropagation()}
            style={{ width: '100%', maxWidth: 360, margin: '0 16px', background: t.card, borderRadius: radius * 0.75, padding: 16 }}
          >
            <div style={{ fontSize: 15, fontWeight: 700, color: t.text, marginBottom: 8 }}>Confirmar borrado</div>
            <div style={{ fontSize: 13, color: t.textSecondary, marginBottom: 14 }}>
              ¿Seguro que querés borrar {pendingDeleteLabel || 'este elemento'}? Esta acción no se puede deshacer.
            </div>
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
              <button
                onClick={() => {
                  setPendingDeleteIds(null);
                  setPendingDeleteLabel('');
                }}
                style={{ border: 'none', background: t.inputBg, color: t.textSecondary, borderRadius: 8, padding: '7px 12px', cursor: 'pointer' }}
              >
                Cancelar
              </button>
              <button
                onClick={() => {
                  onDelete(pendingDeleteIds);
                  setPendingDeleteIds(null);
                  setPendingDeleteLabel('');
                }}
                style={{ border: 'none', background: '#dc2626', color: '#fff', borderRadius: 8, padding: '7px 12px', cursor: 'pointer' }}
              >
                Borrar
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
