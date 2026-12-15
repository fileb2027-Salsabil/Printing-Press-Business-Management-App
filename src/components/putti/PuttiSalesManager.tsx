import React, { useState, useEffect } from 'react';
import { useDatabase } from '../../context/DatabaseContext';
import { PuttiCategory, PuttiSaleRecord, PuttiBuyerAdvance } from '../../types';
import {
  calculatePuttiSale,
  formatCurrency,
  formatDate,
} from '../../utils/calculations';
import { matchesAnyField, matchesBilingualSearch } from '../../utils/bilingualSearch';
import { translations } from '../../utils/i18n';
import { PrintHeader, PrintSignatures, PrintAmountInWords, triggerPrint } from '../common/PrintHeader';
import { ConfirmModal } from '../common/ConfirmModal';
import { DuplicateConfirmModal } from '../common/DuplicateConfirmModal';
import { SmartNumberInput } from '../common/SmartNumberInput';
import { DuplicateMatchItem, isSameNormalized } from '../../utils/duplicateCheck';
import { SectorChartPanel, HorizontalBarList, DonutChartCard } from '../common/SectorCharts';
import {
  Boxes,
  Plus,
  Search,
  Printer,
  Trash2,
  Calendar,
  Banknote,
  ArrowLeft,
  Wallet,
  AlertCircle,
  CheckCircle2,
  X,
  History,
  Edit2,
} from 'lucide-react';

const STORAGE_KEY_PUTTI_ADVANCES = 'makkah_putti_buyer_advances';

