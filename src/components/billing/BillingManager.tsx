import React, { useState } from 'react';
import { useDatabase } from '../../context/DatabaseContext';
import { Invoice, InvoiceItem, BillingBasis } from '../../types';
import { formatCurrency, formatDate, formatNumber, toBanglaDigits } from '../../utils/calculations';
import { matchesAnyField } from '../../utils/bilingualSearch';
import { translations } from '../../utils/i18n';
import { PrintHeader, PrintSignatures, PrintAmountInWords, triggerPrint } from '../common/PrintHeader';
import { ConfirmModal } from '../common/ConfirmModal';
import { DuplicateConfirmModal } from '../common/DuplicateConfirmModal';
import { SmartNumberInput } from '../common/SmartNumberInput';
import { DuplicateMatchItem, isSameNormalized } from '../../utils/duplicateCheck';
import {
  SectorChartPanel,
  VerticalBarChart,
  DonutChartCard,
} from '../common/SectorCharts';
import {
  FileText,
  Plus,
  Search,
  Printer,
  Trash2,
  Eye,
  CheckCircle,
  Calendar,
  AlertCircle,
  ArrowLeft,
  BookOpen,
  X,
  Edit2,
} from 'lucide-react';
import { PhoneLink } from '../common/PhoneLink';

export const BillingManager: React.FC = () => {
  const { db, addInvoice, updateInvoice, deleteInvoice, getPartyBalance, isReadOnly } = useDatabase();
  const lang = db.settings.language;
  const numFmt = db.settings.numberFormat;
  const t = translations[lang];

  const today = new Date().toISOString().split('T')[0];
  const [search, setSearch] = useState('');
  const [activeView, setActiveView] = useState<'invoices' | 'party-status'>('invoices');
  const [partyStatusFilter, setPartyStatusFilter] = useState<'all' | 'pending' | 'billed'>('all');
  const [partyStatusSearch, setPartyStatusSearch] = useState('');
  const [selectedInvoice, setSelectedInvoice] = useState<Invoice | null>(null);
  const [isCreateModalOpen, setIsCreateModalOpen] = useState(false);
  const [editingInvoice, setEditingInvoice] = useState<Invoice | null>(null);
  const [invToDelete, setInvToDelete] = useState<Invoice | null>(null);
  const [duplicateMatches, setDuplicateMatches] = useState<DuplicateMatchItem[]>([]);
  const [pendingDuplicateAction, setPendingDuplicateAction] = useState<(() => void) | null>(null);

  // Form State for new invoice
  const [selectedPartyId, setSelectedPartyId] = useState('');
  const [partySearch, setPartySearch] = useState('');
  const [isPartyDropdownOpen, setIsPartyDropdownOpen] = useState(false);
  const [invoiceDate, setInvoiceDate] = useState(today);
  const [invoiceNo, setInvoiceNo] = useState(`INV-${new Date().getFullYear()}-${(db.invoices.length + 1001).toString()}`);
  const [includePreviousDue, setIncludePreviousDue] = useState(false);
  const [unbilledCategoryFilter, setUnbilledCategoryFilter] = useState<'all' | 'dc' | 'dd' | 'cover'>('all');
  const [selectedProdIds, setSelectedProdIds] = useState<string[]>([]);
  const [customItems, setCustomItems] = useState<InvoiceItem[]>([]);
  const [discount, setDiscount] = useState(0);
  const [extraCharges, setExtraCharges] = useState(0);
  const [paidAmount, setPaidAmount] = useState(0);
  const [invoiceNotes, setInvoiceNotes] = useState('');
  const [formError, setFormError] = useState('');

  // Book-wise billing quick entry state (বই হিসেবে বিল যোগ করার অপশন)
  const [isBookBillExpanded, setIsBookBillExpanded] = useState(false);
  const [bookBillBookId, setBookBillBookId] = useState('');
  const [bookBillName, setBookBillName] = useState('');
  const [bookBillDate, setBookBillDate] = useState(today);
  const [bookBillPieces, setBookBillPieces] = useState<number>(100);
  const [bookBillTotalPages, setBookBillTotalPages] = useState<number>(0);
  const [bookBillBlackPages, setBookBillBlackPages] = useState<number>(0);
  const [bookBillColorPages, setBookBillColorPages] = useState<number>(0);
  const [bookBillRate, setBookBillRate] = useState<number>(0);
  const [bookBillNotes, setBookBillNotes] = useState('');

  const selectedParty = db.parties.find((p) => p.id === selectedPartyId);
  const linkedEditingColPaid = editingInvoice
    ? db.collections
        .filter((c) => c.invoiceId === editingInvoice.id)
        .reduce((s, c) => s + (c.amount || 0), 0)
    : 0;
  const rawPartyBalance = selectedParty ? getPartyBalance(selectedParty.id) : 0;
  const previousDue =
    selectedParty && editingInvoice && editingInvoice.partyId === selectedParty.id
      ? Math.round((rawPartyBalance - (editingInvoice.grandTotal - linkedEditingColPaid)) * 100) / 100
      : rawPartyBalance;

  // Unbilled productions for selected party (also include productions attached to the invoice being edited)
  const unbilledProductions = db.productions.filter(
    (p) =>
      p.partyId === selectedPartyId &&
      (!p.isBilled || (editingInvoice ? p.invoiceId === editingInvoice.id : false))
  );

  // Helper to categorize production into DC, DD, or Cover
  const getProductionCategory = (
    p: { itemType?: string; paperSize?: string; bookId?: string },
    b?: { size?: string }
  ): 'cover' | 'dc' | 'dd' | 'other' => {
    if (p.itemType === 'cover') return 'cover';
    const sizeStr = `${p.paperSize || ''} ${b?.size || ''}`.toLowerCase();
    if (
      sizeStr.includes('dc') ||
      sizeStr.includes('20*30') ||
      sizeStr.includes('20×30') ||
      sizeStr.includes('২০×৩০') ||
      sizeStr.includes('২০*৩০')
    ) {
      return 'dc';
    }
    if (
      sizeStr.includes('dd') ||
      sizeStr.includes('23*36') ||
      sizeStr.includes('23×৩৬') ||
      sizeStr.includes('২৩×৩৬') ||
      sizeStr.includes('২৩*৩৬')
    ) {
      return 'dd';
    }
    return 'other';
  };

  const handleOpenCreateModal = () => {
    if (isReadOnly) return;
    setEditingInvoice(null);
    setSelectedPartyId('');
    setPartySearch('');
    setIsPartyDropdownOpen(false);
    setInvoiceDate(today);
    setInvoiceNo(`INV-${new Date().getFullYear()}-${(db.invoices.length + 1001).toString()}`);
    setIncludePreviousDue(false);
    setUnbilledCategoryFilter('all');
    setSelectedProdIds([]);
    setCustomItems([]);
    setDiscount(0);
    setExtraCharges(0);
    setPaidAmount(0);
    setInvoiceNotes('');
    setFormError('');
    setIsBookBillExpanded(false);
    setBookBillBookId('');
    setBookBillName('');
    setBookBillDate(today);
    setBookBillPieces(100);
    setBookBillTotalPages(0);
    setBookBillBlackPages(0);
    setBookBillColorPages(0);
    setBookBillRate(0);
    setBookBillNotes('');
    setIsCreateModalOpen(true);
  };

  const handleOpenCreateForParty = (partyId: string) => {
    if (isReadOnly) return;
    setEditingInvoice(null);
    setSelectedPartyId(partyId);
    setPartySearch('');
    setIsPartyDropdownOpen(false);
    setInvoiceDate(today);
    setInvoiceNo(`INV-${new Date().getFullYear()}-${(db.invoices.length + 1001).toString()}`);
    setIncludePreviousDue(false);
    setUnbilledCategoryFilter('all');
    setSelectedProdIds([]);
    setCustomItems([]);
    setDiscount(0);
    setExtraCharges(0);
    setPaidAmount(0);
    setInvoiceNotes('');
    setFormError('');
    setIsBookBillExpanded(false);
    setBookBillBookId('');
    setBookBillName('');
    setBookBillDate(today);
    setBookBillPieces(100);
    setBookBillTotalPages(0);
    setBookBillBlackPages(0);
    setBookBillColorPages(0);
    setBookBillRate(0);
    setBookBillNotes('');
    setIsCreateModalOpen(true);
  };

  const handleOpenEditModal = (inv: Invoice) => {
    if (isReadOnly) return;
    setEditingInvoice(inv);
    setSelectedPartyId(inv.partyId);
    setPartySearch('');
    setIsPartyDropdownOpen(false);
    setInvoiceDate(inv.date);
    setInvoiceNo(inv.invoiceNo);
    setIncludePreviousDue(inv.includePreviousDue ?? inv.previousDue > 0);
    setUnbilledCategoryFilter('all');
    setSelectedProdIds(
      (inv.items || []).map((i) => i.productionId).filter(Boolean) as string[]
    );
    setCustomItems((inv.items || []).map((i) => ({ ...i })));
    setDiscount(inv.discount || 0);
    setExtraCharges(inv.extraCharges || 0);
    setPaidAmount(inv.paidAmount || 0);
    setInvoiceNotes(inv.notes || '');
    setFormError('');
    setIsBookBillExpanded(false);
    setIsCreateModalOpen(true);
  };

  // Helper to build InvoiceItems with productionDate included, DC/DD/Cover tags, and printing rate rules:
  // - Copies <= 2000: plate basis (দর × প্লেট সংখ্যা)
  // - Copies > 2000: ream basis (দর × মোট রিম)
  const buildCustomItems = (prodIds: string[]): InvoiceItem[] => {
    return prodIds.map((id) => {
      const p = db.productions.find((prod) => prod.id === id)!;
      const b = db.books.find((book) => book.id === p.bookId);
      const isCover = p.itemType === 'cover';
      const cat = getProductionCategory(p, b);
      const catLabel = isCover
        ? 'কভার'
        : cat === 'dc'
        ? '20*30 DC'
        : cat === 'dd'
        ? '23*36 DD'
        : (p.paperSize || b?.size || 'বই');

      // Rule: <= 2000 copies is calculated per plate (প্লেট হিসেবে দর)
      // > 2000 copies is calculated per ream (রিম হিসেবে দর)
      const copies = p.copies || 0;
      const isPlateBasis = copies <= 2000;
      const billingBasis: BillingBasis = isPlateBasis ? 'plate' : 'ream';
      const unit = isPlateBasis ? 'প্লেট' : 'রিম';
      const qty = isPlateBasis ? (p.plates || 1) : (p.reams || 1);

      // Default rate: if plate basis, use default plate rate (450 or book rate); if ream basis, use ream rate (250 or book rate)
      const rate = b?.defaultRate || (isPlateBasis ? (db.settings.globalDefaultRatePerForma || 450) : 250);

      const displayName = isCover
        ? `${b?.name || 'অজ্ঞাত বই'} (কভার)`
        : `${b?.name || 'অজ্ঞাত বই'} [${catLabel}]`;
      const desc = isCover
        ? `কভার ছাপা | ${copies} কপি, ৪ কালার (${p.plates} প্লেট), ${p.reams} রিম [${isPlateBasis ? 'প্লেট হিসেবে দর (≤২০০০ কপি)' : 'রিম হিসেবে দর (>২০০০ কপি)'}]`
        : `বই ছাপা [${catLabel}] | ${copies} কপি, ${p.plates} প্লেট, ${p.reams} রিম [${isPlateBasis ? 'প্লেট হিসেবে দর (≤২০০০ কপি)' : 'রিম হিসেবে দর (>২০০০ কপি)'}]`;

      return {
        id: `item_${p.id}`,
        productionId: p.id,
        productionDate: p.date,
        bookId: p.bookId,
        bookName: displayName,
        itemType: p.itemType || 'book',
        forma: p.forma,
        plates: p.plates,
        copies: p.copies,
        reams: p.reams,
        billingBasis,
        unit,
        quantity: qty,
        rate,
        amount: Math.round(qty * rate * 100) / 100,
        description: desc,
      };
    });
  };

  // Sync production items while preserving existing customized rates & manually-added book bill items
  const syncProductionItems = (prodIds: string[]) => {
    setCustomItems((prev) => {
      const existingByProdId = new Map(
        prev.filter((item) => item.productionId).map((item) => [item.productionId!, item])
      );
      const newIds = prodIds.filter((id) => !existingByProdId.has(id));
      const rebuiltNew = new Map(
        buildCustomItems(newIds).map((item) => [item.productionId!, item])
      );
      const prodItems = prodIds
        .map((id) => existingByProdId.get(id) || rebuiltNew.get(id))
        .filter(Boolean) as InvoiceItem[];
      const manualBookItems = prev.filter((item) => !item.productionId);
      return [...prodItems, ...manualBookItems];
    });
  };

  // Toggle selection of unbilled production item
  const handleToggleProd = (prodId: string) => {
    const exists = selectedProdIds.includes(prodId);
    const newSelected = exists
      ? selectedProdIds.filter((id) => id !== prodId)
      : [...selectedProdIds, prodId];
    setSelectedProdIds(newSelected);
    syncProductionItems(newSelected);
  };

  // Select only DC productions (20*30 DC)
  const handleSelectOnlyDc = () => {
    const dcIds = unbilledProductions
      .filter((p) => {
        const b = db.books.find((book) => book.id === p.bookId);
        return getProductionCategory(p, b) === 'dc';
      })
      .map((p) => p.id);
    setSelectedProdIds(dcIds);
    syncProductionItems(dcIds);
    setUnbilledCategoryFilter('dc');
  };

  // Select only DD productions (23*36 DD)
  const handleSelectOnlyDd = () => {
    const ddIds = unbilledProductions
      .filter((p) => {
        const b = db.books.find((book) => book.id === p.bookId);
        return getProductionCategory(p, b) === 'dd';
      })
      .map((p) => p.id);
    setSelectedProdIds(ddIds);
    syncProductionItems(ddIds);
    setUnbilledCategoryFilter('dd');
  };

  // Select only Cover productions
  const handleSelectOnlyCover = () => {
    const coverIds = unbilledProductions
      .filter((p) => {
        const b = db.books.find((book) => book.id === p.bookId);
        return getProductionCategory(p, b) === 'cover';
      })
      .map((p) => p.id);
    setSelectedProdIds(coverIds);
    syncProductionItems(coverIds);
    setUnbilledCategoryFilter('cover');
  };

  // Select all productions combined
  const handleSelectAllCombined = () => {
    const allIds = unbilledProductions.map((p) => p.id);
    setSelectedProdIds(allIds);
    syncProductionItems(allIds);
    setUnbilledCategoryFilter('all');
  };

  // Clear all production selections (preserves manual book bill items)
  const handleClearAllSelected = () => {
    setSelectedProdIds([]);
    syncProductionItems([]);
  };

  // Select all or deselect all unbilled productions in one click
  const handleToggleSelectAll = () => {
    if (selectedProdIds.length === unbilledProductions.length) {
      handleClearAllSelected();
    } else {
      handleSelectAllCombined();
    }
  };

  const handleAddBookBillItem = () => {
    setFormError('');
    const selectedBookObj = db.books.find((b) => b.id === bookBillBookId);
    const finalName = (bookBillName.trim() || selectedBookObj?.name || '').trim();
    if (!finalName) {
      setFormError('অনুগ্রহ করে বইয়ের নাম নির্বাচন করুন বা লিখুন।');
      return;
    }
    if (!bookBillPieces || bookBillPieces <= 0) {
      setFormError('অনুগ্রহ করে মোট বই (পিস) সংখ্যা লিখুন।');
      return;
    }
    const pagesSummary = [
      `মোট পৃষ্ঠা: ${bookBillTotalPages || 0}`,
      `কালো: ${bookBillBlackPages || 0}`,
      `রঙিন: ${bookBillColorPages || 0}`,
    ].join(', ');
    const fullDesc = `বই হিসেবে বিল (${pagesSummary})${bookBillNotes.trim() ? ` | ${bookBillNotes.trim()}` : ''}`;

    const newItem: InvoiceItem = {
      id: `bookbill_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      productionDate: bookBillDate || undefined,
      bookId: selectedBookObj?.id || 'manual_book',
      bookName: finalName,
      itemType: 'book',
      forma: selectedBookObj?.forma || 0,
      plates: 0,
      copies: bookBillPieces,
      reams: 0,
      totalPages: bookBillTotalPages || 0,
      blackPages: bookBillBlackPages || 0,
      colorPages: bookBillColorPages || 0,
      billingBasis: 'book',
      unit: 'পিস',
      quantity: bookBillPieces,
      rate: bookBillRate || 0,
      amount: Math.round(bookBillPieces * (bookBillRate || 0) * 100) / 100,
      description: fullDesc,
    };

    setCustomItems((prev) => [...prev, newItem]);
    setBookBillBookId('');
    setBookBillName('');
    setBookBillPieces(100);
    setBookBillTotalPages(0);
    setBookBillBlackPages(0);
    setBookBillColorPages(0);
    setBookBillRate(0);
    setBookBillNotes('');
    setIsBookBillExpanded(false);
  };

  const handleRemoveCustomItem = (index: number) => {
    setCustomItems((prev) => {
      const removed = prev[index];
      if (removed?.productionId) {
        setSelectedProdIds((ids) => ids.filter((id) => id !== removed.productionId));
      }
      return prev.filter((_, i) => i !== index);
    });
  };

  const handleBookMetaChange = (
    index: number,
    field: 'totalPages' | 'blackPages' | 'colorPages',
    value: number
  ) => {
    setCustomItems((prev) => {
      const next = [...prev];
      const item = next[index];
      const updated = { ...item, [field]: value };
      const totalP = updated.totalPages ?? 0;
      const blackP = updated.blackPages ?? 0;
      const colorP = updated.colorPages ?? 0;
      updated.description = `বই হিসেবে বিল (মোট পৃষ্ঠা: ${totalP}, কালো: ${blackP}, রঙিন: ${colorP})`;
      next[index] = updated;
      return next;
    });
  };

  const handleRateChange = (index: number, newRate: number) => {
    setCustomItems((prev) => {
      const next = [...prev];
      next[index] = {
        ...next[index],
        rate: newRate,
        amount: Math.round(next[index].quantity * newRate * 100) / 100,
      };
      return next;
    });
  };

  const handleQtyChange = (index: number, newQty: number) => {
    setCustomItems((prev) => {
      const next = [...prev];
      next[index] = {
        ...next[index],
        quantity: newQty,
        amount: Math.round(newQty * next[index].rate * 100) / 100,
      };
      return next;
    });
  };

  const handleBasisChange = (index: number, newBasis: BillingBasis) => {
    setCustomItems((prev) => {
      const next = [...prev];
      const item = next[index];
      const prod = item.productionId ? db.productions.find((p) => p.id === item.productionId) : null;
      let newQty = item.quantity;
      let newUnit = 'প্লেট';

      if (newBasis === 'plate') {
        newQty = prod?.plates || item.plates || 1;
        newUnit = 'প্লেট';
      } else if (newBasis === 'ream') {
        newQty = prod?.reams || item.reams || 1;
        newUnit = 'রিম';
      } else if (newBasis === 'forma') {
        newQty = prod?.forma || item.forma || 1;
        newUnit = 'ফর্মা';
      } else if (newBasis === 'book') {
        newQty = prod?.copies || item.copies || item.quantity || 1;
        newUnit = 'পিস';
      }

      next[index] = {
        ...item,
        billingBasis: newBasis,
        unit: newUnit,
        quantity: newQty,
        totalPages: newBasis === 'book' ? item.totalPages ?? 0 : item.totalPages,
        blackPages: newBasis === 'book' ? item.blackPages ?? 0 : item.blackPages,
        colorPages: newBasis === 'book' ? item.colorPages ?? 0 : item.colorPages,
        amount: Math.round(newQty * item.rate * 100) / 100,
      };
      return next;
    });
  };

  const subtotal = customItems.reduce((sum, item) => sum + item.amount, 0);
  const grandTotal = Math.max(0, subtotal - discount + extraCharges);
  const effectivePreviousDue = includePreviousDue ? previousDue : 0;
  const netDueAfterBill = effectivePreviousDue + grandTotal - paidAmount;

  const handleSaveInvoice = (e: React.FormEvent) => {
    e.preventDefault();
    if (isReadOnly) return;
    setFormError('');
    if (!selectedParty || customItems.length === 0) {
      setFormError('অনুগ্রহ করে অন্তত একটি প্রডাকশন কাজ বা বই বিল আইটেম যোগ করুন');
      return;
    }

    if (editingInvoice) {
      const updatedFields = {
        invoiceNo,
        date: invoiceDate,
        partyId: selectedParty.id,
        partyName: selectedParty.name,
        items: customItems,
        subtotal,
        discount,
        extraCharges,
        grandTotal,
        includePreviousDue,
        previousDue: effectivePreviousDue,
        paidAmount,
        currentDue: netDueAfterBill,
        notes: invoiceNotes,
      };
      updateInvoice(editingInvoice.id, updatedFields);
      const updatedPreview: Invoice = {
        ...editingInvoice,
        ...updatedFields,
        updatedAt: new Date().toISOString(),
      };
      setIsCreateModalOpen(false);
      setEditingInvoice(null);
      setSelectedInvoice(updatedPreview);
      return;
    }

    const executeCreateInvoice = () => {
      const saved = addInvoice({
        invoiceNo,
        date: invoiceDate,
        partyId: selectedParty.id,
        partyName: selectedParty.name,
        items: customItems,
        subtotal,
        discount,
        extraCharges,
        grandTotal,
        includePreviousDue,
        previousDue: effectivePreviousDue,
        paidAmount,
        currentDue: netDueAfterBill,
        notes: invoiceNotes,
      });

      setIsCreateModalOpen(false);
      setSelectedInvoice(saved);
    };

    const matches: DuplicateMatchItem[] = db.invoices
      .filter(
        (inv) =>
          inv.date === invoiceDate &&
          (inv.partyId === selectedParty.id || isSameNormalized(inv.partyName, selectedParty.name))
      )
      .map((inv) => ({
        id: inv.id,
        date: inv.date,
        name: inv.partyName,
        detail: `বিল নং: ${inv.invoiceNo} • ${inv.items.length} আইটেম`,
        amountText: formatCurrency(inv.grandTotal, lang),
      }));

    if (matches.length > 0) {
      setDuplicateMatches(matches);
      setPendingDuplicateAction(() => executeCreateInvoice);
      return;
    }

    executeCreateInvoice();
  };

  const handleDeleteInvoice = (inv: Invoice) => {
    if (isReadOnly) return;
    setInvToDelete(inv);
  };

  const filteredInvoices = db.invoices.filter((inv) =>
    matchesAnyField([inv.invoiceNo, inv.partyName], search)
  );

  // If viewing single invoice voucher
  if (selectedInvoice) {
    const invoiceParty =
      db.parties.find((p) => p.id === selectedInvoice.partyId) ||
      db.parties.find((p) => p.name === selectedInvoice.partyName);

    return (
      <div className="space-y-6">
        <div className="no-print flex items-center justify-between">
          <button
            onClick={() => setSelectedInvoice(null)}
            className="flex items-center space-x-2 text-xs font-bold text-slate-600 hover:text-slate-900 bg-white border border-slate-300 px-3 py-2 rounded-lg"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>ইনভয়েস তালিকায় ফিরে যান</span>
          </button>

          <button
            onClick={() => triggerPrint()}
            className="px-4 py-2 bg-emerald-700 hover:bg-emerald-800 text-white rounded-lg text-xs font-bold flex items-center space-x-1.5 shadow-xs"
          >
            <Printer className="w-4 h-4" />
            <span>ইনভয়েস প্রিন্ট করুন</span>
          </button>
        </div>

        {/* Printable Invoice Container */}
        <div className="bg-white rounded-2xl border border-slate-200 p-8 shadow-xs max-w-4xl mx-auto print-container">
          <PrintHeader
            title="বিল / ইনভয়েস (BILL / INVOICE)"
            documentNo={selectedInvoice.invoiceNo}
            date={selectedInvoice.date}
          />

          {/* Party and Invoice Details */}
          <div className="grid grid-cols-2 gap-6 my-6 text-xs text-slate-800 border bg-slate-50/50 p-4 rounded-xl">
            <div>
              <p className="text-[10px] font-bold text-slate-400 uppercase">গ্রাহক / পার্টির বিবরণ</p>
              <h3 className="text-base font-bold text-slate-900 mt-1">{invoiceParty?.name || selectedInvoice.partyName}</h3>
              {invoiceParty && (
                <div className="mt-1 space-y-0.5 text-slate-600">
                  {invoiceParty.contactPerson && <p>যোগাযোগ: {invoiceParty.contactPerson}</p>}
                  {invoiceParty.address && <p>ঠিকানা: {invoiceParty.address}</p>}
                  {invoiceParty.phone && (
                    <div className="flex items-center space-x-1">
                      <span>ফোন:</span>
                      <PhoneLink phone={invoiceParty.phone} showWhatsApp={true} />
                    </div>
                  )}
                </div>
              )}
            </div>

            <div className="text-right space-y-1">
              <p className="text-[10px] font-bold text-slate-400 uppercase">ইনভয়েস সারাংশ</p>
              <p className="font-mono font-bold text-slate-900 text-sm">{selectedInvoice.invoiceNo}</p>
              <p>তারিখ: <b>{formatDate(selectedInvoice.date, lang)}</b></p>
              {selectedInvoice.includePreviousDue !== false && selectedInvoice.previousDue > 0 && (
                <p>পূর্বের বকেয়া: <b>{formatCurrency(selectedInvoice.previousDue, lang)}</b></p>
              )}
            </div>
          </div>

          {/* Items Table */}
          <table className="w-full text-xs text-left my-6 border">
            <thead className="bg-slate-100 text-slate-800 font-bold border-b">
              <tr>
                <th className="p-3 text-center">ক্রমিক</th>
                <th className="p-3">কাজের তারিখ</th>
                <th className="p-3">কাজের বিবরণ / বইয়ের নাম</th>
                <th className="p-3 text-center">ফর্মা</th>
                <th className="p-3 text-center">ছাপার বিবরণ (কপি/রিম)</th>
                <th className="p-3 text-center">বিলিং পরিমাণ ও একক</th>
                <th className="p-3 text-right">দর / রেট (৳)</th>
                <th className="p-3 text-right">মোট টাকা (৳)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 font-medium">
              {selectedInvoice.items.map((item, idx) => {
                const prod = item.productionId ? db.productions.find((p) => p.id === item.productionId) : null;
                const workDate = item.productionDate || prod?.date;
                const resolvedBasis: BillingBasis =
                  item.billingBasis || ((item.copies || 0) <= 2000 ? 'plate' : 'ream');
                const unitLabel =
                  item.unit ||
                  (resolvedBasis === 'book'
                    ? 'পিস'
                    : resolvedBasis === 'forma'
                    ? 'ফর্মা'
                    : resolvedBasis === 'plate'
                    ? 'প্লেট'
                    : 'রিম');

                return (
                  <tr key={idx}>
                    <td className="px-2.5 py-2 text-center tabular-nums">{idx + 1}</td>
                    <td className="px-2.5 py-2 whitespace-nowrap tabular-nums font-semibold text-slate-800">
                      {workDate ? formatDate(workDate, lang, numFmt) : '-'}
                    </td>
                    <td className="px-2.5 py-2">
                      <p className="font-bold text-slate-900">{item.bookName}</p>
                    </td>
                    <td className="px-2.5 py-2 text-center tabular-nums">
                      {item.forma ? formatNumber(item.forma, lang, numFmt) : '-'}
                    </td>
                    <td className="px-2.5 py-2 text-center tabular-nums">
                      {resolvedBasis === 'book' ? (
                        <div className="space-y-0.5">
                          <span className="font-semibold block">{formatNumber(item.quantity, lang, numFmt)} পিস বই</span>
                          {(item.totalPages !== undefined || item.blackPages !== undefined || item.colorPages !== undefined) && (
                            <span className="text-[10px] text-slate-600 block">
                              মোট পৃষ্ঠা: {formatNumber(item.totalPages || 0, lang, numFmt)} | কালো: {formatNumber(item.blackPages || 0, lang, numFmt)} | রঙিন: {formatNumber(item.colorPages || 0, lang, numFmt)}
                            </span>
                          )}
                        </div>
                      ) : (
                        <>
                          <span className="font-semibold">{formatNumber(item.copies, lang, numFmt)} কপি</span>
                          {item.reams ? <span className="text-slate-500 text-[10px] block">({formatNumber(item.reams, lang, numFmt)} রিম)</span> : null}
                        </>
                      )}
                    </td>
                    <td className="px-2.5 py-2 text-center font-bold tabular-nums">
                      {formatNumber(item.quantity, lang, numFmt)} <span className="text-[10px] font-semibold text-slate-600">{unitLabel}</span>
                    </td>
                    <td className="px-2.5 py-2 text-right tabular-nums whitespace-nowrap">
                      {formatCurrency(item.rate, lang)} <span className="text-[10px] text-slate-500">/{unitLabel}</span>
                    </td>
                    <td className="px-2.5 py-2 text-right font-bold text-slate-900 tabular-nums">
                      {formatCurrency(item.amount, lang)}
                    </td>
                  </tr>
                );
              })}
            </tbody>
            <tbody className="border-t font-semibold text-slate-800 bg-slate-50 print-totals-group">
              <tr>
                <td colSpan={7} className="p-2.5 text-right">উপ-মোট (Subtotal):</td>
                <td className="p-2.5 text-right font-bold tabular-nums">{formatCurrency(selectedInvoice.subtotal, lang)}</td>
              </tr>
              {selectedInvoice.discount > 0 && (
                <tr>
                  <td colSpan={7} className="p-2.5 text-right text-rose-600">বিশেষ ছাড় (Discount):</td>
                  <td className="p-2.5 text-right font-bold text-rose-600 tabular-nums">- {formatCurrency(selectedInvoice.discount, lang)}</td>
                </tr>
              )}
              {selectedInvoice.extraCharges > 0 && (
                <tr>
                  <td colSpan={7} className="p-2.5 text-right">অতিরিক্ত চার্জ:</td>
                  <td className="p-2.5 text-right font-bold tabular-nums">{formatCurrency(selectedInvoice.extraCharges, lang)}</td>
                </tr>
              )}
              <tr className="bg-slate-100 text-sm font-black text-slate-900 border-t border-b">
                <td colSpan={7} className="p-3 text-right">চলতি বিল সর্বমোট (Grand Total):</td>
                <td className="p-3 text-right text-emerald-800 tabular-nums">{formatCurrency(selectedInvoice.grandTotal, lang)}</td>
              </tr>
              {selectedInvoice.includePreviousDue !== false && selectedInvoice.previousDue > 0 && (
                <tr>
                  <td colSpan={7} className="p-2 text-right">পূর্বের বকেয়া:</td>
                  <td className="p-2 text-right tabular-nums">{formatCurrency(selectedInvoice.previousDue, lang)}</td>
                </tr>
              )}
              <tr>
                <td colSpan={7} className="p-2 text-right text-emerald-700">নগদ প্রাপ্তি / জমা:</td>
                <td className="p-2 text-right text-emerald-700 font-bold tabular-nums">- {formatCurrency(selectedInvoice.paidAmount, lang)}</td>
              </tr>
              <tr className="bg-amber-50 text-amber-900 font-black text-sm border-t">
                <td colSpan={7} className="p-3 text-right">
                  {selectedInvoice.includePreviousDue !== false && selectedInvoice.previousDue > 0
                    ? 'সর্বমোট প্রদেয় / বর্তমান মোট বকেয়া (Net Due):'
                    : 'চলতি বিলের অবশিষ্ট বকেয়া (Current Bill Due):'}
                </td>
                <td className="p-3 text-right tabular-nums">{formatCurrency(selectedInvoice.currentDue, lang)}</td>
              </tr>
            </tbody>
          </table>

          {/* Amount In Words */}
          <PrintAmountInWords amount={selectedInvoice.grandTotal} lang={lang} />

          {selectedInvoice.notes && (
            <div className="p-3 bg-slate-50 rounded-lg text-xs text-slate-600 mb-6">
              <b>শর্তাবলী ও মন্তব্য:</b> {selectedInvoice.notes}
            </div>
          )}

          <PrintSignatures />
        </div>
      </div>
    );
  }

  // Party-wise billing summary (billed vs unbilled)
  const partyBillingStatuses = db.parties
    .map((party) => {
      const unbilledProds = db.productions.filter(
        (prod) => prod.partyId === party.id && !prod.isBilled
      );
      const partyInvoices = db.invoices
        .filter(
          (inv) =>
            inv.partyId === party.id || isSameNormalized(inv.partyName, party.name)
        )
        .sort((a, b) => (b.date || '').localeCompare(a.date || ''));
      const totalBilledAmount = partyInvoices.reduce((sum, inv) => sum + (inv.grandTotal || 0), 0);
      const unbilledCopies = unbilledProds.reduce((sum, prod) => sum + (prod.copies || 0), 0);
      const unbilledPlates = unbilledProds.reduce((sum, prod) => sum + (prod.plates || 0), 0);
      const unbilledReams = Math.round(unbilledProds.reduce((sum, prod) => sum + (prod.reams || 0), 0) * 100) / 100;
      const latestUnbilledDate = unbilledProds
        .map((prod) => prod.date)
        .sort()
        .slice(-1)[0];

      return {
        party,
        unbilledProds,
        unbilledCount: unbilledProds.length,
        unbilledCopies,
        unbilledPlates,
        unbilledReams,
        latestUnbilledDate,
        partyInvoices,
        invoiceCount: partyInvoices.length,
        latestInvoice: partyInvoices[0] || null,
        totalBilledAmount,
        balance: getPartyBalance(party.id),
      };
    })
    .filter((row) => row.unbilledCount > 0 || row.invoiceCount > 0)
    .sort((a, b) => {
      if (a.unbilledCount > 0 && b.unbilledCount === 0) return -1;
      if (a.unbilledCount === 0 && b.unbilledCount > 0) return 1;
      return b.unbilledCount - a.unbilledCount || a.party.name.localeCompare(b.party.name);
    });

  const pendingBillingPartyCount = partyBillingStatuses.filter((r) => r.unbilledCount > 0).length;
  const billedCompletedPartyCount = partyBillingStatuses.filter(
    (r) => r.unbilledCount === 0 && r.invoiceCount > 0
  ).length;
  const totalUnbilledWorkCount = partyBillingStatuses.reduce((sum, r) => sum + r.unbilledCount, 0);

  const filteredPartyBillingStatuses = partyBillingStatuses.filter((row) => {
    const matchFilter =
      partyStatusFilter === 'pending'
        ? row.unbilledCount > 0
        : partyStatusFilter === 'billed'
        ? row.invoiceCount > 0 && row.unbilledCount === 0
        : true;
    const matchSearch = partyStatusSearch
      ? matchesAnyField([row.party.name, row.party.phone, row.party.contactPerson], partyStatusSearch)
      : true;
    return matchFilter && matchSearch;
  });

  // Master Invoice List & Party Status View
  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="no-print flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
        <div>
          <h2 className="text-xl font-bold text-slate-900">{t.invoiceList}</h2>
          <p className="text-xs text-slate-500">
            প্রিন্টিং বিল ও ইনভয়েস রেজিস্টার | মোট ইস্যুকৃত বিল: {db.invoices.length} টি
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          <button
            onClick={() => triggerPrint()}
            className="px-3.5 py-2 bg-slate-800 hover:bg-slate-900 text-white rounded-xl text-xs font-bold flex items-center space-x-1.5 shadow-xs transition"
          >
            <Printer className="w-4 h-4" />
            <span>প্রিন্ট তালিকা</span>
          </button>
          {!isReadOnly && (
            <button
              onClick={handleOpenCreateModal}
              className="px-4 py-2 bg-emerald-700 hover:bg-emerald-800 text-white rounded-xl text-xs font-bold flex items-center space-x-2 shadow-xs transition"
            >
              <Plus className="w-4 h-4" />
              <span>{t.createInvoice}</span>
            </button>
          )}
        </div>
      </div>

      {/* View Switcher: Invoice List vs Party Billing Status */}
      <div className="no-print flex flex-wrap items-center justify-between gap-3 bg-white p-2 rounded-2xl border border-slate-200 shadow-xs">
        <div className="flex flex-wrap gap-1.5 bg-slate-100 p-1 rounded-xl">
          <button
            type="button"
            onClick={() => setActiveView('invoices')}
            className={`px-3.5 py-1.5 rounded-lg text-xs font-bold flex items-center space-x-1.5 transition cursor-pointer ${
              activeView === 'invoices'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <FileText className="w-3.5 h-3.5" />
            <span>ইনভয়েস তালিকা ({formatNumber(db.invoices.length, lang, numFmt)})</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveView('party-status')}
            className={`px-3.5 py-1.5 rounded-lg text-xs font-bold flex items-center space-x-1.5 transition cursor-pointer ${
              activeView === 'party-status'
                ? 'bg-emerald-700 text-white shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <CheckCircle className="w-3.5 h-3.5" />
            <span>পার্টি বিলিং স্ট্যাটাস (বিল হয়েছে / বাকি)</span>
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-[11px] font-bold px-2">
          <span className="px-2.5 py-1 rounded-lg bg-amber-50 text-amber-800 border border-amber-200">
            বিল বাকি: {formatNumber(pendingBillingPartyCount, lang, numFmt)} পার্টি ({formatNumber(totalUnbilledWorkCount, lang, numFmt)} কাজ)
          </span>
          <span className="px-2.5 py-1 rounded-lg bg-emerald-50 text-emerald-800 border border-emerald-200">
            বিল সম্পন্ন: {formatNumber(billedCompletedPartyCount, lang, numFmt)} পার্টি
          </span>
        </div>
      </div>

      {activeView === 'party-status' ? (
        <>
          <div className="print-only">
            <PrintHeader
              title="পার্টি বিলিং স্ট্যাটাস বিবরণী (Party Billing Status)"
              subtitle={`বিল বাকি: ${pendingBillingPartyCount} পার্টি (${totalUnbilledWorkCount} কাজ) | বিল সম্পন্ন: ${billedCompletedPartyCount} পার্টি`}
            />
          </div>

          {/* Summary Cards */}
          <div className="no-print grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="bg-white p-3.5 rounded-2xl border border-amber-200 bg-amber-50/20 shadow-xs">
              <span className="text-[11px] font-bold text-amber-800 block">বিল বাকি আছে (অপেক্ষমাণ পার্টি)</span>
              <span className="text-xl font-black text-amber-900 mt-1 block">
                {formatNumber(pendingBillingPartyCount, lang, numFmt)} টি পার্টি
              </span>
              <span className="text-[10px] text-amber-700 font-semibold">
                মোট {formatNumber(totalUnbilledWorkCount, lang, numFmt)} টি কাজের বিল এখনো তৈরি হয়নি
              </span>
            </div>
            <div className="bg-white p-3.5 rounded-2xl border border-emerald-200 bg-emerald-50/20 shadow-xs">
              <span className="text-[11px] font-bold text-emerald-800 block">সম্পূর্ণ বিল করা হয়েছে</span>
              <span className="text-xl font-black text-emerald-900 mt-1 block">
                {formatNumber(billedCompletedPartyCount, lang, numFmt)} টি পার্টি
              </span>
              <span className="text-[10px] text-emerald-700 font-semibold">
                সকল প্রডাকশন কাজের বিল সম্পন্ন
              </span>
            </div>
            <div className="bg-white p-3.5 rounded-2xl border border-slate-200 shadow-xs">
              <span className="text-[11px] font-bold text-slate-600 block">মোট সক্রিয় বিলিং পার্টি</span>
              <span className="text-xl font-black text-slate-900 mt-1 block">
                {formatNumber(partyBillingStatuses.length, lang, numFmt)} টি পার্টি
              </span>
              <span className="text-[10px] text-slate-500 font-semibold">
                মোট ইস্যুকৃত ইনভয়েস: {formatNumber(db.invoices.length, lang, numFmt)} টি
              </span>
            </div>
          </div>

          {/* Filter & Search Bar */}
          <div className="no-print bg-white p-3 rounded-2xl border border-slate-200 shadow-xs flex flex-wrap gap-3 items-center">
            <div className="flex space-x-1 bg-slate-100 p-1 rounded-xl">
              <button
                type="button"
                onClick={() => setPartyStatusFilter('all')}
                className={`px-3 py-1 text-xs font-bold rounded-lg transition cursor-pointer ${
                  partyStatusFilter === 'all' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
                }`}
              >
                সব ({formatNumber(partyBillingStatuses.length, lang, numFmt)})
              </button>
              <button
                type="button"
                onClick={() => setPartyStatusFilter('pending')}
                className={`px-3 py-1 text-xs font-bold rounded-lg transition cursor-pointer ${
                  partyStatusFilter === 'pending' ? 'bg-amber-600 text-white shadow-xs' : 'text-slate-600'
                }`}
              >
                বিল বাকি ({formatNumber(pendingBillingPartyCount, lang, numFmt)})
              </button>
              <button
                type="button"
                onClick={() => setPartyStatusFilter('billed')}
                className={`px-3 py-1 text-xs font-bold rounded-lg transition cursor-pointer ${
                  partyStatusFilter === 'billed' ? 'bg-emerald-700 text-white shadow-xs' : 'text-slate-600'
                }`}
              >
                বিল হয়েছে ({formatNumber(billedCompletedPartyCount, lang, numFmt)})
              </button>
            </div>

            <div className="flex-1 min-w-[200px] flex items-center space-x-2 px-2">
              <Search className="w-4 h-4 text-slate-400 shrink-0" />
              <input
                type="text"
                autoComplete="off"
                value={partyStatusSearch}
                onChange={(e) => setPartyStatusSearch(e.target.value)}
                placeholder="পার্টির নাম বা ফোন লিখে খুঁজুন..."
                className="w-full text-xs outline-none bg-transparent"
              />
              {partyStatusSearch && (
                <button
                  type="button"
                  onClick={() => setPartyStatusSearch('')}
                  className="text-slate-400 hover:text-slate-700 cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          </div>

          {/* Party Billing Status Table */}
          <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden shadow-xs">
            <div className="overflow-x-auto">
              <table className="w-full text-[11px] sm:text-xs text-left">
                <thead className="bg-slate-100 text-slate-700 font-bold border-b">
                  <tr>
                    <th className="px-3 py-2.5">পার্টির নাম ও বকেয়া</th>
                    <th className="px-3 py-2.5">বিলিং অবস্থা (স্ট্যাটাস)</th>
                    <th className="px-3 py-2.5">বকেয়া প্রডাকশন কাজ</th>
                    <th className="px-3 py-2.5">ইস্যুকৃত বিল / সর্বশেষ বিল</th>
                    <th className="px-3 py-2.5 text-right no-print">অ্যাকশন</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 font-medium">
                  {filteredPartyBillingStatuses.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="p-8 text-center text-slate-400">
                        এই ফিল্টারে কোনো পার্টি পাওয়া যায়নি।
                      </td>
                    </tr>
                  ) : (
                    filteredPartyBillingStatuses.map((row) => (
                      <tr key={row.party.id} className="hover:bg-slate-50 transition">
                        <td className="px-3 py-2.5">
                          <div className="font-bold text-slate-900">{row.party.name}</div>
                          <div className="text-[10.5px] text-slate-500 flex flex-wrap items-center gap-x-2">
                            {row.party.phone && <span>{row.party.phone}</span>}
                            <span>• পাওনা বকেয়া: <b className="text-amber-800">{formatCurrency(row.balance, lang)}</b></span>
                          </div>
                        </td>
                        <td className="px-3 py-2.5">
                          {row.unbilledCount > 0 ? (
                            <div className="space-y-1">
                              <span className="inline-flex items-center px-2 py-0.5 rounded-lg bg-amber-100 text-amber-900 border border-amber-300 text-[11px] font-black">
                                বিল বাকি ({formatNumber(row.unbilledCount, lang, numFmt)}টি কাজ)
                              </span>
                              {row.invoiceCount > 0 && (
                                <span className="block text-[10px] text-emerald-700 font-bold">
                                  আগে {formatNumber(row.invoiceCount, lang, numFmt)}টি বিল হয়েছে
                                </span>
                              )}
                            </div>
                          ) : (
                            <span className="inline-flex items-center px-2 py-0.5 rounded-lg bg-emerald-100 text-emerald-900 border border-emerald-300 text-[11px] font-black">
                              ✓ বিল করা হয়েছে ({formatNumber(row.invoiceCount, lang, numFmt)}টি বিল)
                            </span>
                          )}
                        </td>
                        <td className="px-3 py-2.5">
                          {row.unbilledCount > 0 ? (
                            <div>
                              <span className="font-bold text-slate-900 block">
                                {formatNumber(row.unbilledCopies, lang, numFmt)} কপি • {formatNumber(row.unbilledPlates, lang, numFmt)} প্লেট • {formatNumber(row.unbilledReams, lang, numFmt)} রিম
                              </span>
                              {row.latestUnbilledDate && (
                                <span className="text-[10px] text-slate-500">
                                  সর্বশেষ কাজ: {formatDate(row.latestUnbilledDate, lang)}
                                </span>
                              )}
                            </div>
                          ) : (
                            <span className="text-emerald-700 text-[11px] font-semibold">
                              কোনো কাজ বাকি নেই
                            </span>
                          )}
                        </td>
                        <td className="px-3 py-2.5">
                          {row.latestInvoice ? (
                            <div>
                              <span className="font-bold text-slate-900 block">
                                মোট {formatCurrency(row.totalBilledAmount, lang)} ({formatNumber(row.invoiceCount, lang, numFmt)}টি)
                              </span>
                              <span className="text-[10px] text-slate-500 font-mono">
                                সর্বশেষ: {row.latestInvoice.invoiceNo} ({formatDate(row.latestInvoice.date, lang)})
                              </span>
                            </div>
                          ) : (
                            <span className="text-slate-400 text-[11px]">এখনো বিল করা হয়নি</span>
                          )}
                        </td>
                        <td className="px-3 py-2.5 text-right no-print">
                          <div className="flex flex-wrap justify-end gap-1.5">
                            {row.unbilledCount > 0 && !isReadOnly && (
                              <button
                                type="button"
                                onClick={() => handleOpenCreateForParty(row.party.id)}
                                className="px-2.5 py-1 bg-emerald-700 hover:bg-emerald-800 text-white rounded-lg text-[11px] font-bold flex items-center space-x-1 shadow-2xs cursor-pointer"
                              >
                                <Plus className="w-3 h-3" />
                                <span>বিল তৈরি করুন</span>
                              </button>
                            )}
                            {row.latestInvoice && (
                              <button
                                type="button"
                                onClick={() => setSelectedInvoice(row.latestInvoice)}
                                className="px-2.5 py-1 bg-white hover:bg-slate-100 text-slate-800 border border-slate-300 rounded-lg text-[11px] font-bold flex items-center space-x-1 cursor-pointer"
                              >
                                <Eye className="w-3 h-3 text-emerald-700" />
                                <span>বিল দেখুন</span>
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </>
      ) : (
        <>
          <div className="print-only">
            <PrintHeader
              title="প্রিন্টিং বিল ও ইনভয়েস রেজিস্টার (Billing Register)"
              subtitle={`মোট ইস্যুকৃত বিল: ${filteredInvoices.length} টি`}
            />
          </div>

          {/* Search Bar */}
          <div className="no-print bg-white p-3 rounded-2xl border border-slate-200 shadow-xs flex items-center space-x-3">
            <Search className="w-4 h-4 text-slate-400 shrink-0 ml-2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="ইনভয়েস নম্বর বা পার্টির নাম..."
              className="w-full text-xs outline-none bg-transparent"
            />
          </div>

          {/* Billing Visual Analytics */}
          <SectorChartPanel
            title="বিলিং ও ইনভয়েস গ্রাফ"
            subtitle={`মোট ইনভয়েস: ${formatNumber(filteredInvoices.length, lang, numFmt)} টি`}
            className="no-print"
          >
            {(() => {
              const invBars = filteredInvoices.slice(-10).map((inv) => ({
                label: inv.invoiceNo,
                value: inv.grandTotal,
                secondaryValue: inv.paidAmount,
              }));
              const sumPaid = filteredInvoices.reduce((s, inv) => s + (inv.paidAmount || 0), 0);
              const sumDue = filteredInvoices.reduce((s, inv) => s + Math.max(0, inv.currentDue || 0), 0);
              return (
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                  <VerticalBarChart
                    title="সাম্প্রতিক ইনভয়েস (মোট বিল বনাম জমা)"
                    data={invBars}
                    primaryLabel="মোট বিল"
                    secondaryLabel="নগদ জমা"
                    primaryColor="#4f46e5"
                    secondaryColor="#059669"
                    valueType="currency"
                    lang={lang}
                    numFmt={numFmt}
                  />
                  <DonutChartCard
                    title="ইনভয়েস আদায় বনাম বকেয়া"
                    slices={[
                      { label: 'আদায়কৃত টাকা', value: sumPaid, color: '#059669' },
                      { label: 'বকেয়া টাকা', value: sumDue, color: '#d97706' },
                    ]}
                    centerLabel="মোট হিসাব"
                    valueType="currency"
                    lang={lang}
                    numFmt={numFmt}
                  />
                </div>
              );
            })()}
          </SectorChartPanel>

          {/* Invoices Table */}
          <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden shadow-xs">
            <div className="overflow-x-auto">
              <table className="w-full text-[11px] sm:text-xs text-left">
                <thead className="bg-slate-100 text-slate-700 font-bold border-b">
                  <tr>
                    <th className="px-2 py-2.5">তারিখ ও নং</th>
                    <th className="px-2 py-2.5">পার্টির নাম</th>
                    <th className="px-2 py-2.5">কাজের বিবরণ</th>
                    <th className="px-2 py-2.5 text-right">চলতি বিল</th>
                    <th className="px-2 py-2.5 text-right">জমা</th>
                    <th className="px-2 py-2.5 text-right">বকেয়া</th>
                    <th className="px-2 py-2.5 text-right">অ্যাকশন</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 font-medium">
                  {filteredInvoices.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="p-8 text-center text-slate-400">
                        কোনো ইনভয়েস তৈরি করা হয়নি। নতুন বিল তৈরি করতে উপরের বাটনে ক্লিক করুন।
                      </td>
                    </tr>
                  ) : (
                    filteredInvoices.map((inv) => (
                      <tr key={inv.id} className="hover:bg-slate-50 transition">
                        <td className="px-2 py-2.5 whitespace-nowrap">
                          <span className="font-mono font-bold text-slate-900 block">{inv.invoiceNo}</span>
                          <span className="text-[10px] text-slate-500">{formatDate(inv.date, lang)}</span>
                        </td>
                        <td className="px-2 py-2.5 font-bold text-slate-800">{inv.partyName}</td>
                        <td className="px-2 py-2.5 text-slate-600 truncate max-w-[180px]" title={inv.items.map((i) => i.bookName).join(', ')}>
                          {inv.items.map((i) => i.bookName).join(', ')}
                        </td>
                        <td className="px-2 py-2.5 text-right font-bold text-slate-900 whitespace-nowrap">
                          {formatCurrency(inv.grandTotal, lang)}
                        </td>
                        <td className="px-2 py-2.5 text-right text-emerald-700 font-semibold whitespace-nowrap">
                          {formatCurrency(inv.paidAmount, lang)}
                        </td>
                        <td className="px-2 py-2.5 text-right font-black text-amber-700 whitespace-nowrap">
                          {formatCurrency(inv.currentDue, lang)}
                        </td>
                        <td className="px-2 py-2.5 text-right">
                          <div className="flex justify-end space-x-0.5">
                            <button
                              onClick={() => setSelectedInvoice(inv)}
                              className="p-1.5 text-emerald-600 hover:bg-emerald-50 rounded"
                              title="ভাউচার দেখুন"
                            >
                              <Eye className="w-3.5 h-3.5" />
                            </button>
                            <button
                              onClick={() => {
                                setSelectedInvoice(inv);
                                setTimeout(() => triggerPrint(), 80);
                              }}
                              className="p-1.5 text-slate-600 hover:text-emerald-700 hover:bg-emerald-50 rounded"
                              title="ইনভয়েস প্রিন্ট করুন"
                            >
                              <Printer className="w-3.5 h-3.5" />
                            </button>
                            {!isReadOnly && (
                              <>
                                <button
                                  onClick={() => handleOpenEditModal(inv)}
                                  className="p-1.5 text-slate-500 hover:text-indigo-700 hover:bg-indigo-50 rounded"
                                  title="বিল সংশোধন (Edit)"
                                >
                                  <Edit2 className="w-3.5 h-3.5" />
                                </button>
                                <button
                                  onClick={() => handleDeleteInvoice(inv)}
                                  className="p-1.5 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded"
                                  title="বিল মুছুন"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </>
                            )}
                          </div>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}

      {/* Modal: Create/Edit Invoice — 1-Page Compact Two-Column Layout */}
      {isCreateModalOpen && (
        <div className="fixed inset-0 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-2 sm:p-4 z-50 overflow-y-auto">
          <div className="bg-white rounded-2xl max-w-5xl w-full p-4 shadow-2xl border my-auto max-h-[95vh] overflow-y-auto">
            <div className="flex items-center justify-between pb-2 mb-2.5 border-b border-slate-200">
              <h3 className="text-sm sm:text-base font-bold text-slate-900">
                {editingInvoice ? `প্রিন্টিং বিল সংশোধন (${editingInvoice.invoiceNo})` : 'নতুন প্রিন্টিং বিল তৈরি করুন'}
              </h3>
              <button
                type="button"
                onClick={() => {
                  setIsCreateModalOpen(false);
                  setEditingInvoice(null);
                }}
                className="p-1 text-slate-400 hover:text-slate-700 rounded-lg hover:bg-slate-100"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {formError && (
              <div className="p-2 mb-2.5 bg-rose-50 border border-rose-200 text-rose-700 rounded-xl text-xs font-semibold">
                {formError}
              </div>
            )}

            <form onSubmit={handleSaveInvoice} className="space-y-2.5">
              {/* Top Row: Party Search + Invoice Date + Optional Previous Due */}
              <div className="grid grid-cols-1 md:grid-cols-12 gap-2.5 items-end">
                <div className={`${previousDue > 0 ? 'md:col-span-5' : 'md:col-span-9'} relative`}>
                  <div className="flex items-center justify-between mb-0.5">
                    <label className="block text-[11px] font-semibold text-slate-700">পার্টি / কাস্টমার নির্বাচন *</label>
                    {selectedParty && (
                      <span className="text-[10px] text-emerald-700 font-bold bg-emerald-50 px-1.5 rounded border border-emerald-200">
                        ✓ বকেয়া: {formatCurrency(previousDue, lang)}
                      </span>
                    )}
                  </div>
                  {selectedParty ? (
                    <div className="flex items-center justify-between border border-emerald-300 bg-emerald-50/70 rounded-lg px-2.5 py-1.5 text-xs">
                      <span className="font-bold text-emerald-950 truncate">
                        {selectedParty.name} (বকেয়া: ৳{previousDue})
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedPartyId('');
                          setPartySearch('');
                          setSelectedProdIds([]);
                          setCustomItems([]);
                          setIsPartyDropdownOpen(false);
                        }}
                        className="text-slate-500 hover:text-rose-600 p-0.5 shrink-0 ml-2"
                        title="পার্টি পরিবর্তন করুন"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    </div>
                  ) : (
                    <div className="relative">
                      <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-2 pointer-events-none" />
                      <input
                        type="text"
                        autoComplete="off"
                        value={partySearch}
                        onChange={(e) => {
                          setPartySearch(e.target.value);
                          setIsPartyDropdownOpen(true);
                        }}
                        onFocus={() => setIsPartyDropdownOpen(true)}
                        placeholder="পার্টির নাম বা ফোন দিয়ে সার্চ করুন..."
                        className="w-full border border-slate-300 rounded-lg pl-8 pr-7 py-1.5 text-xs font-bold text-slate-900 bg-white"
                      />
                      {partySearch && (
                        <button
                          type="button"
                          onClick={() => {
                            setPartySearch('');
                            setIsPartyDropdownOpen(false);
                          }}
                          className="absolute right-2 top-1.5 text-slate-400 hover:text-slate-700"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  )}

                  {!selectedParty && isPartyDropdownOpen && partySearch.trim().length > 0 && (
                    <div className="absolute top-full left-0 right-0 z-30 mt-1 bg-white border border-slate-200 rounded-xl shadow-2xl max-h-48 overflow-y-auto">
                      {db.parties
                        .filter((p) => matchesAnyField([p.name, p.phone], partySearch))
                        .map((p) => (
                          <button
                            type="button"
                            key={p.id}
                            onClick={() => {
                              setSelectedPartyId(p.id);
                              setPartySearch('');
                              setSelectedProdIds([]);
                              setCustomItems([]);
                              setIsPartyDropdownOpen(false);
                            }}
                            className="w-full text-left p-2 hover:bg-emerald-50 border-b border-slate-100 flex justify-between items-center text-xs transition"
                          >
                            <div>
                              <span className="font-bold text-slate-900 block">{p.name}</span>
                              <span className="text-[10px] text-slate-400">
                                {p.phone || 'ফোন নেই'} • বকেয়া: ৳{getPartyBalance(p.id)}
                              </span>
                            </div>
                            <span className="text-[10px] font-bold text-emerald-700">নির্বাচন</span>
                          </button>
                        ))}
                      {db.parties.filter((p) => matchesAnyField([p.name, p.phone], partySearch)).length === 0 && (
                        <p className="p-2.5 text-center text-xs text-slate-400">
                          এই নামে কোনো পার্টি পাওয়া যায়নি
                        </p>
                      )}
                    </div>
                  )}
                </div>

                <div className="md:col-span-3">
                  <label className="block text-[11px] font-semibold text-slate-700 mb-0.5">তারিখ</label>
                  <input
                    type="date"
                    value={invoiceDate}
                    onChange={(e) => setInvoiceDate(e.target.value)}
                    className="w-full border rounded-lg px-2 py-1.5 text-xs font-semibold"
                  />
                </div>

                {previousDue > 0 && (
                  <div className="md:col-span-4 flex items-center space-x-2 p-1.5 px-2.5 bg-amber-50/80 rounded-lg border border-amber-200">
                    <input
                      type="checkbox"
                      id="includePreviousDue"
                      checked={includePreviousDue}
                      onChange={(e) => setIncludePreviousDue(e.target.checked)}
                      className="rounded text-emerald-700 focus:ring-emerald-500 w-4 h-4 cursor-pointer shrink-0"
                    />
                    <label htmlFor="includePreviousDue" className="text-[11px] font-bold text-slate-800 cursor-pointer leading-tight">
                      পূর্বের বকেয়া ({formatCurrency(previousDue, lang)}) বিলে যোগ করুন (ঐচ্ছিক)
                    </label>
                  </div>
                )}
              </div>

              {/* Main Split Grid: Left = Unbilled Work + Book Billing | Right = Items Rates + Summary */}
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-3 items-start">
                {/* Left Side: Unbilled Productions & Book-wise Billing */}
                <div className="lg:col-span-6 space-y-2.5">
                  {(() => {
                    const dcCount = unbilledProductions.filter((p) => {
                      const b = db.books.find((book) => book.id === p.bookId);
                      return getProductionCategory(p, b) === 'dc';
                    }).length;

                    const ddCount = unbilledProductions.filter((p) => {
                      const b = db.books.find((book) => book.id === p.bookId);
                      return getProductionCategory(p, b) === 'dd';
                    }).length;

                    const coverCount = unbilledProductions.filter((p) => {
                      const b = db.books.find((book) => book.id === p.bookId);
                      return getProductionCategory(p, b) === 'cover';
                    }).length;

                    const filteredUnbilled = unbilledProductions.filter((p) => {
                      if (unbilledCategoryFilter === 'all') return true;
                      const b = db.books.find((book) => book.id === p.bookId);
                      const cat = getProductionCategory(p, b);
                      if (unbilledCategoryFilter === 'dc') return cat === 'dc';
                      if (unbilledCategoryFilter === 'dd') return cat === 'dd';
                      if (unbilledCategoryFilter === 'cover') return cat === 'cover';
                      return true;
                    });

                    const selectedItemsCats = selectedProdIds.map((id) => {
                      const p = db.productions.find((prod) => prod.id === id);
                      if (!p) return 'other';
                      const b = db.books.find((book) => book.id === p.bookId);
                      return getProductionCategory(p, b);
                    });
                    const hasDc = selectedItemsCats.includes('dc');
                    const hasDd = selectedItemsCats.includes('dd');
                    const hasCover = selectedItemsCats.includes('cover');

                    let modeBadgeText = '';
                    if (selectedProdIds.length > 0) {
                      if (hasDc && !hasDd && !hasCover) modeBadgeText = '💡 মোড: শুধু ২০×৩০ DC';
                      else if (hasDd && !hasDc && !hasCover) modeBadgeText = '💡 মোড: শুধু ২৩×৩৬ DD';
                      else if (hasCover && !hasDc && !hasDd) modeBadgeText = '💡 মোড: শুধু কভার';
                      else modeBadgeText = '💡 মোড: কম্বাইন্ড বিল';
                    }

                    return (
                      <div className="border rounded-xl p-2.5 bg-slate-50 space-y-2">
                        <div className="flex flex-wrap items-center justify-between gap-1.5 pb-1.5 border-b border-slate-200">
                          <h4 className="text-xs font-bold text-slate-800 flex items-center space-x-1.5">
                            <span>প্রডাকশন তালিকা ({unbilledProductions.length} বকেয়া)</span>
                            {selectedProdIds.length > 0 && (
                              <span className="text-[10px] bg-emerald-100 text-emerald-800 px-1.5 py-0.2 rounded-full font-bold">
                                {selectedProdIds.length} নির্বাচিত
                              </span>
                            )}
                          </h4>

                          <div className="flex flex-wrap items-center gap-1">
                            <button
                              type="button"
                              disabled={dcCount === 0}
                              onClick={handleSelectOnlyDc}
                              className="px-1.5 py-0.5 text-[10px] font-bold rounded border bg-amber-50 text-amber-900 border-amber-300 hover:bg-amber-100 disabled:opacity-40"
                            >
                              ✓ DC ({dcCount})
                            </button>
                            <button
                              type="button"
                              disabled={ddCount === 0}
                              onClick={handleSelectOnlyDd}
                              className="px-1.5 py-0.5 text-[10px] font-bold rounded border bg-blue-50 text-blue-900 border-blue-300 hover:bg-blue-100 disabled:opacity-40"
                            >
                              ✓ DD ({ddCount})
                            </button>
                            <button
                              type="button"
                              disabled={coverCount === 0}
                              onClick={handleSelectOnlyCover}
                              className="px-1.5 py-0.5 text-[10px] font-bold rounded border bg-purple-50 text-purple-900 border-purple-300 hover:bg-purple-100 disabled:opacity-40"
                            >
                              ✓ কভার ({coverCount})
                            </button>
                            <button
                              type="button"
                              disabled={unbilledProductions.length === 0}
                              onClick={handleSelectAllCombined}
                              className="px-2 py-0.5 text-[10px] font-bold rounded border bg-emerald-700 text-white border-emerald-700 hover:bg-emerald-800 disabled:opacity-40"
                            >
                              ✓ সব বাছুন
                            </button>
                            {selectedProdIds.length > 0 && (
                              <button
                                type="button"
                                onClick={handleClearAllSelected}
                                className="px-1.5 py-0.5 text-[10px] font-bold rounded border bg-white text-rose-600 border-rose-300 hover:bg-rose-50"
                              >
                                ✕
                              </button>
                            )}
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center justify-between gap-1">
                          <div className="flex flex-wrap gap-1 bg-slate-200/70 p-0.5 rounded-lg text-[11px]">
                            {[
                              { id: 'all', label: 'সব', count: unbilledProductions.length },
                              { id: 'dc', label: 'DC', count: dcCount },
                              { id: 'dd', label: 'DD', count: ddCount },
                              { id: 'cover', label: 'কভার', count: coverCount },
                            ].map((tab) => (
                              <button
                                key={tab.id}
                                type="button"
                                onClick={() => setUnbilledCategoryFilter(tab.id as any)}
                                className={`px-2 py-0.5 rounded font-bold transition ${
                                  unbilledCategoryFilter === tab.id
                                    ? 'bg-white text-slate-900 shadow-xs'
                                    : 'text-slate-600 hover:text-slate-900'
                                }`}
                              >
                                {tab.label} ({tab.count})
                              </button>
                            ))}
                          </div>
                          {modeBadgeText && (
                            <span className="text-[10px] font-bold text-emerald-800 bg-emerald-50 px-2 py-0.5 rounded border border-emerald-200">
                              {modeBadgeText}
                            </span>
                          )}
                        </div>

                        {unbilledProductions.length === 0 ? (
                          <p className="text-xs text-amber-700 bg-amber-50 p-2.5 rounded text-center">
                            এই পার্টির কোনো বকেয়া প্রডাকশন নেই।
                          </p>
                        ) : filteredUnbilled.length === 0 ? (
                          <p className="text-xs text-slate-500 bg-white p-2.5 rounded border text-center">
                            এই ক্যাটাগরিতে বকেয়া কাজ নেই।
                          </p>
                        ) : (
                          <div className="max-h-40 overflow-y-auto divide-y divide-slate-200 border rounded-lg bg-white">
                            {filteredUnbilled.map((p) => {
                              const book = db.books.find((b) => b.id === p.bookId);
                              const isSelected = selectedProdIds.includes(p.id);
                              const isCover = p.itemType === 'cover';
                              const cat = getProductionCategory(p, book);

                              return (
                                <label
                                  key={p.id}
                                  className={`flex items-center justify-between p-2 text-[11px] cursor-pointer hover:bg-emerald-50/50 transition ${
                                    isSelected ? 'bg-emerald-50/90 font-bold border-l-4 border-l-emerald-600' : ''
                                  }`}
                                >
                                  <div className="flex items-center space-x-1.5 min-w-0">
                                    <input
                                      type="checkbox"
                                      checked={isSelected}
                                      onChange={() => handleToggleProd(p.id)}
                                      className="rounded text-emerald-600 focus:ring-emerald-500 w-3.5 h-3.5 cursor-pointer shrink-0"
                                    />
                                    <span className="tabular-nums text-slate-600 shrink-0">
                                      {formatDate(p.date, lang, numFmt)}
                                    </span>
                                    <span className="font-bold text-slate-900 truncate">{book?.name || 'অজ্ঞাত বই'}</span>
                                    {isCover ? (
                                      <span className="text-[9.5px] bg-purple-100 text-purple-900 px-1 rounded font-bold shrink-0">
                                        কভার
                                      </span>
                                    ) : cat === 'dc' ? (
                                      <span className="text-[9.5px] bg-amber-100 text-amber-900 px-1 rounded font-bold shrink-0">
                                        DC
                                      </span>
                                    ) : cat === 'dd' ? (
                                      <span className="text-[9.5px] bg-blue-100 text-blue-900 px-1 rounded font-bold shrink-0">
                                        DD
                                      </span>
                                    ) : null}
                                  </div>
                                  <div className="text-slate-600 text-right tabular-nums text-[10.5px] shrink-0 ml-1">
                                    {formatNumber(p.forma, lang, numFmt)} ফ | {formatNumber(p.copies, lang, numFmt)} ক | {formatNumber(p.reams, lang, numFmt)} রি
                                  </div>
                                </label>
                              );
                            })}
                          </div>
                        )}
                      </div>
                    );
                  })()}

                  {/* Book-Wise Billing Section */}
                  <div className="border border-indigo-200 rounded-xl p-2.5 bg-indigo-50/40 space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center space-x-1.5">
                        <BookOpen className="w-4 h-4 text-indigo-700 shrink-0" />
                        <h4 className="text-xs font-bold text-indigo-950">বই হিসেবে বিল যোগ (পিস × দর)</h4>
                      </div>
                      <button
                        type="button"
                        onClick={() => setIsBookBillExpanded((prev) => !prev)}
                        className="px-2.5 py-1 rounded-lg text-[10.5px] font-bold bg-indigo-700 hover:bg-indigo-800 text-white transition shrink-0"
                      >
                        {isBookBillExpanded ? 'বন্ধ করুন' : '+ বই বিল যোগ করুন'}
                      </button>
                    </div>

                    {isBookBillExpanded && (
                      <div className="bg-white p-2.5 rounded-xl border border-indigo-200 space-y-2 text-xs">
                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                          <select
                            value={bookBillBookId}
                            onChange={(e) => {
                              const bId = e.target.value;
                              setBookBillBookId(bId);
                              const found = db.books.find((b) => b.id === bId);
                              if (found) {
                                setBookBillName(found.name);
                                if (found.defaultRate && !bookBillRate) {
                                  setBookBillRate(found.defaultRate);
                                }
                              }
                            }}
                            className="w-full border rounded-lg p-1.5 text-xs font-bold text-slate-800 bg-white"
                          >
                            <option value="">-- বই বাছুন --</option>
                            {db.books
                              .filter((b) => !selectedPartyId || !b.partyIds?.length || b.partyIds.includes(selectedPartyId))
                              .map((b) => (
                                <option key={b.id} value={b.id}>
                                  {b.name}
                                </option>
                              ))}
                          </select>
                          <input
                            type="text"
                            value={bookBillName}
                            onChange={(e) => setBookBillName(e.target.value)}
                            placeholder="বইয়ের নাম *"
                            className="w-full border rounded-lg p-1.5 text-xs font-bold text-slate-900"
                          />
                          <input
                            type="date"
                            value={bookBillDate}
                            onChange={(e) => setBookBillDate(e.target.value)}
                            className="w-full border rounded-lg p-1.5 text-xs"
                          />
                        </div>

                        <div className="grid grid-cols-5 gap-1.5">
                          <div>
                            <label className="block text-[9.5px] font-bold text-indigo-900 mb-0.5">মোট পিস *</label>
                            <SmartNumberInput
                              min={0}
                              value={bookBillPieces}
                              onValueChange={setBookBillPieces}
                              className="w-full border border-indigo-300 rounded p-1 text-xs font-black text-indigo-950 bg-indigo-50/30 text-center"
                            />
                          </div>
                          <div>
                            <label className="block text-[9.5px] font-bold text-slate-700 mb-0.5">মোট পৃষ্ঠা</label>
                            <SmartNumberInput
                              min={0}
                              value={bookBillTotalPages}
                              onValueChange={setBookBillTotalPages}
                              className="w-full border rounded p-1 text-xs font-bold text-slate-900 text-center"
                            />
                          </div>
                          <div>
                            <label className="block text-[9.5px] font-bold text-slate-700 mb-0.5">কালো</label>
                            <SmartNumberInput
                              min={0}
                              value={bookBillBlackPages}
                              onValueChange={setBookBillBlackPages}
                              className="w-full border rounded p-1 text-xs font-bold text-slate-900 text-center"
                            />
                          </div>
                          <div>
                            <label className="block text-[9.5px] font-bold text-rose-700 mb-0.5">রঙিন</label>
                            <SmartNumberInput
                              min={0}
                              value={bookBillColorPages}
                              onValueChange={setBookBillColorPages}
                              className="w-full border rounded p-1 text-xs font-bold text-rose-700 text-center"
                            />
                          </div>
                          <div>
                            <label className="block text-[9.5px] font-bold text-emerald-800 mb-0.5">দর/পিস *</label>
                            <SmartNumberInput
                              min={0}
                              value={bookBillRate}
                              onValueChange={setBookBillRate}
                              className="w-full border border-emerald-300 rounded p-1 text-xs font-black text-emerald-900 bg-emerald-50/30 text-center"
                            />
                          </div>
                        </div>

                        <div className="flex items-center gap-2 pt-1">
                          <input
                            type="text"
                            value={bookBillNotes}
                            onChange={(e) => setBookBillNotes(e.target.value)}
                            placeholder="বিবরণ (ঐচ্ছিক)"
                            className="flex-1 border rounded-lg p-1.5 text-xs"
                          />
                          <span className="text-[11px] font-black text-indigo-800 shrink-0 tabular-nums">
                            {formatCurrency((bookBillPieces || 0) * (bookBillRate || 0), lang)}
                          </span>
                          <button
                            type="button"
                            onClick={handleAddBookBillItem}
                            className="px-2.5 py-1.5 bg-indigo-700 hover:bg-indigo-800 text-white rounded-lg text-[11px] font-bold flex items-center space-x-1 shrink-0"
                          >
                            <Plus className="w-3.5 h-3.5" />
                            <span>যোগ</span>
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                </div>

                {/* Right Side: Editable Rate Items + Financial Summary */}
                <div className="lg:col-span-6 space-y-2.5">
                  <div className="border rounded-xl p-2.5 bg-white space-y-2">
                    <div className="flex items-center justify-between pb-1 border-b border-slate-100">
                      <h4 className="text-xs font-bold text-slate-800">
                        নির্বাচিত আইটেমের দর ও পরিমাণ ({customItems.length} টি)
                      </h4>
                      <span className="text-[9.5px] text-emerald-800 bg-emerald-50 px-1.5 py-0.5 rounded border border-emerald-200 font-bold">
                        ≤২০০০ প্লেট / &gt;২০০০ রিম
                      </span>
                    </div>

                    {customItems.length === 0 ? (
                      <p className="text-xs text-slate-400 py-5 text-center">
                        বাম পাশের তালিকা থেকে কাজ নির্বাচন করুন বা বই হিসেবে বিল যোগ করুন
                      </p>
                    ) : (
                      <div className="max-h-48 overflow-y-auto space-y-2 pr-0.5">
                        {customItems.map((item, idx) => {
                          const resolvedBasis: BillingBasis =
                            item.billingBasis || ((item.copies || 0) <= 2000 ? 'plate' : 'ream');
                          const unitLabel =
                            item.unit ||
                            (resolvedBasis === 'book'
                              ? 'পিস'
                              : resolvedBasis === 'forma'
                              ? 'ফর্মা'
                              : resolvedBasis === 'plate'
                              ? 'প্লেট'
                              : 'রিম');

                          return (
                            <div key={item.id} className="p-2 rounded-lg border border-slate-200 bg-slate-50 space-y-1.5 text-xs">
                              <div className="flex items-center justify-between gap-1">
                                <span className="font-bold text-slate-900 truncate">{item.bookName}</span>
                                <div className="flex items-center space-x-1 shrink-0">
                                  <select
                                    value={resolvedBasis}
                                    onChange={(e) => handleBasisChange(idx, e.target.value as BillingBasis)}
                                    className="text-[10.5px] font-bold border rounded px-1.5 py-0.5 bg-white text-slate-800 cursor-pointer"
                                  >
                                    <option value="plate">প্লেট</option>
                                    <option value="ream">রিম</option>
                                    <option value="forma">ফর্মা</option>
                                    <option value="book">বই (পিস)</option>
                                  </select>
                                  <button
                                    type="button"
                                    onClick={() => handleRemoveCustomItem(idx)}
                                    className="p-0.5 text-slate-400 hover:text-rose-600 rounded"
                                    title="আইটেম বাদ দিন"
                                  >
                                    <X className="w-3.5 h-3.5" />
                                  </button>
                                </div>
                              </div>

                              {resolvedBasis === 'book' && (
                                <div className="grid grid-cols-3 gap-1.5 bg-indigo-50/50 p-1.5 rounded border border-indigo-100">
                                  <div className="flex items-center space-x-1">
                                    <span className="text-[9.5px] text-indigo-900 font-bold">পৃ:</span>
                                    <SmartNumberInput
                                      min={0}
                                      value={item.totalPages ?? 0}
                                      onValueChange={(v) => handleBookMetaChange(idx, 'totalPages', v)}
                                      className="w-full border rounded p-0.5 text-center font-bold bg-white text-[11px]"
                                    />
                                  </div>
                                  <div className="flex items-center space-x-1">
                                    <span className="text-[9.5px] text-slate-700 font-bold">কালো:</span>
                                    <SmartNumberInput
                                      min={0}
                                      value={item.blackPages ?? 0}
                                      onValueChange={(v) => handleBookMetaChange(idx, 'blackPages', v)}
                                      className="w-full border rounded p-0.5 text-center font-bold bg-white text-[11px]"
                                    />
                                  </div>
                                  <div className="flex items-center space-x-1">
                                    <span className="text-[9.5px] text-rose-700 font-bold">রঙিন:</span>
                                    <SmartNumberInput
                                      min={0}
                                      value={item.colorPages ?? 0}
                                      onValueChange={(v) => handleBookMetaChange(idx, 'colorPages', v)}
                                      className="w-full border rounded p-0.5 text-center font-bold bg-white text-rose-700 text-[11px]"
                                    />
                                  </div>
                                </div>
                              )}

                              <div className="grid grid-cols-12 gap-1.5 items-center">
                                <div className="col-span-4">
                                  <div className="relative">
                                    <SmartNumberInput
                                      min={0}
                                      value={item.quantity}
                                      onValueChange={(v) => handleQtyChange(idx, v)}
                                      className="w-full border rounded p-1 text-center font-bold bg-white text-slate-900 text-xs"
                                    />
                                    <span className="absolute right-1.5 top-1 text-[9.5px] text-slate-400 pointer-events-none">
                                      {unitLabel}
                                    </span>
                                  </div>
                                </div>
                                <div className="col-span-4">
                                  <div className="relative">
                                    <SmartNumberInput
                                      min={0}
                                      value={item.rate}
                                      onValueChange={(v) => handleRateChange(idx, v)}
                                      className="w-full border rounded p-1 text-center font-bold text-emerald-800 bg-white text-xs"
                                    />
                                    <span className="absolute right-1.5 top-1 text-[9.5px] text-slate-400 pointer-events-none">
                                      ৳
                                    </span>
                                  </div>
                                </div>
                                <div className="col-span-4 text-right font-black text-slate-900 bg-white py-1 px-2 rounded border border-slate-200 tabular-nums text-xs">
                                  {formatCurrency(item.amount, lang)}
                                </div>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>

                  {/* Financial Calculation Summary */}
                  <div className="bg-slate-50 p-2.5 rounded-xl border grid grid-cols-12 gap-2.5 text-xs">
                    <div className="col-span-6 space-y-1.5">
                      <div className="grid grid-cols-2 gap-1.5">
                        <div>
                          <label className="block text-[10px] text-slate-600 mb-0.5">ছাড় (৳):</label>
                          <SmartNumberInput
                            min={0}
                            value={discount}
                            onValueChange={setDiscount}
                            className="w-full border rounded p-1 bg-white text-xs"
                          />
                        </div>
                        <div>
                          <label className="block text-[10px] text-slate-600 mb-0.5">অতিরিক্ত চার্জ:</label>
                          <SmartNumberInput
                            min={0}
                            value={extraCharges}
                            onValueChange={setExtraCharges}
                            className="w-full border rounded p-1 bg-white text-xs"
                          />
                        </div>
                      </div>
                      <div>
                        <label className="block text-[10px] font-bold text-emerald-800 mb-0.5">নগদ প্রাপ্ত টাকা (জমা):</label>
                        <SmartNumberInput
                          min={0}
                          value={paidAmount}
                          onValueChange={setPaidAmount}
                          className="w-full border border-emerald-300 rounded p-1 font-bold text-emerald-700 bg-white text-xs"
                        />
                      </div>
                    </div>

                    <div className="col-span-6 bg-white p-2 rounded-lg border space-y-1 text-right text-[11px]">
                      <div className="flex justify-between">
                        <span className="text-slate-500">উপ-মোট:</span>
                        <span className="font-bold">{formatCurrency(subtotal, lang)}</span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-slate-500">চলতি বিল:</span>
                        <span className="font-bold text-emerald-700">{formatCurrency(grandTotal, lang)}</span>
                      </div>
                      <div className="flex justify-between border-t pt-0.5">
                        <span className="text-slate-500">পূর্বের বকেয়া:</span>
                        <span className={`font-semibold ${includePreviousDue ? 'text-slate-800' : 'text-slate-400'}`}>
                          {includePreviousDue ? formatCurrency(previousDue, lang) : '০'}
                        </span>
                      </div>
                      <div className="flex justify-between text-emerald-700 font-semibold">
                        <span>জমা প্রাপ্তি:</span>
                        <span>- {formatCurrency(paidAmount, lang)}</span>
                      </div>
                      <div className="flex justify-between border-t pt-0.5 text-xs font-black text-amber-700">
                        <span>বর্তমান বকেয়া:</span>
                        <span>{formatCurrency(netDueAfterBill, lang)}</span>
                      </div>
                    </div>
                  </div>
                </div>
              </div>

              {/* Bottom Notes + Footer Actions */}
              <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 pt-2 border-t">
                <input
                  type="text"
                  value={invoiceNotes}
                  onChange={(e) => setInvoiceNotes(e.target.value)}
                  placeholder="মন্তব্য / শর্তাবলী (যেমন: দ্রুত ডেলিভারি সম্পন্ন)"
                  className="flex-1 border rounded-lg px-2.5 py-1.5 text-xs bg-white"
                />
                <div className="flex justify-end space-x-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => {
                      setIsCreateModalOpen(false);
                      setEditingInvoice(null);
                    }}
                    className="px-3.5 py-1.5 border rounded-lg text-xs font-bold text-slate-600 hover:bg-slate-100"
                  >
                    বাতিল
                  </button>
                  <button
                    type="submit"
                    disabled={customItems.length === 0}
                    className="px-4 py-1.5 bg-emerald-700 hover:bg-emerald-800 disabled:bg-slate-300 text-white rounded-lg text-xs font-bold"
                  >
                    {editingInvoice ? 'বিল আপডেট ও সংরক্ষণ করুন' : 'ইনভয়েস তৈরি ও সংরক্ষণ করুন'}
                  </button>
                </div>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Delete Confirmation Modal */}
      <ConfirmModal
        isOpen={!!invToDelete}
        title="বিল / ইনভয়েস মুছে ফেলা"
        message={`আপনি কি নিশ্চিত যে "${invToDelete?.invoiceNo}" বিলটি মুছে ফেলতে চান? এটি মুছে দিলে সংযুক্ত প্রডাকশনগুলো পুনরায় বকেয়া বিলে ফেরত যাবে।`}
        onConfirm={() => {
          if (invToDelete) {
            deleteInvoice(invToDelete.id);
            setInvToDelete(null);
          }
        }}
        onCancel={() => setInvToDelete(null)}
      />

      <DuplicateConfirmModal
        isOpen={duplicateMatches.length > 0}
        matches={duplicateMatches}
        onConfirm={() => {
          const action = pendingDuplicateAction;
          setDuplicateMatches([]);
          setPendingDuplicateAction(null);
          if (action) action();
        }}
        onCancel={() => {
          setDuplicateMatches([]);
          setPendingDuplicateAction(null);
        }}
      />
    </div>
  );
};