export const PuttiSalesManager: React.FC = () => {
  const { db, addPuttiSale, updatePuttiSale, deletePuttiSale, updateSettings, isReadOnly } = useDatabase();
  const lang = db.settings.language;
  const t = translations[lang];

  const today = new Date().toISOString().split('T')[0];
  const [search, setSearch] = useState('');
  const [dateFilter, setDateFilter] = useState('');
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingSale, setEditingSale] = useState<PuttiSaleRecord | null>(null);
  const [isBuyerDropdownOpen, setIsBuyerDropdownOpen] = useState(false);
  const [puttiCatSearch, setPuttiCatSearch] = useState('');
  const [isPuttiCatDropdownOpen, setIsPuttiCatDropdownOpen] = useState(false);
  const [isAdvBuyerDropdownOpen, setIsAdvBuyerDropdownOpen] = useState(false);
  const [selectedPuttiSlip, setSelectedPuttiSlip] = useState<PuttiSaleRecord | null>(null);
  const [saleSuccessMessage, setSaleSuccessMessage] = useState('');
  const [advanceSuccessMessage, setAdvanceSuccessMessage] = useState('');
  const [duplicateMatches, setDuplicateMatches] = useState<DuplicateMatchItem[]>([]);
  const [duplicateModalTitle, setDuplicateModalTitle] = useState<string | undefined>(undefined);
  const [duplicateModalSubtitle, setDuplicateModalSubtitle] = useState<string | undefined>(undefined);
  const [pendingDuplicateAction, setPendingDuplicateAction] = useState<(() => void) | null>(null);

  // Deletion modals
  const [saleToDelete, setSaleToDelete] = useState<PuttiSaleRecord | null>(null);
  const [advanceToDelete, setAdvanceToDelete] = useState<PuttiBuyerAdvance | null>(null);

  // Putti Buyer Advances state
  const [puttiAdvances, setPuttiAdvances] = useState<PuttiBuyerAdvance[]>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY_PUTTI_ADVANCES);
      return saved ? JSON.parse(saved) : [];
    } catch {
      return [];
    }
  });

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY_PUTTI_ADVANCES, JSON.stringify(puttiAdvances));
    } catch (e) {
      console.error('Failed to save putti advances', e);
    }
  }, [puttiAdvances]);

  // Modal for adding/editing advance from Putti buyer
  const [isAdvanceModalOpen, setIsAdvanceModalOpen] = useState(false);
  const [editingAdvance, setEditingAdvance] = useState<PuttiBuyerAdvance | null>(null);
  const [isAdvanceListModalOpen, setIsAdvanceListModalOpen] = useState(false);
  const [advanceForm, setAdvanceForm] = useState({
    buyerName: '',
    date: today,
    amount: 1000,
    paymentMethod: 'cash',
    notes: '',
  });

  const defaultCategories: PuttiCategory[] = [
    'সাদা',
    'সাদা-২',
    'নিউজ',
    'নিউজ-২',
    'খাস্তা',
    'মলাট',
    '২নং',
  ];

  const categories: PuttiCategory[] = Array.from(
    new Set([
      ...defaultCategories,
      ...(db.settings.customPuttiCategories || []),
      ...db.puttiSales.map((s) => s.category).filter(Boolean),
    ])
  );

  const trimmedPuttiCatSearch = puttiCatSearch.trim();
  const matchingPuttiCategories = trimmedPuttiCatSearch
    ? categories.filter((c) => matchesBilingualSearch(c, trimmedPuttiCatSearch))
    : [];
  const hasExactPuttiCatMatch = trimmedPuttiCatSearch
    ? categories.some((c) => c.toLowerCase() === trimmedPuttiCatSearch.toLowerCase())
    : false;

  const handleAddCustomPuttiCategory = (newCatRaw: string) => {
    const cleanCat = newCatRaw.trim();
    if (!cleanCat) return;
    const existingCustom = db.settings.customPuttiCategories || [];
    if (!categories.some((c) => c.toLowerCase() === cleanCat.toLowerCase())) {
      updateSettings({ customPuttiCategories: [...existingCustom, cleanCat] });
    }
    setForm((prev) => ({ ...prev, category: cleanCat }));
    setPuttiCatSearch('');
    setIsPuttiCatDropdownOpen(false);
  };

  // Sale Entry Form
  const [form, setForm] = useState({
    date: today,
    category: 'সাদা' as PuttiCategory,
    quantityKg: 100,
    ratePerKg: 40,
    buyerName: '',
    sellerName: db.settings.manager?.name || 'ম্যানেজার',
    deductAdvance: true,
    customAdvanceToDeduct: 0,
    paymentMethodChoice: 'cash' as 'cash' | 'due' | 'partial',
    cashAmount: 0,
    notes: '',
  });

  const grossSale = Math.round(form.quantityKg * form.ratePerKg);

  // Calculate available advance for a specific buyer
  const getBuyerAdvanceBalance = (buyerName: string, excludeSaleId?: string): number => {
    if (!buyerName.trim()) return 0;
    const normalized = buyerName.trim().toLowerCase();

    // Total advance taken from this buyer
    const totalAdvancesTaken = puttiAdvances
      .filter((a) => a.buyerName.trim().toLowerCase() === normalized)
      .reduce((s, a) => s + a.amount, 0);

    // Total advance deducted in earlier sales to this buyer
    const totalDeductedInSales = db.puttiSales
      .filter((s) => s.id !== excludeSaleId && s.buyerName.trim().toLowerCase() === normalized)
      .reduce((s, r) => s + (r.advanceReceived || 0), 0);

    return Math.max(0, totalAdvancesTaken - totalDeductedInSales);
  };

  const buyerAvailableAdvance = getBuyerAdvanceBalance(form.buyerName, editingSale?.id);

  // Auto-calculated advance deduction and cash/due
  const calculatedAdvanceDeduction = form.deductAdvance
    ? Math.min(grossSale, buyerAvailableAdvance)
    : Math.min(form.customAdvanceToDeduct, buyerAvailableAdvance, grossSale);

  const remainingAfterAdvance = Math.max(0, grossSale - calculatedAdvanceDeduction);

  const finalCashReceived =
    remainingAfterAdvance === 0
      ? 0
      : form.paymentMethodChoice === 'cash'
      ? remainingAfterAdvance
      : form.paymentMethodChoice === 'due'
      ? 0
      : Math.min(form.cashAmount, remainingAfterAdvance);

  const finalOutstandingDue = Math.max(0, remainingAfterAdvance - finalCashReceived);

  // Get distinct list of existing buyers
  const existingBuyers = Array.from(
    new Set([
      ...puttiAdvances.map((a) => a.buyerName.trim()),
      ...db.puttiSales.map((s) => s.buyerName.trim()),
    ])
  ).filter(Boolean);

  const handleOpenModal = (sale?: PuttiSaleRecord) => {
    if (isReadOnly) return;
    setSaleSuccessMessage('');
    setIsBuyerDropdownOpen(false);
    setPuttiCatSearch('');
    setIsPuttiCatDropdownOpen(false);
    if (sale) {
      setEditingSale(sale);
      const hasCash = (sale.cashReceived || 0) > 0;
      const hasDue = (sale.outstandingDue || 0) > 0;
      const paymentChoice: 'cash' | 'due' | 'partial' =
        hasCash && !hasDue ? 'cash' : !hasCash && hasDue ? 'due' : hasCash && hasDue ? 'partial' : 'cash';
      setForm({
        date: sale.date,
        category: sale.category,
        quantityKg: sale.quantityKg,
        ratePerKg: sale.ratePerKg,
        buyerName: sale.buyerName || '',
        sellerName: sale.sellerName || db.settings.manager?.name || 'ম্যানেজার',
        deductAdvance: (sale.advanceReceived || 0) > 0,
        customAdvanceToDeduct: 0,
        paymentMethodChoice: paymentChoice,
        cashAmount: sale.cashReceived || 0,
        notes: sale.notes || '',
      });
    } else {
      setEditingSale(null);
      setForm({
        date: today,
        category: 'সাদা',
        quantityKg: 100,
        ratePerKg: 40,
        buyerName: '',
        sellerName: db.settings.manager?.name || 'ম্যানেজার',
        deductAdvance: true,
        customAdvanceToDeduct: 0,
        paymentMethodChoice: 'cash',
        cashAmount: 0,
        notes: '',
      });
    }
    setIsModalOpen(true);
  };

  const handleSaveSale = (e: React.FormEvent) => {
    e.preventDefault();
    if (isReadOnly) return;
    if (form.quantityKg <= 0 || form.ratePerKg <= 0) {
      return;
    }

    const bName = form.buyerName.trim() || 'সাধারণ ক্রেতা';
    const advDeducted = calculatedAdvanceDeduction;
    const cashRec = finalCashReceived;
    const outDue = finalOutstandingDue;

    let finalPaymentMethod = 'cash';
    let settlementMode: 'advance' | 'cash' | 'due' | 'mixed' = 'cash';

    if (advDeducted >= grossSale) {
      finalPaymentMethod = 'advance';
      settlementMode = 'advance';
    } else if (advDeducted > 0 && outDue > 0) {
      finalPaymentMethod = 'mixed';
      settlementMode = 'mixed';
    } else if (outDue > 0 && cashRec === 0) {
      finalPaymentMethod = 'due';
      settlementMode = 'due';
    } else if (cashRec > 0 && outDue > 0) {
      finalPaymentMethod = 'mixed';
      settlementMode = 'mixed';
    } else {
      finalPaymentMethod = 'cash';
      settlementMode = 'cash';
    }

    const payload = {
      date: form.date,
      category: form.category,
      quantityKg: form.quantityKg,
      ratePerKg: form.ratePerKg,
      grossSale,
      buyerName: bName,
      sellerName: form.sellerName || 'প্রেস ম্যানেজার',
      advanceReceived: advDeducted,
      cashReceived: cashRec,
      outstandingDue: outDue,
      paymentMethod: finalPaymentMethod,
      settlementMode,
      notes: form.notes,
    };

    if (editingSale) {
      updatePuttiSale(editingSale.id, payload);
      setIsModalOpen(false);
      setEditingSale(null);
    } else {
      const executeCreateSale = () => {
        addPuttiSale(payload);
        setSaleSuccessMessage(`পট্টি বিক্রি সফলভাবে সংরক্ষিত হয়েছে (${form.quantityKg} কেজি)! নতুন এন্ট্রি করতে পারেন।`);
        setForm((prev) => ({
          ...prev,
          quantityKg: 100,
          notes: '',
          customAdvanceToDeduct: 0,
          cashAmount: 0,
        }));
      };

      const matches: DuplicateMatchItem[] = db.puttiSales
        .filter((s) => s.date === payload.date && isSameNormalized(s.category, payload.category))
        .map((s) => ({
          id: s.id,
          date: s.date,
          name: `${s.category} — ${s.buyerName}`,
          detail: `${s.quantityKg} কেজি × ৳${s.ratePerKg}`,
          amountText: formatCurrency(s.grossSale, lang),
        }));

      if (matches.length > 0) {
        setDuplicateModalTitle('সতর্কতা: একই তারিখে একই ধরনের পট্টি রয়েছে!');
        setDuplicateModalSubtitle(
          'একই তারিখে একই পট্টির ধরন আগে থেকেই এন্ট্রি করা আছে। ভুলে ২য় বার এন্ট্রি হওয়া থেকে বাঁচতে নিচের তথ্য দেখে নিশ্চিত করুন আপনি কি পুনরায় এন্ট্রি করতে চান?'
        );
        setDuplicateMatches(matches);
        setPendingDuplicateAction(() => executeCreateSale);
        return;
      }

      executeCreateSale();
    }
  };

  const handleOpenNewAdvance = () => {
    if (isReadOnly) return;
    setEditingAdvance(null);
    setAdvanceSuccessMessage('');
    setAdvanceForm({
      buyerName: '',
      date: today,
      amount: 1000,
      paymentMethod: 'cash',
      notes: '',
    });
    setIsAdvanceModalOpen(true);
  };

  const handleOpenEditAdvance = (adv: PuttiBuyerAdvance) => {
    if (isReadOnly) return;
    setEditingAdvance(adv);
    setAdvanceSuccessMessage('');
    setAdvanceForm({
      buyerName: adv.buyerName,
      date: adv.date,
      amount: adv.amount,
      paymentMethod: adv.paymentMethod || 'cash',
      notes: adv.notes || '',
    });
    setIsAdvanceModalOpen(true);
  };

  const handleSaveAdvance = (e: React.FormEvent) => {
    e.preventDefault();
    if (isReadOnly) return;
    if (!advanceForm.buyerName.trim() || advanceForm.amount <= 0) return;

    if (editingAdvance) {
      setPuttiAdvances((prev) =>
        prev.map((a) =>
          a.id === editingAdvance.id
            ? {
                ...a,
                date: advanceForm.date,
                buyerName: advanceForm.buyerName.trim(),
                amount: advanceForm.amount,
                paymentMethod: advanceForm.paymentMethod,
                notes: advanceForm.notes,
              }
            : a
        )
      );
      setIsAdvanceModalOpen(false);
      setEditingAdvance(null);
      setAdvanceSuccessMessage('');
      return;
    }

    const executeCreateAdvance = () => {
      const newAdvance: PuttiBuyerAdvance = {
        id: `padv_${Date.now()}_${Math.random().toString(36).substr(2, 4)}`,
        date: advanceForm.date,
        buyerName: advanceForm.buyerName.trim(),
        amount: advanceForm.amount,
        paymentMethod: advanceForm.paymentMethod,
        notes: advanceForm.notes,
        createdAt: new Date().toISOString(),
      };

      setPuttiAdvances((prev) => [newAdvance, ...prev]);
      setAdvanceSuccessMessage(`ক্রেতা "${advanceForm.buyerName}" এর অগ্রিম জমা সফলভাবে সংরক্ষিত হয়েছে (${formatCurrency(advanceForm.amount, lang)})!`);
      setAdvanceForm({
        buyerName: '',
        date: today,
        amount: 1000,
        paymentMethod: 'cash',
        notes: '',
      });
    };

    const matches: DuplicateMatchItem[] = puttiAdvances
      .filter(
        (a) =>
          a.date === advanceForm.date &&
          isSameNormalized(a.buyerName, advanceForm.buyerName)
      )
      .map((a) => ({
        id: a.id,
        date: a.date,
        name: a.buyerName,
        detail: `পট্টি অগ্রিম (${a.paymentMethod})`,
        amountText: formatCurrency(a.amount, lang),
      }));

    if (matches.length > 0) {
      setDuplicateModalTitle(undefined);
      setDuplicateModalSubtitle(undefined);
      setDuplicateMatches(matches);
      setPendingDuplicateAction(() => executeCreateAdvance);
      return;
    }

    executeCreateAdvance();
  };

  const filteredSales = db.puttiSales.filter((s) => {
    const matchDate = dateFilter ? s.date === dateFilter : true;
    const matchSearch = search
      ? matchesAnyField([s.category, s.buyerName, s.sellerName], search)
      : true;
    return matchDate && matchSearch;
  });

  const totalKg = filteredSales.reduce((s, r) => s + r.quantityKg, 0);
  const totalGross = filteredSales.reduce((s, r) => s + r.grossSale, 0);
  const totalAdvances = filteredSales.reduce((s, r) => s + (r.advanceReceived || 0), 0);
  const totalCashCollected = filteredSales.reduce((s, r) => s + (r.cashReceived || 0), 0);
  const totalDues = filteredSales.reduce((s, r) => s + r.outstandingDue, 0);

  // Total advance deposits collected from buyers overall
  const totalBuyerAdvancePool = puttiAdvances.reduce((s, a) => s + a.amount, 0);
  const totalAdvanceDeductedAll = db.puttiSales.reduce((s, r) => s + (r.advanceReceived || 0), 0);
  const totalRemainingAdvancePool = Math.max(0, totalBuyerAdvancePool - totalAdvanceDeductedAll);

  // Printable slip view
  if (selectedPuttiSlip) {
    const isFullAdvance = (selectedPuttiSlip.advanceReceived || 0) >= selectedPuttiSlip.grossSale;
    const isFullCash = (selectedPuttiSlip.cashReceived || 0) >= selectedPuttiSlip.grossSale;
    const isFullDue = selectedPuttiSlip.outstandingDue >= selectedPuttiSlip.grossSale;

    return (
      <div className="space-y-6">
        <div className="no-print flex items-center justify-between">
          <button
            onClick={() => setSelectedPuttiSlip(null)}
            className="flex items-center space-x-2 text-xs font-bold text-slate-600 hover:text-slate-900 bg-white border border-slate-300 px-3 py-2 rounded-lg"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>পট্টি বিক্রির তালিকায় ফিরে যান</span>
          </button>

          <button
            onClick={() => triggerPrint()}
            className="px-4 py-2 bg-emerald-700 hover:bg-emerald-800 text-white rounded-lg text-xs font-bold flex items-center space-x-1.5 shadow-xs"
          >
            <Printer className="w-4 h-4" />
            <span>পট্টি স্লিপ প্রিন্ট করুন</span>
          </button>
        </div>

        {/* Printable Putti Slip */}
        <div className="bg-white rounded-2xl border border-slate-200 p-8 shadow-xs max-w-2xl mx-auto print-container">
          <PrintHeader
            title="পট্টি বিক্রির ক্যাশ মেমো / রসিদ (PUTTI SALES SLIP)"
            documentNo={`PUTTI-${selectedPuttiSlip.id.slice(-6)}`}
            date={selectedPuttiSlip.date}
          />

          <div className="my-6 space-y-3.5 text-xs text-slate-800 border p-5 rounded-xl bg-slate-50/50">
            <div className="flex justify-between border-b pb-2">
              <span className="text-slate-500 font-semibold">ক্রেতার নাম / পট্টি ওয়ালা:</span>
              <span className="font-bold text-slate-900 text-sm">
                {selectedPuttiSlip.buyerName || 'সাধারণ ক্রেতা'}
              </span>
            </div>
            <div className="flex justify-between border-b pb-2">
              <span className="text-slate-500 font-semibold">বিক্রয় প্রতিনিধির নাম:</span>
              <span className="font-semibold">{selectedPuttiSlip.sellerName}</span>
            </div>
            <div className="flex justify-between border-b pb-2">
              <span className="text-slate-500 font-semibold">বিক্রির তারিখ:</span>
              <span className="font-bold">{formatDate(selectedPuttiSlip.date, lang)}</span>
            </div>
            <div className="flex justify-between border-b pb-2">
              <span className="text-slate-500 font-semibold">পট্টির বিবরণ / ক্যাটাগরি:</span>
              <span className="font-bold text-emerald-800 text-sm">{selectedPuttiSlip.category}</span>
            </div>
            <div className="flex justify-between border-b pb-2">
              <span className="text-slate-500 font-semibold">পরিমাণ (ওজন):</span>
              <span className="font-bold text-sm text-slate-900">{selectedPuttiSlip.quantityKg} কেজি</span>
            </div>
            <div className="flex justify-between border-b pb-2">
              <span className="text-slate-500 font-semibold">প্রতি কেজির বিক্রয় দর:</span>
              <span className="font-bold">৳ {selectedPuttiSlip.ratePerKg} / কেজি</span>
            </div>
            <div className="flex justify-between border-b pb-2">
              <span className="text-slate-500 font-semibold">মোট বিক্রয় মূল্য (Gross):</span>
              <span className="text-base font-black text-slate-900">
                {formatCurrency(selectedPuttiSlip.grossSale, lang)}
              </span>
            </div>

            {/* Advance deduction details */}
            {(selectedPuttiSlip.advanceReceived || 0) > 0 && (
              <div className="flex justify-between border-b pb-2 text-indigo-700 bg-indigo-50/50 p-2 rounded">
                <span className="font-bold">পট্টি ওয়ালার জমা অগ্রিম থেকে কর্তন:</span>
                <span className="font-black text-sm">
                  - {formatCurrency(selectedPuttiSlip.advanceReceived, lang)}
                </span>
              </div>
            )}

            {/* Direct cash paid */}
            {(selectedPuttiSlip.cashReceived || 0) > 0 && (
              <div className="flex justify-between border-b pb-2 text-emerald-700 bg-emerald-50/50 p-2 rounded">
                <span className="font-bold">সরাসরি নগদ আদায়:</span>
                <span className="font-black text-sm">
                  - {formatCurrency(selectedPuttiSlip.cashReceived || 0, lang)}
                </span>
              </div>
            )}

            {/* Remaining due */}
            <div className="flex justify-between border-b pb-2 text-amber-800 font-black pt-1">
              <span>অবশিষ্ট বাকী (Due):</span>
              <span className="text-base">
                {formatCurrency(selectedPuttiSlip.outstandingDue, lang)}
              </span>
            </div>

            <div className="flex justify-between items-center pt-1 text-slate-600">
              <span className="font-semibold">পরিশোধের অবস্থা:</span>
              <span className="font-bold px-2 py-0.5 rounded bg-slate-100 text-slate-800 border">
                {isFullAdvance
                  ? 'জমা অগ্রিম থেকে সম্পূর্ণ পরিশোধিত'
                  : isFullCash
                  ? 'নগদে সম্পূর্ণ পরিশোধিত'
                  : isFullDue
                  ? 'সম্পূর্ণ বাকীতে বিক্রয়'
                  : 'অগ্রিম ও আংশিক সমন্বিত'}
              </span>
            </div>

            {selectedPuttiSlip.notes && (
              <div className="flex justify-between pt-1 border-t">
                <span className="text-slate-500 font-semibold">মন্তব্য / নোট:</span>
                <span className="font-medium text-slate-700">{selectedPuttiSlip.notes}</span>
              </div>
            )}
          </div>

          <PrintAmountInWords amount={selectedPuttiSlip.grossSale} lang={lang} />
          <PrintSignatures />
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="no-print flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
        <div>
          <h2 className="text-xl font-bold text-slate-900">{t.puttiSalesTitle}</h2>
          <p className="text-xs text-slate-500">
            কাগজের পট্টি ও ওয়েস্টেজ স্ক্র্যাপ বিক্রয় হিসাব, পট্টি ওয়ালার অগ্রিম ও নগদ/বাকী সমন্বয়
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          {!isReadOnly && (
            <button
              onClick={handleOpenNewAdvance}
              className="px-3.5 py-2 bg-indigo-700 hover:bg-indigo-800 text-white rounded-xl text-xs font-bold flex items-center space-x-1.5 shadow-xs transition"
            >
              <Wallet className="w-4 h-4" />
              <span>পট্টি ওয়ালার অগ্রিম জমা</span>
            </button>
          )}
          <button
            onClick={() => setIsAdvanceListModalOpen(true)}
            className="px-3.5 py-2 bg-white hover:bg-slate-50 text-indigo-900 border border-indigo-200 rounded-xl text-xs font-bold flex items-center space-x-1.5 transition"
          >
            <History className="w-4 h-4 text-indigo-600" />
            <span>অগ্রিম লেজার ({puttiAdvances.length})</span>
          </button>
          {!isReadOnly && (
            <button
              onClick={() => handleOpenModal()}
              className="px-4 py-2 bg-emerald-700 hover:bg-emerald-800 text-white rounded-xl text-xs font-bold flex items-center space-x-2 shadow-xs transition"
            >
              <Plus className="w-4 h-4" />
              <span>{t.addPuttiSale}</span>
            </button>
          )}
          <button
            onClick={() => triggerPrint()}
            className="px-3 py-2 bg-slate-800 hover:bg-slate-900 text-white rounded-xl text-xs font-bold flex items-center space-x-1.5"
          >
            <Printer className="w-4 h-4" />
            <span>প্রিন্ট শিট</span>
          </button>
        </div>
      </div>

      <div className="print-only">
        <PrintHeader
          title="পট্টি বিক্রির হিসাব বিবরণী (Putti / Scrap Sales Sheet)"
          subtitle={`মোট বিক্রি: ${totalKg} কেজি | মোট টাকা: ${formatCurrency(totalGross, lang)} | অগ্রিম কর্তন: ${formatCurrency(totalAdvances, lang)} | নগদ আদায়: ${formatCurrency(totalCashCollected, lang)} | বকেয়া: ${formatCurrency(totalDues, lang)}`}
        />
      </div>

      {/* Summary KPI Cards */}
      <div className="no-print grid grid-cols-2 sm:grid-cols-4 gap-3">
        <div className="bg-white p-3.5 rounded-2xl border border-slate-200 shadow-xs">
          <span className="text-[11px] text-slate-500 font-bold block">মোট পট্টি বিক্রি</span>
          <span className="text-lg font-black text-slate-900 mt-1 block">
            {formatCurrency(totalGross, lang)}
          </span>
          <span className="text-[10px] text-slate-400 font-semibold">{totalKg} কেজি স্ক্র্যাপ</span>
        </div>
        <div className="bg-white p-3.5 rounded-2xl border border-indigo-200 bg-indigo-50/20 shadow-xs">
          <span className="text-[11px] text-indigo-700 font-bold block">জমা অগ্রিম থেকে কর্তন</span>
          <span className="text-lg font-black text-indigo-900 mt-1 block">
            {formatCurrency(totalAdvances, lang)}
          </span>
          <span className="text-[10px] text-indigo-600 font-semibold">
            অবশিষ্ট অগ্রিম তহবিল: {formatCurrency(totalRemainingAdvancePool, lang)}
          </span>
        </div>
        <div className="bg-white p-3.5 rounded-2xl border border-emerald-200 bg-emerald-50/20 shadow-xs">
          <span className="text-[11px] text-emerald-700 font-bold block">সরাসরি নগদ আদায়</span>
          <span className="text-lg font-black text-emerald-900 mt-1 block">
            {formatCurrency(totalCashCollected, lang)}
          </span>
          <span className="text-[10px] text-emerald-600 font-semibold">ক্যাশ মেমো থেকে সরাসরি প্রাপ্ত</span>
        </div>
        <div className="bg-white p-3.5 rounded-2xl border border-amber-200 bg-amber-50/20 shadow-xs">
          <span className="text-[11px] text-amber-700 font-bold block">মোট অবশিষ্ট বাকি পাওনা</span>
          <span className="text-lg font-black text-amber-800 mt-1 block">
            {formatCurrency(totalDues, lang)}
          </span>
          <span className="text-[10px] text-amber-600 font-semibold">পরবর্তীতে আদায়যোগ্য</span>
        </div>
      </div>

      {/* Visual Analytics */}
      <SectorChartPanel
        title="পট্টি বিক্রি ও আদায়ের গ্রাফ চিত্র"
        subtitle="ক্যাটাগরি অনুযায়ী বিক্রির পরিমাণ (কেজি) এবং নগদ-অগ্রিম-বকেয়া বিভাজন"
        className="no-print"
      >
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <HorizontalBarList
            title="ধরন অনুযায়ী পট্টি বিক্রি (কেজি)"
            data={Object.entries(
              filteredSales.reduce((acc: Record<string, number>, r) => {
                acc[r.category] = (acc[r.category] || 0) + (r.quantityKg || 0);
                return acc;
              }, {})
            ).map(([label, value]) => ({ label, value }))}
            unitSuffix="কেজি"
            barColor="#0284c7"
            lang={lang}
          />
          <DonutChartCard
            title="বিক্রয়ের টাকা সমন্বয় (অগ্রিম / নগদ / বাকি)"
            centerLabel="মোট বিক্রি"
            valueType="currency"
            lang={lang}
            slices={[
              { label: 'অগ্রিম থেকে কর্তন', value: totalAdvances, color: '#4f46e5' },
              { label: 'নগদ আদায়', value: totalCashCollected, color: '#059669' },
              { label: 'অবশিষ্ট বাকি', value: totalDues, color: '#d97706' },
            ]}
          />
        </div>
      </SectorChartPanel>

      {/* Filter Bar */}
      <div className="no-print bg-white p-3 rounded-2xl border border-slate-200 shadow-xs flex flex-wrap gap-3 items-center">
        <div className="flex-1 min-w-[200px] flex items-center space-x-2 px-2">
          <Search className="w-4 h-4 text-slate-400" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="পট্টির ধরন, ক্রেতা বা বিক্রেতার নাম..."
            className="w-full text-xs outline-none bg-transparent"
          />
        </div>

        <div className="flex items-center space-x-2 border-l pl-3">
          <Calendar className="w-3.5 h-3.5 text-slate-400" />
          <input
            type="date"
            value={dateFilter}
            onChange={(e) => setDateFilter(e.target.value)}
            className="text-xs border rounded p-1"
          />
          {dateFilter && (
            <button onClick={() => setDateFilter('')} className="text-[10px] text-slate-500 underline">
              সব তারিখ
            </button>
          )}
        </div>
      </div>

      {/* Sales Table */}
      <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden shadow-xs">
        <div className="overflow-x-auto">
          <table className="w-full text-[11px] sm:text-xs text-left">
            <thead className="bg-slate-100 text-slate-700 font-bold border-b">
              <tr>
                <th className="px-2 py-2.5">তারিখ</th>
                <th className="px-2 py-2.5">পট্টির ধরন ও ক্রেতা</th>
                <th className="px-2 py-2.5 text-center">পরিমাণ ও দর</th>
                <th className="px-2 py-2.5 text-right font-black">মোট বিক্রি (৳)</th>
                <th className="px-2 py-2.5 text-right text-indigo-700">অগ্রিম কর্তন</th>
                <th className="px-2 py-2.5 text-right text-emerald-700">নগদ আদায়</th>
                <th className="px-2 py-2.5 text-right text-amber-700">বাকি ও অবস্থা</th>
                <th className="px-2 py-2.5 text-right no-print">অ্যাকশন</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 font-medium">
              {filteredSales.length === 0 ? (
                <tr>
                  <td colSpan={8} className="p-8 text-center text-slate-400">
                    কোনো পট্টি বিক্রির রেকর্ড নেই।
                  </td>
                </tr>
              ) : (
                filteredSales.map((s) => {
                  const isFullAdvance = (s.advanceReceived || 0) >= s.grossSale;
                  const isFullCash = (s.cashReceived || 0) >= s.grossSale;
                  const isFullDue = s.outstandingDue >= s.grossSale;

                  return (
                    <tr key={s.id} className="hover:bg-slate-50 transition">
                      <td className="px-2 py-2.5 whitespace-nowrap">{formatDate(s.date, lang)}</td>
                      <td className="px-2 py-2.5">
                        <div className="inline-flex items-center px-2.5 py-0.5 rounded-lg bg-teal-50 text-teal-900 border border-teal-300 text-xs sm:text-sm font-black tracking-tight shadow-2xs">
                          {s.category}
                        </div>
                        <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 mt-1 text-[10.5px] text-slate-500 font-medium">
                          <span className="font-semibold text-slate-700">{s.buyerName}</span>
                          <span className="text-slate-400">• অগ্রিম: ৳{getBuyerAdvanceBalance(s.buyerName)}</span>
                        </div>
                      </td>
                      <td className="px-2 py-2.5 text-center whitespace-nowrap">
                        <span className="font-bold text-slate-900 block">{s.quantityKg} কেজি</span>
                        <span className="text-[10px] text-slate-500 font-mono block">৳{s.ratePerKg}/কেজি</span>
                      </td>
                      <td className="px-2 py-2.5 text-right font-black text-slate-900 whitespace-nowrap">
                        {formatCurrency(s.grossSale, lang)}
                      </td>
                      <td className="px-2 py-2.5 text-right text-indigo-700 font-bold whitespace-nowrap">
                        {s.advanceReceived > 0 ? `- ${formatCurrency(s.advanceReceived, lang)}` : '-'}
                      </td>
                      <td className="px-2 py-2.5 text-right text-emerald-700 font-bold whitespace-nowrap">
                        {s.cashReceived && s.cashReceived > 0 ? formatCurrency(s.cashReceived, lang) : '-'}
                      </td>
                      <td className="px-2 py-2.5 text-right">
                        <span className="text-amber-700 font-black block whitespace-nowrap">
                          {s.outstandingDue > 0 ? formatCurrency(s.outstandingDue, lang) : '-'}
                        </span>
                        <span
                          className={`inline-block mt-0.5 px-1.5 py-0.2 rounded text-[10px] font-bold ${
                            isFullAdvance
                              ? 'bg-indigo-100 text-indigo-800'
                              : isFullCash
                              ? 'bg-emerald-100 text-emerald-800'
                              : isFullDue
                              ? 'bg-rose-100 text-rose-800'
                              : 'bg-amber-100 text-amber-800'
                          }`}
                        >
                          {isFullAdvance
                            ? 'অগ্রিম কর্তন'
                            : isFullCash
                            ? 'নগদ আদায়'
                            : isFullDue
                            ? 'বাকী'
                            : 'অগ্রিম ও নগদ/বাকী'}
                        </span>
                      </td>
                      <td className="px-2 py-2.5 text-right no-print">
                        <div className="flex justify-end space-x-0.5">
                          <button
                            onClick={() => setSelectedPuttiSlip(s)}
                            className="p-1.5 text-emerald-700 hover:text-emerald-900 hover:bg-emerald-50 rounded"
                            title="পট্টি স্লিপ দেখুন ও প্রিন্ট করুন"
                          >
                            <Printer className="w-3.5 h-3.5" />
                          </button>
                          {!isReadOnly && (
                            <>
                              <button
                                onClick={() => handleOpenModal(s)}
                                className="p-1.5 text-blue-600 hover:text-blue-800 hover:bg-blue-50 rounded"
                                title="এডিট / সংশোধন করুন"
                              >
                                <Edit2 className="w-3.5 h-3.5" />
                              </button>
                              <button
                                onClick={() => setSaleToDelete(s)}
                                className="p-1.5 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded"
                                title="মুছুন"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
            <tfoot className="bg-slate-100 font-bold border-t text-slate-900">
              <tr>
                <td colSpan={2} className="px-2 py-2.5 text-right">সর্বমোট:</td>
                <td className="px-2 py-2.5 text-center whitespace-nowrap">{totalKg} কেজি</td>
                <td className="px-2 py-2.5 text-right text-slate-900 font-black text-sm whitespace-nowrap">
                  {formatCurrency(totalGross, lang)}
                </td>
                <td className="px-2 py-2.5 text-right text-indigo-700 whitespace-nowrap">{formatCurrency(totalAdvances, lang)}</td>
                <td className="px-2 py-2.5 text-right text-emerald-700 whitespace-nowrap">{formatCurrency(totalCashCollected, lang)}</td>
                <td className="px-2 py-2.5 text-right text-amber-700 whitespace-nowrap">{formatCurrency(totalDues, lang)}</td>
                <td className="px-2 py-2.5 no-print"></td>
              </tr>
            </tfoot>
          </table>
        </div>

        <div className="print-only p-4">
          <PrintSignatures />
        </div>
      </div>

      {/* Modal: Add Advance from Putti Wala */}
      {isAdvanceModalOpen && (
        <div className="fixed inset-0 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-2 sm:p-4 z-[60] overflow-y-auto">
          <div className="bg-white rounded-2xl max-w-xl w-full p-4 shadow-2xl border space-y-2.5 my-auto max-h-[95vh] overflow-y-auto">
            <div className="flex items-center justify-between pb-2 border-b">
              <h3 className="text-sm font-bold text-slate-900 flex items-center space-x-2">
                <Wallet className="w-4 h-4 text-indigo-600" />
                <span>{editingAdvance ? 'পট্টি ওয়ালার অগ্রিম সংশোধন' : 'পট্টি ওয়ালার থেকে অগ্রিম গ্রহণ'}</span>
              </h3>
              <button
                onClick={() => {
                  setIsAdvanceModalOpen(false);
                  setEditingAdvance(null);
                  setAdvanceSuccessMessage('');
                }}
                className="text-slate-400 hover:text-slate-600 p-1 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {advanceSuccessMessage && (
              <div className="p-2 bg-emerald-50 border border-emerald-300 text-emerald-800 rounded-xl text-xs font-bold flex items-center space-x-2">
                <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                <span>{advanceSuccessMessage}</span>
              </div>
            )}

            <form onSubmit={handleSaveAdvance} className="space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div
                  className="relative"
                  onBlur={(e) => {
                    const root = e.currentTarget;
                    setTimeout(() => {
                      if (!root.contains(document.activeElement)) {
                        setIsAdvBuyerDropdownOpen(false);
                      }
                    }, 160);
                  }}
                >
                  <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                    পট্টি ওয়ালা / ক্রেতার নাম *
                  </label>
                  <input
                    type="text"
                    required
                    autoComplete="off"
                    placeholder="যেমন: আলমগীর পট্টি ওয়ালা"
                    value={advanceForm.buyerName}
                    onChange={(e) => {
                      setAdvanceForm({ ...advanceForm, buyerName: e.target.value });
                      setIsAdvBuyerDropdownOpen(true);
                    }}
                    onFocus={() => setIsAdvBuyerDropdownOpen(true)}
                    className="w-full border rounded-lg p-1.5 text-xs font-bold text-slate-900 bg-white"
                  />
                  {isAdvBuyerDropdownOpen &&
                    advanceForm.buyerName.trim().length > 0 &&
                    existingBuyers.filter((b) =>
                      matchesBilingualSearch(b, advanceForm.buyerName.trim())
                    ).length > 0 && (
                      <div className="absolute top-full left-0 right-0 z-30 mt-1 bg-white border border-slate-200 rounded-xl shadow-xl max-h-36 overflow-y-auto">
                        {existingBuyers
                          .filter((b) =>
                            matchesBilingualSearch(b, advanceForm.buyerName.trim())
                          )
                          .map((b) => (
                            <button
                              type="button"
                              key={b}
                              onMouseDown={(e) => e.preventDefault()}
                              onClick={() => {
                                setAdvanceForm({ ...advanceForm, buyerName: b });
                                setIsAdvBuyerDropdownOpen(false);
                              }}
                              className="w-full text-left px-3 py-1.5 hover:bg-indigo-50 border-b border-slate-100 text-xs font-bold text-slate-800 cursor-pointer"
                            >
                              {b}
                            </button>
                          ))}
                      </div>
                    )}
                </div>

                <div>
                  <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                    অগ্রিম গ্রহণের পরিমাণ (৳) *
                  </label>
                  <SmartNumberInput
                    required
                    min={0}
                    fallbackOnBlur={0}
                    value={advanceForm.amount}
                    onValueChange={(val) =>
                      setAdvanceForm({ ...advanceForm, amount: val })
                    }
                    className="w-full border rounded-lg p-1.5 text-sm font-black text-indigo-800 bg-white"
                    placeholder="৳ 0.00"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-[11px] font-semibold text-slate-700 mb-1">তারিখ</label>
                  <input
                    type="date"
                    required
                    value={advanceForm.date}
                    onChange={(e) => setAdvanceForm({ ...advanceForm, date: e.target.value })}
                    className="w-full border rounded-lg p-1.5 text-xs bg-white"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-700 mb-1">পেমেন্ট মাধ্যম</label>
                  <select
                    value={advanceForm.paymentMethod}
                    onChange={(e) => setAdvanceForm({ ...advanceForm, paymentMethod: e.target.value })}
                    className="w-full border rounded-lg p-1.5 text-xs bg-white"
                  >
                    <option value="cash">নগদ (Cash)</option>
                    <option value="bkash">বিকাশ</option>
                    <option value="nagad">নগদ</option>
                    <option value="bank">ব্যাংক</option>
                  </select>
                </div>
              </div>

              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pt-2.5 border-t">
                <input
                  type="text"
                  value={advanceForm.notes}
                  onChange={(e) => setAdvanceForm({ ...advanceForm, notes: e.target.value })}
                  placeholder="নোট / মন্তব্য (ঐচ্ছিক)"
                  className="flex-1 border rounded-lg p-1.5 text-xs bg-white"
                />
                <div className="flex justify-end space-x-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => {
                      setIsAdvanceModalOpen(false);
                      setEditingAdvance(null);
                      setAdvanceSuccessMessage('');
                    }}
                    className="px-3.5 py-1.5 border rounded-lg text-xs font-bold text-slate-600 hover:bg-slate-50 cursor-pointer"
                  >
                    {editingAdvance ? 'বাতিল' : 'সম্পন্ন / বন্ধ করুন'}
                  </button>
                  <button
                    type="submit"
                    className="px-4 py-1.5 bg-indigo-700 hover:bg-indigo-800 text-white rounded-lg text-xs font-bold shadow-xs cursor-pointer"
                  >
                    {editingAdvance ? 'আপডেট করুন' : 'অগ্রিম জমা (নতুন এন্ট্রি চালু থাকবে)'}
                  </button>
                </div>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal: Putti Buyer Advances Ledger */}
      {isAdvanceListModalOpen && (
        <div className="fixed inset-0 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-2 sm:p-4 z-50 overflow-y-auto">
          <div className="bg-white rounded-2xl max-w-3xl w-full p-4 shadow-2xl border space-y-3 my-auto max-h-[95vh] overflow-y-auto">
            <div className="flex items-center justify-between pb-2 border-b">
              <h3 className="text-sm font-bold text-slate-900 flex items-center space-x-2">
                <History className="w-4 h-4 text-indigo-600" />
                <span>পট্টি ওয়ালাদের অগ্রিম জমার তালিকা</span>
              </h3>
              <button
                onClick={() => setIsAdvanceListModalOpen(false)}
                className="text-slate-400 hover:text-slate-600 p-1 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {puttiAdvances.length === 0 ? (
              <p className="text-xs text-slate-400 text-center py-6">
                এখনও কোনো পট্টি ওয়ালার থেকে অগ্রিম গ্রহণ করা হয়নি।
              </p>
            ) : (
              <div className="border rounded-xl overflow-hidden max-h-[60vh] overflow-y-auto">
                <table className="w-full text-xs text-left">
                  <thead className="bg-slate-100 text-slate-700 font-bold border-b">
                    <tr>
                      <th className="p-2">তারিখ</th>
                      <th className="p-2">ক্রেতা / পট্টি ওয়ালা</th>
                      <th className="p-2 text-right">গৃহীত অগ্রিম (৳)</th>
                      <th className="p-2 text-right text-indigo-700">বর্তমান অবশিষ্ট অগ্রিম (৳)</th>
                      <th className="p-2 text-center">মাধ্যম</th>
                      {!isReadOnly && <th className="p-2 text-right">মুছুন</th>}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {puttiAdvances.map((adv) => (
                      <tr key={adv.id} className="hover:bg-slate-50">
                        <td className="p-2">{formatDate(adv.date, lang)}</td>
                        <td className="p-2 font-bold text-slate-900">{adv.buyerName}</td>
                        <td className="p-2 text-right font-bold text-indigo-700">
                          {formatCurrency(adv.amount, lang)}
                        </td>
                        <td className="p-2 text-right font-black text-emerald-800">
                          {formatCurrency(getBuyerAdvanceBalance(adv.buyerName), lang)}
                        </td>
                        <td className="p-2 text-center uppercase text-[10px] text-slate-500">
                          {adv.paymentMethod}
                        </td>
                        {!isReadOnly && (
                          <td className="p-2 text-right">
                            <div className="flex justify-end space-x-1">
                              <button
                                onClick={() => handleOpenEditAdvance(adv)}
                                className="text-slate-500 hover:text-indigo-700 p-1 rounded cursor-pointer"
                                title="অগ্রিম রেকর্ড সংশোধন (Edit)"
                              >
                                <Edit2 className="w-3.5 h-3.5" />
                              </button>
                              <button
                                onClick={() => setAdvanceToDelete(adv)}
                                className="text-slate-400 hover:text-rose-600 p-1 rounded cursor-pointer"
                                title="অগ্রিম রেকর্ড মুছুন"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </td>
                        )}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            <div className="flex justify-end pt-2 border-t">
              <button
                type="button"
                onClick={() => setIsAdvanceListModalOpen(false)}
                className="px-4 py-1.5 bg-slate-800 text-white rounded-lg text-xs font-bold hover:bg-slate-900 cursor-pointer"
              >
                বন্ধ করুন
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal: Add Putti Sale with Advance deduction & Cash/Due Settlement */}
      {isModalOpen && (
        <div className="fixed inset-0 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-2 sm:p-4 z-50 overflow-y-auto">
          <div className="bg-white rounded-2xl max-w-3xl w-full p-4 shadow-2xl border my-auto max-h-[95vh] overflow-y-auto">
            <div className="flex items-center justify-between pb-2 mb-2.5 border-b">
              <h3 className="text-sm font-bold text-slate-900">
                {editingSale ? 'পট্টি বিক্রির তথ্য সংশোধন (Edit)' : 'নতুন পট্টি বিক্রি এন্ট্রি'}
              </h3>
              <button
                type="button"
                onClick={() => {
                  setIsModalOpen(false);
                  setEditingSale(null);
                  setSaleSuccessMessage('');
                }}
                className="text-slate-400 hover:text-slate-600 p-1 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            {saleSuccessMessage && (
              <div className="mb-2.5 p-2 bg-emerald-50 border border-emerald-300 text-emerald-800 rounded-xl text-xs font-bold flex items-center space-x-2">
                <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                <span>{saleSuccessMessage}</span>
              </div>
            )}
            <form onSubmit={handleSaveSale} className="space-y-3">
              <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-start">
                {/* Left Column: Date, Category, Qty, Rate, Buyer */}
                <div className="md:col-span-6 space-y-2.5">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 items-start">
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-700 mb-1">তারিখ</label>
                      <input
                        type="date"
                        value={form.date}
                        onChange={(e) => setForm({ ...form, date: e.target.value })}
                        className="w-full border rounded-lg p-1.5 text-xs bg-white"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-700 mb-1">পট্টির ধরন *</label>
                      <select
                        value={form.category}
                        onChange={(e) => setForm({ ...form, category: e.target.value as PuttiCategory })}
                        className="w-full border rounded-lg p-1.5 text-xs font-bold text-slate-800 bg-white"
                      >
                        {categories.map((c) => (
                          <option key={c} value={c}>{c}</option>
                        ))}
                      </select>
                    </div>
                  </div>

                  {/* Search & Add New Putti Category */}
                  <div className="relative bg-slate-50 border border-slate-200 rounded-xl p-2 space-y-1">
                    <label className="block text-[10px] font-bold text-slate-700">
                      পট্টির ধরন সার্চ করুন বা নতুন ধরন যোগ করুন
                    </label>
                    <div className="relative flex items-center gap-1.5">
                      <div className="relative flex-1">
                        <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-2 pointer-events-none" />
                        <input
                          type="text"
                          autoComplete="off"
                          value={puttiCatSearch}
                          onChange={(e) => {
                            setPuttiCatSearch(e.target.value);
                            setIsPuttiCatDropdownOpen(true);
                          }}
                          onFocus={() => setIsPuttiCatDropdownOpen(true)}
                          placeholder="ধরন লিখুন (বাংলা বা ইংরেজি)..."
                          className="w-full border border-slate-300 rounded-lg pl-8 pr-7 py-1 text-xs bg-white font-semibold text-slate-900"
                        />
                        {puttiCatSearch && (
                          <button
                            type="button"
                            onClick={() => {
                              setPuttiCatSearch('');
                              setIsPuttiCatDropdownOpen(false);
                            }}
                            className="absolute right-2 top-1.5 text-slate-400 hover:text-slate-700 cursor-pointer"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                      {trimmedPuttiCatSearch && !hasExactPuttiCatMatch && (
                        <button
                          type="button"
                          onClick={() => handleAddCustomPuttiCategory(trimmedPuttiCatSearch)}
                          className="px-2 py-1 bg-emerald-700 hover:bg-emerald-800 text-white rounded-lg text-[11px] font-bold flex items-center space-x-1 shrink-0 cursor-pointer"
                        >
                          <Plus className="w-3 h-3" />
                          <span>যোগ</span>
                        </button>
                      )}
                    </div>

                    {isPuttiCatDropdownOpen && trimmedPuttiCatSearch.length > 0 && (
                      <div className="border border-slate-200 bg-white rounded-lg shadow-lg max-h-32 overflow-y-auto divide-y divide-slate-100">
                        {matchingPuttiCategories.map((cat) => (
                          <button
                            type="button"
                            key={cat}
                            onClick={() => {
                              setForm((prev) => ({ ...prev, category: cat }));
                              setPuttiCatSearch('');
                              setIsPuttiCatDropdownOpen(false);
                            }}
                            className="w-full text-left px-3 py-1.5 text-xs font-semibold text-slate-800 hover:bg-emerald-50 flex items-center justify-between cursor-pointer"
                          >
                            <span>{cat}</span>
                            {form.category === cat && (
                              <span className="text-[10px] text-emerald-700 font-bold">✓ নির্বাচিত</span>
                            )}
                          </button>
                        ))}
                        {!hasExactPuttiCatMatch && (
                          <button
                            type="button"
                            onClick={() => handleAddCustomPuttiCategory(trimmedPuttiCatSearch)}
                            className="w-full text-left px-3 py-1.5 text-xs font-bold text-emerald-800 bg-emerald-50 hover:bg-emerald-100 flex items-center space-x-1.5 cursor-pointer"
                          >
                            <Plus className="w-3.5 h-3.5 shrink-0" />
                            <span>+ নতুন ধরন যোগ: "{trimmedPuttiCatSearch}"</span>
                          </button>
                        )}
                      </div>
                    )}
                  </div>

                  <div className="grid grid-cols-2 gap-2 bg-slate-50 p-2.5 rounded-xl border">
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-700 mb-1">পরিমাণ (কেজি) *</label>
                      <SmartNumberInput
                        required
                        min={0}
                        fallbackOnBlur={0}
                        value={form.quantityKg}
                        onValueChange={(val) => setForm({ ...form, quantityKg: val })}
                        className="w-full border rounded p-1.5 text-sm font-bold text-center bg-white"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-700 mb-1">দর (৳/কেজি) *</label>
                      <SmartNumberInput
                        required
                        min={0}
                        fallbackOnBlur={0}
                        value={form.ratePerKg}
                        onValueChange={(val) => setForm({ ...form, ratePerKg: val })}
                        className="w-full border rounded p-1.5 text-sm font-bold text-center bg-white"
                      />
                    </div>
                  </div>

                  {/* Buyer selection */}
                  <div
                    className="relative"
                    onBlur={(e) => {
                      const root = e.currentTarget;
                      setTimeout(() => {
                        if (!root.contains(document.activeElement)) {
                          setIsBuyerDropdownOpen(false);
                        }
                      }, 160);
                    }}
                  >
                    <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                      ক্রেতার নাম (পট্টি ওয়ালা) *
                    </label>
                    <input
                      type="text"
                      required
                      autoComplete="off"
                      value={form.buyerName}
                      onChange={(e) => {
                        setForm({ ...form, buyerName: e.target.value });
                        setIsBuyerDropdownOpen(true);
                      }}
                      onFocus={() => setIsBuyerDropdownOpen(true)}
                      placeholder="ক্রেতার নাম লিখুন বা সার্চ করুন..."
                      className="w-full border rounded-lg p-1.5 text-xs font-bold text-slate-900 bg-white"
                    />
                    {isBuyerDropdownOpen &&
                      form.buyerName.trim().length > 0 &&
                      existingBuyers.filter((b) =>
                        matchesBilingualSearch(b, form.buyerName.trim())
                      ).length > 0 && (
                        <div className="absolute top-full left-0 right-0 z-30 mt-1 bg-white border border-slate-200 rounded-xl shadow-xl max-h-36 overflow-y-auto">
                          {existingBuyers
                            .filter((b) =>
                              matchesBilingualSearch(b, form.buyerName.trim())
                            )
                            .map((b) => (
                              <button
                                type="button"
                                key={b}
                                onMouseDown={(e) => e.preventDefault()}
                                onClick={() => {
                                  setForm({ ...form, buyerName: b });
                                  setIsBuyerDropdownOpen(false);
                                }}
                                className="w-full text-left px-3 py-1.5 hover:bg-emerald-50 border-b border-slate-100 text-xs font-bold text-slate-800 cursor-pointer"
                              >
                                {b}
                              </button>
                            ))}
                        </div>
                      )}
                  </div>

                  <div className="bg-slate-100 border p-2.5 rounded-xl flex justify-between items-center text-xs">
                    <span className="font-bold text-slate-700">মোট বিক্রয় মূল্য (Gross):</span>
                    <span className="text-base font-black text-slate-900">
                      {formatCurrency(grossSale, lang)}
                    </span>
                  </div>
                </div>

                {/* Right Column: Advance + Payment Settlement */}
                <div className="md:col-span-6 space-y-2.5">
                  {/* Advance Adjustment Section */}
                  <div className="border border-indigo-200 bg-indigo-50/40 p-2.5 rounded-xl space-y-1.5 text-xs">
                    <div className="flex items-center justify-between">
                      <span className="font-bold text-indigo-950 flex items-center space-x-1 text-[11px]">
                        <Wallet className="w-3.5 h-3.5 text-indigo-600" />
                        <span>পট্টি ওয়ালার জমা অগ্রিম:</span>
                      </span>
                      <span className="font-black text-indigo-900 text-xs">
                        {buyerAvailableAdvance > 0
                          ? formatCurrency(buyerAvailableAdvance, lang)
                          : 'নেই (৳ 0)'}
                      </span>
                    </div>

                    {buyerAvailableAdvance > 0 ? (
                      <div className="p-2 bg-white border border-indigo-200 rounded-lg space-y-1">
                        <label className="flex items-center space-x-2 text-indigo-900 font-bold cursor-pointer text-[11px]">
                          <input
                            type="checkbox"
                            checked={form.deductAdvance}
                            onChange={(e) => setForm({ ...form, deductAdvance: e.target.checked })}
                            className="rounded text-indigo-600"
                          />
                          <span>অগ্রিম থেকে বিয়োগ করুন (- ৳{calculatedAdvanceDeduction})</span>
                        </label>
                        <p className="text-[10px] text-slate-500">
                          অবশিষ্ট অগ্রিম থাকবে:{' '}
                          <b className="text-indigo-800">
                            {formatCurrency(Math.max(0, buyerAvailableAdvance - calculatedAdvanceDeduction), lang)}
                          </b>
                        </p>
                      </div>
                    ) : (
                      <p className="text-[10px] text-slate-500">
                        জমা অগ্রিম নেই; সম্পূর্ণ মূল্য নগদ বা বাকী হিসেবে প্রযোজ্য।
                      </p>
                    )}
                  </div>

                  {/* If remaining amount exists after advance deduction, specify Cash or Due */}
                  {remainingAfterAdvance > 0 && (
                    <div className="border border-amber-200 bg-amber-50/40 p-2.5 rounded-xl space-y-2 text-xs">
                      <div className="flex justify-between items-center font-bold text-amber-950">
                        <span className="text-[11px]">অগ্রিম বাদে প্রদেয় অবশিষ্ট:</span>
                        <span className="text-sm font-black text-amber-900">
                          {formatCurrency(remainingAfterAdvance, lang)}
                        </span>
                      </div>

                      <div className="grid grid-cols-3 gap-1.5">
                        <button
                          type="button"
                          onClick={() => setForm({ ...form, paymentMethodChoice: 'cash' })}
                          className={`py-1.5 px-1 rounded-lg font-bold text-center text-[11px] border transition cursor-pointer ${
                            form.paymentMethodChoice === 'cash'
                              ? 'bg-emerald-700 text-white border-emerald-700'
                              : 'bg-white text-slate-700 border-slate-300'
                          }`}
                        >
                          নগদ আদায়
                        </button>
                        <button
                          type="button"
                          onClick={() => setForm({ ...form, paymentMethodChoice: 'due' })}
                          className={`py-1.5 px-1 rounded-lg font-bold text-center text-[11px] border transition cursor-pointer ${
                            form.paymentMethodChoice === 'due'
                              ? 'bg-rose-700 text-white border-rose-700'
                              : 'bg-white text-slate-700 border-slate-300'
                          }`}
                        >
                          সম্পূর্ণ বাকী
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            setForm({
                              ...form,
                              paymentMethodChoice: 'partial',
                              cashAmount: Math.round(remainingAfterAdvance / 2),
                            })
                          }
                          className={`py-1.5 px-1 rounded-lg font-bold text-center text-[11px] border transition cursor-pointer ${
                            form.paymentMethodChoice === 'partial'
                              ? 'bg-amber-600 text-white border-amber-600'
                              : 'bg-white text-slate-700 border-slate-300'
                          }`}
                        >
                          আংশিক নগদ
                        </button>
                      </div>

                      {form.paymentMethodChoice === 'partial' && (
                        <div className="grid grid-cols-2 gap-2 bg-white p-2 rounded-lg border">
                          <div>
                            <label className="block text-[10px] text-slate-600 font-bold mb-0.5">
                              নগদ প্রাপ্ত টাকা (৳):
                            </label>
                            <SmartNumberInput
                              min={0}
                              max={remainingAfterAdvance}
                              fallbackOnBlur={0}
                              value={form.cashAmount}
                              onValueChange={(val) =>
                                setForm({
                                  ...form,
                                  cashAmount: val,
                                })
                              }
                              className="w-full border rounded p-1 text-xs font-bold text-emerald-800"
                            />
                          </div>
                          <div>
                            <label className="block text-[10px] text-slate-600 font-bold mb-0.5">
                              অবশিষ্ট বাকী (৳):
                            </label>
                            <div className="p-1 text-xs font-black text-rose-700">
                              {formatCurrency(finalOutstandingDue, lang)}
                            </div>
                          </div>
                        </div>
                      )}

                      <div className="flex justify-between items-center text-[11px] text-slate-600 pt-1 border-t border-amber-200">
                        <span>
                          নগদ আদায়: <b className="text-emerald-800">{formatCurrency(finalCashReceived, lang)}</b>
                        </span>
                        <span>
                          বাকি পাওনা: <b className="text-amber-800">{formatCurrency(finalOutstandingDue, lang)}</b>
                        </span>
                      </div>
                    </div>
                  )}
                </div>
              </div>

              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pt-2.5 border-t">
                <input
                  type="text"
                  value={form.notes}
                  onChange={(e) => setForm({ ...form, notes: e.target.value })}
                  placeholder="মন্তব্য: গাড়ি নম্বর বা বিশেষ নোট (ঐচ্ছিক)"
                  className="flex-1 border rounded-lg p-1.5 text-xs bg-white"
                />
                <div className="flex justify-end space-x-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => {
                      setIsModalOpen(false);
                      setEditingSale(null);
                      setSaleSuccessMessage('');
                    }}
                    className="px-3.5 py-1.5 border rounded-lg text-xs font-bold text-slate-600 hover:bg-slate-50 cursor-pointer"
                  >
                    {editingSale ? 'বাতিল' : 'সম্পন্ন / বন্ধ করুন'}
                  </button>
                  <button
                    type="submit"
                    className="px-4 py-1.5 bg-emerald-700 hover:bg-emerald-800 text-white rounded-lg text-xs font-bold shadow-xs cursor-pointer"
                  >
                    {editingSale ? 'পরিবর্তন সংরক্ষণ করুন' : 'বিক্রি সংরক্ষণ (নতুন এন্ট্রি চালু থাকবে)'}
                  </button>
                </div>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Delete Confirmation Modal for Sale Record */}
      <ConfirmModal
        isOpen={!isReadOnly && !!saleToDelete}
        title="পট্টি বিক্রির রেকর্ড মুছে ফেলা"
        message="আপনি কি নিশ্চিত যে এই পট্টি বিক্রির রেকর্ডটি মুছে ফেলতে চান? এটি মুছে দিলে হিসাব থেকে বাদ পড়বে।"
        onConfirm={() => {
          if (isReadOnly) return;
          if (saleToDelete) {
            deletePuttiSale(saleToDelete.id);
            setSaleToDelete(null);
          }
        }}
        onCancel={() => setSaleToDelete(null)}
      />

      {/* Delete Confirmation Modal for Advance Record */}
      <ConfirmModal
        isOpen={!isReadOnly && !!advanceToDelete}
        title="পট্টি ওয়ালার অগ্রিম রেকর্ড মুছে ফেলা"
        message="আপনি কি নিশ্চিত যে এই অগ্রিম জমার রেকর্ডটি মুছে ফেলতে চান?"
        onConfirm={() => {
          if (isReadOnly) return;
          if (advanceToDelete) {
            setPuttiAdvances((prev) => prev.filter((a) => a.id !== advanceToDelete.id));
            setAdvanceToDelete(null);
          }
        }}
        onCancel={() => setAdvanceToDelete(null)}
      />

      <DuplicateConfirmModal
        isOpen={duplicateMatches.length > 0}
        title={duplicateModalTitle}
        subtitle={duplicateModalSubtitle}
        matches={duplicateMatches}
        onConfirm={() => {
          const action = pendingDuplicateAction;
          setDuplicateMatches([]);
          setPendingDuplicateAction(null);
          setDuplicateModalTitle(undefined);
          setDuplicateModalSubtitle(undefined);
          if (action) action();
        }}
        onCancel={() => {
          setDuplicateMatches([]);
          setPendingDuplicateAction(null);
          setDuplicateModalTitle(undefined);
          setDuplicateModalSubtitle(undefined);
        }}
      />
    </div>
  );
};
