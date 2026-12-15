import React, { useState } from 'react';
import { useDatabase } from '../../context/DatabaseContext';
import { IncomeExpenseTransaction } from '../../types';
import { formatCurrency, formatDate } from '../../utils/calculations';
import { matchesAnyField, matchesBilingualSearch } from '../../utils/bilingualSearch';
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
  TrendingUp,
  TrendingDown,
  Plus,
  Search,
  Printer,
  Trash2,
  Calendar,
  Filter,
  ArrowLeft,
  AlertCircle,
  CheckCircle2,
  X,
  Edit2,
} from 'lucide-react';

interface IncomeExpenseManagerProps {
  mode?: 'all' | 'income' | 'expense';
}

export const IncomeExpenseManager: React.FC<IncomeExpenseManagerProps> = ({ mode = 'all' }) => {
  const {
    db,
    addTransaction,
    updateTransaction,
    addCollection,
    updateCollection,
    deleteTransaction,
    updateSettings,
    getPartyBalance,
    isReadOnly,
  } = useDatabase();
  const lang = db.settings.language;
  const t = translations[lang];

  const today = new Date().toISOString().split('T')[0];
  const [activeType, setActiveType] = useState<'all' | 'income' | 'expense'>(mode);
  const effectiveActiveType: 'all' | 'income' | 'expense' = mode === 'all' ? activeType : mode;
  const [categoryFilter, setCategoryFilter] = useState('');
  const [dateFilter, setDateFilter] = useState('');
  const [search, setSearch] = useState('');
  const [filterPartyId, setFilterPartyId] = useState('');
  const [isFilterPartyDropdownOpen, setIsFilterPartyDropdownOpen] = useState(false);

  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingTx, setEditingTx] = useState<IncomeExpenseTransaction | null>(null);
  const [modalType, setModalType] = useState<'income' | 'expense'>('expense');
  const [duplicateMatches, setDuplicateMatches] = useState<DuplicateMatchItem[]>([]);
  const [pendingDuplicateAction, setPendingDuplicateAction] = useState<(() => void) | null>(null);
  const [categorySearch, setCategorySearch] = useState('');
  const [isCatDropdownOpen, setIsCatDropdownOpen] = useState(false);
  const [modalPartySearch, setModalPartySearch] = useState('');
  const [isModalPartyDropdownOpen, setIsModalPartyDropdownOpen] = useState(false);
  const [selectedTxSlip, setSelectedTxSlip] = useState<IncomeExpenseTransaction | null>(null);
  const [txToDelete, setTxToDelete] = useState<IncomeExpenseTransaction | null>(null);
  const [errorMessage, setErrorMessage] = useState('');
  const [successMessage, setSuccessMessage] = useState('');

  const [form, setForm] = useState({
    date: today,
    type: 'expense' as 'income' | 'expense',
    category: 'কাগজ ও কাঁচামাল',
    amount: 0,
    paymentMethod: 'cash',
    partyId: '',
    employeeId: '',
    referenceNo: '',
    description: '',
  });

  const defaultIncomeCategories = [
    'প্রিন্টিং বিল থেকে আয়',
    'কালেকশন / পার্টি থেকে আয়',
    'পট্টি বিক্রি',
    'ডিজাইন চার্জ',
    'অন্যান্য আয়',
  ];

  const defaultExpenseCategories = [
    'কাগজ কাটিং খরচ',
    'কর্মচারী বেতন',
    'ওভারটাইম',
    'কাগজ ও কাঁচামাল',
    'বিদ্যুৎ ও ইউটিলিটি',
    'দোকান / প্রেসের ভাড়া',
    'কালি ও কেমিক্যাল',
    'প্লেট ও সিটিপি খরচ',
    'পরিবহন খরচ',
    'মেরামত ও রক্ষণাবেক্ষণ',
    'নাস্তা ও আপ্যায়ন',
    'অন্যান্য ব্যয়',
  ];

  const incomeCategories = Array.from(
    new Set([
      ...defaultIncomeCategories,
      ...(db.settings.customIncomeCategories || []),
      ...db.transactions.filter((tx) => tx.type === 'income').map((tx) => tx.category).filter(Boolean),
    ])
  );

  const expenseCategories = Array.from(
    new Set([
      ...defaultExpenseCategories,
      ...(db.settings.customExpenseCategories || []),
      ...db.transactions.filter((tx) => tx.type === 'expense').map((tx) => tx.category).filter(Boolean),
    ])
  );

  const activeCategoryList = modalType === 'income' ? incomeCategories : expenseCategories;
  const trimmedCatSearch = categorySearch.trim();
  const matchingCategories = trimmedCatSearch
    ? activeCategoryList.filter((cat) =>
        matchesBilingualSearch(cat, trimmedCatSearch)
      )
    : [];
  const hasExactCategoryMatch = trimmedCatSearch
    ? activeCategoryList.some((cat) => cat.toLowerCase() === trimmedCatSearch.toLowerCase())
    : false;

  const handleAddCustomCategory = (newCatRaw: string) => {
    const cleanCat = newCatRaw.trim();
    if (!cleanCat) return;
    if (modalType === 'income') {
      const existingCustom = db.settings.customIncomeCategories || [];
      if (!incomeCategories.some((c) => c.toLowerCase() === cleanCat.toLowerCase())) {
        updateSettings({ customIncomeCategories: [...existingCustom, cleanCat] });
      }
    } else {
      const existingCustom = db.settings.customExpenseCategories || [];
      if (!expenseCategories.some((c) => c.toLowerCase() === cleanCat.toLowerCase())) {
        updateSettings({ customExpenseCategories: [...existingCustom, cleanCat] });
      }
    }
    setForm((prev) => ({ ...prev, category: cleanCat }));
    setCategorySearch('');
    setIsCatDropdownOpen(false);
  };

  const isPartyCollectionCategory =
    modalType === 'income' &&
    (form.category === 'কালেকশন / পার্টি থেকে আয়' ||
      form.category === 'প্রিন্টিং বিল থেকে আয়' ||
      form.category.includes('কালেকশন') ||
      form.category.includes('পার্টি'));

  const selectedModalParty = db.parties.find((p) => p.id === form.partyId);
  const matchingModalParties = modalPartySearch.trim()
    ? db.parties.filter((p) =>
        matchesAnyField([p.name, p.phone, p.contactPerson], modalPartySearch)
      )
    : [];

  const selectedFilterParty = db.parties.find((p) => p.id === filterPartyId);
  const matchingFilterParties = search.trim()
    ? db.parties.filter((p) =>
        matchesAnyField([p.name, p.phone, p.contactPerson], search)
      )
    : [];

  const handleOpenModal = (type: 'income' | 'expense', txToEdit?: IncomeExpenseTransaction) => {
    if (isReadOnly) return;
    setErrorMessage('');
    setSuccessMessage('');
    setCategorySearch('');
    setIsCatDropdownOpen(false);
    setModalPartySearch('');
    setIsModalPartyDropdownOpen(false);

    if (txToEdit) {
      const matchedParty = txToEdit.partyId
        ? db.parties.find((p) => p.id === txToEdit.partyId)
        : txToEdit.partyName
        ? db.parties.find((p) => p.name === txToEdit.partyName)
        : undefined;
      setEditingTx(txToEdit);
      setModalType(txToEdit.type);
      setForm({
        date: txToEdit.date,
        type: txToEdit.type,
        category: txToEdit.category,
        amount: txToEdit.amount,
        paymentMethod: txToEdit.paymentMethod || 'cash',
        partyId: matchedParty?.id || txToEdit.partyId || '',
        employeeId: txToEdit.employeeId || '',
        referenceNo: txToEdit.referenceNo || '',
        description: txToEdit.description || '',
      });
    } else {
      setEditingTx(null);
      setModalType(type);
      setForm({
        date: today,
        type,
        category: type === 'income' ? incomeCategories[0] : defaultExpenseCategories[0],
        amount: 0,
        paymentMethod: 'cash',
        partyId: '',
        employeeId: '',
        referenceNo: `REF-${Date.now().toString().slice(-6)}`,
        description: '',
      });
    }
    setIsModalOpen(true);
  };

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    if (isReadOnly) return;
    setErrorMessage('');
    if (form.amount <= 0 || !form.category) {
      setErrorMessage('অনুগ্রহ করে সঠিক পরিমাণ ও খাত দিন');
      return;
    }

    if (editingTx) {
      const colId =
        editingTx.sourceType === 'collection'
          ? editingTx.sourceId
          : editingTx.id.startsWith('tx_col_')
          ? editingTx.id.replace(/^tx_col_/, '')
          : undefined;
      const linkedCollection = colId ? db.collections.find((c) => c.id === colId) : undefined;

      if (linkedCollection) {
        updateCollection(linkedCollection.id, {
          date: form.date,
          amount: form.amount,
          paymentMethod: (form.paymentMethod as any) || linkedCollection.paymentMethod,
          receiptNo: form.referenceNo || linkedCollection.receiptNo,
          notes: form.description || undefined,
          ...(selectedModalParty
            ? { partyId: selectedModalParty.id, partyName: selectedModalParty.name }
            : {}),
        });
      } else {
        updateTransaction(editingTx.id, {
          date: form.date,
          type: modalType,
          category: form.category,
          amount: form.amount,
          paymentMethod: form.paymentMethod,
          partyId: selectedModalParty ? selectedModalParty.id : undefined,
          partyName: selectedModalParty ? selectedModalParty.name : undefined,
          referenceNo: form.referenceNo,
          description:
            form.description ||
            (selectedModalParty ? `${form.category} (${selectedModalParty.name})` : ''),
        });
      }

      setIsModalOpen(false);
      setEditingTx(null);
      setSuccessMessage('');
      return;
    }

    const executeCreate = () => {
      if (
        modalType === 'income' &&
        selectedModalParty &&
        form.category === 'কালেকশন / পার্টি থেকে আয়'
      ) {
        addCollection({
          receiptNo: form.referenceNo || `REC-${Date.now().toString().slice(-6)}`,
          date: form.date,
          partyId: selectedModalParty.id,
          partyName: selectedModalParty.name,
          amount: form.amount,
          paymentMethod: (form.paymentMethod as any) || 'cash',
          notes: form.description || undefined,
        });
      } else {
        addTransaction({
          ...form,
          partyId: selectedModalParty ? selectedModalParty.id : undefined,
          partyName: selectedModalParty ? selectedModalParty.name : undefined,
          description:
            form.description ||
            (selectedModalParty ? `${form.category} (${selectedModalParty.name})` : ''),
          sourceType: 'manual',
        });
      }

      setSuccessMessage(`${modalType === 'income' ? 'আয়' : 'ব্যয়'} লেনদেন (${formatCurrency(form.amount, lang)}) সফলভাবে সেভ হয়েছে! নতুন এন্ট্রি করতে পারেন।`);
      setTimeout(() => setSuccessMessage(''), 4500);

      setModalPartySearch('');
      setIsModalPartyDropdownOpen(false);
      setForm((prev) => ({
        ...prev,
        amount: 0,
        partyId: '',
        referenceNo: `REF-${Date.now().toString().slice(-6)}`,
        description: '',
      }));
    };

    const matches: DuplicateMatchItem[] = [];
    const seenIds = new Set<string>();

    if (selectedModalParty) {
      db.transactions.forEach((tx) => {
        if (
          tx.date === form.date &&
          tx.type === modalType &&
          (tx.partyId === selectedModalParty.id || isSameNormalized(tx.partyName, selectedModalParty.name))
        ) {
          seenIds.add(tx.id);
          matches.push({
            id: tx.id,
            date: tx.date,
            name: `${selectedModalParty.name} — ${tx.category}`,
            detail: tx.description || (tx.type === 'income' ? 'আয়' : 'ব্যয়'),
            amountText: formatCurrency(tx.amount, lang),
          });
        }
      });

      if (modalType === 'income' && form.category === 'কালেকশন / পার্টি থেকে আয়') {
        db.collections.forEach((col) => {
          const linkedTxId = `tx_col_${col.id}`;
          if (
            col.date === form.date &&
            !seenIds.has(linkedTxId) &&
            (col.partyId === selectedModalParty.id || isSameNormalized(col.partyName, selectedModalParty.name))
          ) {
            matches.push({
              id: col.id,
              date: col.date,
              name: `${col.partyName} (কালেকশন)`,
              detail: col.receiptNo ? `রসিদ: ${col.receiptNo}` : 'পার্টি কালেকশন',
              amountText: formatCurrency(col.amount, lang),
            });
          }
        });
      }
    } else {
      db.transactions.forEach((tx) => {
        if (tx.date !== form.date || tx.type !== modalType) return;
        const catMatch = isSameNormalized(tx.category, form.category);
        const descMatch =
          form.description.trim() &&
          (isSameNormalized(tx.description, form.description) ||
            isSameNormalized(tx.partyName, form.description));
        if (catMatch || descMatch) {
          matches.push({
            id: tx.id,
            date: tx.date,
            name: tx.partyName ? `${tx.category} (${tx.partyName})` : tx.category,
            detail: tx.description || (tx.type === 'income' ? 'আয়' : 'ব্যয়'),
            amountText: formatCurrency(tx.amount, lang),
          });
        }
      });
    }

    if (matches.length > 0) {
      setDuplicateMatches(matches);
      setPendingDuplicateAction(() => executeCreate);
      return;
    }

    executeCreate();
  };

  const handleDelete = (tx: IncomeExpenseTransaction) => {
    if (isReadOnly) return;
    setTxToDelete(tx);
  };

  // Filtered transactions
  const filteredTransactions = db.transactions.filter((tx) => {
    const matchType = effectiveActiveType === 'all' ? true : tx.type === effectiveActiveType;
    const matchCategory = categoryFilter ? tx.category === categoryFilter : true;
    const matchDate = dateFilter ? tx.date === dateFilter : true;
    const matchParty = selectedFilterParty
      ? tx.partyId === selectedFilterParty.id ||
        matchesAnyField([tx.partyName, tx.description], selectedFilterParty.name)
      : true;
    const matchSearch = search
      ? matchesAnyField([tx.category, tx.description, tx.referenceNo, tx.partyName], search)
      : true;
    return matchType && matchCategory && matchDate && matchParty && matchSearch;
  });

  const totalIncome = filteredTransactions
    .filter((tx) => tx.type === 'income')
    .reduce((s, tx) => s + tx.amount, 0);

  const totalExpense = filteredTransactions
    .filter((tx) => tx.type === 'expense')
    .reduce((s, tx) => s + tx.amount, 0);

  const netBalance = totalIncome - totalExpense;

  if (selectedTxSlip) {
    const isExpense = selectedTxSlip.type === 'expense';
    return (
      <div className="space-y-6">
        <div className="no-print flex items-center justify-between">
          <button
            onClick={() => setSelectedTxSlip(null)}
            className="flex items-center space-x-2 text-xs font-bold text-slate-600 hover:text-slate-900 bg-white border border-slate-300 px-3 py-2 rounded-lg"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>আয়-ব্যয় তালিকায় ফিরে যান</span>
          </button>

          <button
            onClick={() => triggerPrint()}
            className="px-4 py-2 bg-emerald-700 hover:bg-emerald-800 text-white rounded-lg text-xs font-bold flex items-center space-x-1.5 shadow-xs"
          >
            <Printer className="w-4 h-4" />
            <span>{isExpense ? 'পেমেন্ট রসিদ প্রিন্ট করুন' : 'আদায় রসিদ প্রিন্ট করুন'}</span>
          </button>
        </div>

        {/* Printable Payment Voucher Container */}
        <div className="bg-white rounded-2xl border border-slate-200 p-8 shadow-xs max-w-2xl mx-auto print-container">
          <PrintHeader
            title={isExpense ? 'পেমেন্ট রসিদ / ডেবিট ভাউচার (PAYMENT VOUCHER)' : 'জমা রসিদ / ক্রেডিট ভাউচার (RECEIPT VOUCHER)'}
            documentNo={selectedTxSlip.referenceNo || `TX-${selectedTxSlip.id.slice(-6)}`}
            date={selectedTxSlip.date}
          />

          <div className="my-6 space-y-4 text-xs text-slate-800 border p-5 rounded-xl bg-slate-50/50">
            <div className="flex justify-between border-b pb-2">
              <span className="text-slate-500 font-semibold">লেনদেনের ধরন:</span>
              <span className={`font-bold text-sm ${isExpense ? 'text-rose-700' : 'text-emerald-700'}`}>
                {isExpense ? 'ব্যয় / খরচ প্রদান (Payment)' : 'আয় / অর্থ গ্রহণ (Receipt)'}
              </span>
            </div>
            <div className="flex justify-between border-b pb-2">
              <span className="text-slate-500 font-semibold">হিসাবের খাত / ক্যাটাগরি:</span>
              <span className="font-bold text-slate-900 text-sm">{selectedTxSlip.category}</span>
            </div>
            {selectedTxSlip.partyName && (
              <div className="flex justify-between border-b pb-2">
                <span className="text-slate-500 font-semibold">পার্টি / গ্রাহকের নাম:</span>
                <span className="font-bold text-slate-900 text-sm">{selectedTxSlip.partyName}</span>
              </div>
            )}
            <div className="flex justify-between border-b pb-2">
              <span className="text-slate-500 font-semibold">তারিখ:</span>
              <span className="font-bold">{formatDate(selectedTxSlip.date, lang)}</span>
            </div>
            <div className="flex justify-between border-b pb-2">
              <span className="text-slate-500 font-semibold">পেমেন্ট মাধ্যম:</span>
              <span className="font-bold uppercase">{selectedTxSlip.paymentMethod}</span>
            </div>
            {selectedTxSlip.referenceNo && (
              <div className="flex justify-between border-b pb-2">
                <span className="text-slate-500 font-semibold">রেফারেন্স / চেক নম্বর:</span>
                <span className="font-mono font-bold">{selectedTxSlip.referenceNo}</span>
              </div>
            )}
            <div className="flex justify-between border-b pb-2">
              <span className="text-slate-500 font-semibold">টাকার পরিমাণ:</span>
              <span className={`text-base font-black ${isExpense ? 'text-rose-700' : 'text-emerald-700'}`}>
                {formatCurrency(selectedTxSlip.amount, lang)}
              </span>
            </div>
            {selectedTxSlip.description && (
              <div className="flex justify-between pt-1">
                <span className="text-slate-500 font-semibold">বিবরণ / উদ্দেশ্য:</span>
                <span className="font-medium text-slate-700">{selectedTxSlip.description}</span>
              </div>
            )}
          </div>

          <PrintAmountInWords amount={selectedTxSlip.amount} lang={lang} />

          <PrintSignatures />
        </div>
      </div>
    );
  }

  const incomeCatTotals = Array.from(
    filteredTransactions
      .filter((tx) => tx.type === 'income')
      .reduce((acc, tx) => {
        acc.set(tx.category, (acc.get(tx.category) || 0) + tx.amount);
        return acc;
      }, new Map<string, number>())
      .entries()
  ).sort((a, b) => b[1] - a[1]);

  const expenseCatTotals = Array.from(
    filteredTransactions
      .filter((tx) => tx.type === 'expense')
      .reduce((acc, tx) => {
        acc.set(tx.category, (acc.get(tx.category) || 0) + tx.amount);
        return acc;
      }, new Map<string, number>())
      .entries()
  ).sort((a, b) => b[1] - a[1]);

  const topIncomeCat = incomeCatTotals[0];
  const topExpenseCat = expenseCatTotals[0];

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="no-print flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
        <div>
          <h2 className="text-xl font-bold text-slate-900">
            {mode === 'income'
              ? 'আয় খাতা (শুধু আয়)'
              : mode === 'expense'
              ? 'ব্যয় খাতা (শুধু ব্যয়)'
              : t.incomeExpenseLedger}
          </h2>
          <p className="text-xs text-slate-500">
            {mode === 'income'
              ? 'পার্টি কালেকশন ও অন্যান্য সকল আয়ের আলাদা হিসাব এবং এন্ট্রি'
              : mode === 'expense'
              ? 'প্রতিদিনের সকল খরচ ও ব্যয়ের আলাদা হিসাব এবং এন্ট্রি'
              : 'প্রতিদিনের সকল আয়-ব্যয়ের খাতা ও ক্যাটাগরিভিত্তিক হিসাব'}
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          <button
            onClick={() => triggerPrint()}
            className="px-3 py-2 bg-slate-800 hover:bg-slate-900 text-white rounded-xl text-xs font-bold flex items-center space-x-1.5"
          >
            <Printer className="w-4 h-4" />
            <span>প্রিন্ট রিপোর্ট</span>
          </button>
          {!isReadOnly && mode !== 'expense' && (
            <button
              onClick={() => handleOpenModal('income')}
              className="px-3.5 py-2 bg-emerald-700 hover:bg-emerald-800 text-white rounded-xl text-xs font-bold flex items-center space-x-1.5 shadow-xs transition"
            >
              <TrendingUp className="w-4 h-4" />
              <span>+ নতুন আয়</span>
            </button>
          )}
          {!isReadOnly && mode !== 'income' && (
            <button
              onClick={() => handleOpenModal('expense')}
              className="px-3.5 py-2 bg-rose-600 hover:bg-rose-700 text-white rounded-xl text-xs font-bold flex items-center space-x-1.5 shadow-xs transition"
            >
              <TrendingDown className="w-4 h-4" />
              <span>+ নতুন ব্যয়</span>
            </button>
          )}
        </div>
      </div>

      {/* Printable Header */}
      <div className="print-only">
        <PrintHeader
          title={
            mode === 'income'
              ? 'আয়ের হিসাব বিবরণী (Income Statement)'
              : mode === 'expense'
              ? 'ব্যয়ের হিসাব বিবরণী (Expense Statement)'
              : 'আয় ও ব্যয়ের বিবরণী (Income & Expense Statement)'
          }
          subtitle={
            mode === 'income'
              ? `মোট আয়: ${formatCurrency(totalIncome, lang)} | মোট এন্ট্রি: ${filteredTransactions.length} টি`
              : mode === 'expense'
              ? `মোট ব্যয়: ${formatCurrency(totalExpense, lang)} | মোট এন্ট্রি: ${filteredTransactions.length} টি`
              : `মোট আয়: ${formatCurrency(totalIncome, lang)} | মোট ব্যয়: ${formatCurrency(totalExpense, lang)} | নিট: ${formatCurrency(netBalance, lang)}`
          }
        />
      </div>

      {/* Summary Cards */}
      {mode === 'income' ? (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div className="bg-white p-4 rounded-xl border border-emerald-200 shadow-xs flex justify-between items-center">
            <div>
              <span className="text-xs font-bold text-slate-400 uppercase">মোট আয়</span>
              <div className="text-xl font-black text-emerald-700 mt-1">
                {formatCurrency(totalIncome, lang)}
              </div>
            </div>
            <div className="p-2.5 rounded-lg bg-emerald-50 text-emerald-700">
              <TrendingUp className="w-5 h-5" />
            </div>
          </div>

          <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-xs flex justify-between items-center">
            <div>
              <span className="text-xs font-bold text-slate-400 uppercase">মোট আয়ের এন্ট্রি</span>
              <div className="text-xl font-black text-slate-900 mt-1">
                {filteredTransactions.length} টি
              </div>
            </div>
            <div className="p-2.5 rounded-lg bg-slate-100 text-slate-700">
              <Filter className="w-5 h-5" />
            </div>
          </div>

          <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-xs flex justify-between items-center">
            <div className="min-w-0 pr-2">
              <span className="text-xs font-bold text-slate-400 uppercase">শীর্ষ আয়ের খাত</span>
              <div className="text-sm font-black text-emerald-800 mt-1 truncate">
                {topIncomeCat ? topIncomeCat[0] : 'তথ্য নেই'}
              </div>
              {topIncomeCat && (
                <span className="text-[11px] font-bold text-slate-500">
                  {formatCurrency(topIncomeCat[1], lang)}
                </span>
              )}
            </div>
            <div className="p-2.5 rounded-lg bg-emerald-50 text-emerald-700 shrink-0">
              <TrendingUp className="w-5 h-5" />
            </div>
          </div>
        </div>
      ) : mode === 'expense' ? (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div className="bg-white p-4 rounded-xl border border-rose-200 shadow-xs flex justify-between items-center">
            <div>
              <span className="text-xs font-bold text-slate-400 uppercase">মোট ব্যয়</span>
              <div className="text-xl font-black text-rose-600 mt-1">
                {formatCurrency(totalExpense, lang)}
              </div>
            </div>
            <div className="p-2.5 rounded-lg bg-rose-50 text-rose-600">
              <TrendingDown className="w-5 h-5" />
            </div>
          </div>

          <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-xs flex justify-between items-center">
            <div>
              <span className="text-xs font-bold text-slate-400 uppercase">মোট ব্যয়ের এন্ট্রি</span>
              <div className="text-xl font-black text-slate-900 mt-1">
                {filteredTransactions.length} টি
              </div>
            </div>
            <div className="p-2.5 rounded-lg bg-slate-100 text-slate-700">
              <Filter className="w-5 h-5" />
            </div>
          </div>

          <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-xs flex justify-between items-center">
            <div className="min-w-0 pr-2">
              <span className="text-xs font-bold text-slate-400 uppercase">শীর্ষ ব্যয়ের খাত</span>
              <div className="text-sm font-black text-rose-700 mt-1 truncate">
                {topExpenseCat ? topExpenseCat[0] : 'তথ্য নেই'}
              </div>
              {topExpenseCat && (
                <span className="text-[11px] font-bold text-slate-500">
                  {formatCurrency(topExpenseCat[1], lang)}
                </span>
              )}
            </div>
            <div className="p-2.5 rounded-lg bg-rose-50 text-rose-600 shrink-0">
              <TrendingDown className="w-5 h-5" />
            </div>
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-xs flex justify-between items-center">
            <div>
              <span className="text-xs font-bold text-slate-400 uppercase">মোট আয়</span>
              <div className="text-xl font-black text-emerald-700 mt-1">
                {formatCurrency(totalIncome, lang)}
              </div>
            </div>
            <div className="p-2.5 rounded-lg bg-emerald-50 text-emerald-700">
              <TrendingUp className="w-5 h-5" />
            </div>
          </div>

          <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-xs flex justify-between items-center">
            <div>
              <span className="text-xs font-bold text-slate-400 uppercase">মোট ব্যয়</span>
              <div className="text-xl font-black text-rose-600 mt-1">
                {formatCurrency(totalExpense, lang)}
              </div>
            </div>
            <div className="p-2.5 rounded-lg bg-rose-50 text-rose-600">
              <TrendingDown className="w-5 h-5" />
            </div>
          </div>

          <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-xs flex justify-between items-center">
            <div>
              <span className="text-xs font-bold text-slate-400 uppercase">নিট লাভ / উদ্বৃত্ত</span>
              <div className={`text-xl font-black mt-1 ${netBalance >= 0 ? 'text-emerald-800' : 'text-rose-700'}`}>
                {formatCurrency(netBalance, lang)}
              </div>
            </div>
            <div className={`p-2.5 rounded-lg ${netBalance >= 0 ? 'bg-emerald-50 text-emerald-700' : 'bg-rose-50 text-rose-700'}`}>
              <TrendingUp className="w-5 h-5" />
            </div>
          </div>
        </div>
      )}

      {/* Visual Analytics */}
      <SectorChartPanel
        title={
          mode === 'income'
            ? 'আয়ের গ্রাফ বিশ্লেষণ'
            : mode === 'expense'
            ? 'ব্যয়ের গ্রাফ বিশ্লেষণ'
            : 'আয় ও ব্যয়ের গ্রাফ বিশ্লেষণ'
        }
        subtitle={
          mode === 'income'
            ? `মোট আয়: ${formatCurrency(totalIncome, lang)}`
            : mode === 'expense'
            ? `মোট ব্যয়: ${formatCurrency(totalExpense, lang)}`
            : `মোট আয়: ${formatCurrency(totalIncome, lang)} • মোট ব্যয়: ${formatCurrency(totalExpense, lang)}`
        }
        className="no-print"
      >
        {(() => {
          const numFmt = db.settings.numberFormat;
          const dateMap = new Map<string, { inc: number; exp: number }>();
          const expCatMap = new Map<string, number>();
          const incCatMap = new Map<string, number>();
          filteredTransactions.forEach((tx) => {
            const cur = dateMap.get(tx.date) || { inc: 0, exp: 0 };
            if (tx.type === 'income') {
              cur.inc += tx.amount;
              incCatMap.set(tx.category, (incCatMap.get(tx.category) || 0) + tx.amount);
            } else {
              cur.exp += tx.amount;
              expCatMap.set(tx.category, (expCatMap.get(tx.category) || 0) + tx.amount);
            }
            dateMap.set(tx.date, cur);
          });
          const sortedDates = Array.from(dateMap.keys()).sort().slice(-12);
          const palette = ['#e11d48', '#d97706', '#4f46e5', '#0284c7', '#7c3aed', '#059669'];
          const incomePalette = ['#059669', '#0284c7', '#4f46e5', '#0d9488', '#d97706', '#7c3aed'];

          if (mode === 'income') {
            const incBarData = sortedDates.map((d) => ({
              label: d.slice(5),
              value: dateMap.get(d)?.inc || 0,
            }));
            const incSlices = Array.from(incCatMap.entries())
              .sort((a, b) => b[1] - a[1])
              .slice(0, 6)
              .map(([label, value], i) => ({ label, value, color: incomePalette[i % incomePalette.length] }));
            return (
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                <VerticalBarChart
                  title="তারিখ অনুযায়ী আয়"
                  data={incBarData}
                  primaryLabel="আয়"
                  primaryColor="#059669"
                  valueType="currency"
                  lang={lang}
                  numFmt={numFmt}
                />
                <DonutChartCard
                  title="খাতভিত্তিক আয়ের বণ্টন"
                  slices={incSlices}
                  centerLabel="মোট আয়"
                  valueType="currency"
                  lang={lang}
                  numFmt={numFmt}
                />
              </div>
            );
          }

          if (mode === 'expense') {
            const expBarData = sortedDates.map((d) => ({
              label: d.slice(5),
              value: dateMap.get(d)?.exp || 0,
            }));
            const expSlices = Array.from(expCatMap.entries())
              .sort((a, b) => b[1] - a[1])
              .slice(0, 6)
              .map(([label, value], i) => ({ label, value, color: palette[i % palette.length] }));
            return (
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                <VerticalBarChart
                  title="তারিখ অনুযায়ী ব্যয়"
                  data={expBarData}
                  primaryLabel="ব্যয়"
                  primaryColor="#e11d48"
                  valueType="currency"
                  lang={lang}
                  numFmt={numFmt}
                />
                <DonutChartCard
                  title="খাতভিত্তিক ব্যয়ের বণ্টন"
                  slices={expSlices}
                  centerLabel="মোট ব্যয়"
                  valueType="currency"
                  lang={lang}
                  numFmt={numFmt}
                />
              </div>
            );
          }

          const barData = sortedDates.map((d) => ({
            label: d.slice(5),
            value: dateMap.get(d)?.inc || 0,
            secondaryValue: dateMap.get(d)?.exp || 0,
          }));
          const expSlices = Array.from(expCatMap.entries())
            .sort((a, b) => b[1] - a[1])
            .slice(0, 6)
            .map(([label, value], i) => ({ label, value, color: palette[i % palette.length] }));
          return (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              <VerticalBarChart
                title="তারিখ অনুযায়ী আয় বনাম ব্যয়"
                data={barData}
                primaryLabel="আয়"
                secondaryLabel="ব্যয়"
                primaryColor="#059669"
                secondaryColor="#e11d48"
                valueType="currency"
                lang={lang}
                numFmt={numFmt}
              />
              <DonutChartCard
                title="খাতভিত্তিক ব্যয়ের বণ্টন"
                slices={expSlices}
                centerLabel="মোট ব্যয়"
                valueType="currency"
                lang={lang}
                numFmt={numFmt}
              />
            </div>
          );
        })()}
      </SectorChartPanel>

      {/* Filter and Tab Bar */}
      <div className="no-print bg-white p-3 rounded-2xl border border-slate-200 shadow-xs flex flex-wrap gap-3 items-center">
        {mode === 'all' && (
          <div className="flex space-x-1 bg-slate-100 p-1 rounded-xl">
            <button
              onClick={() => setActiveType('all')}
              className={`px-3 py-1 text-xs font-bold rounded-lg transition ${
                activeType === 'all' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
              }`}
            >
              সব লেনদেন
            </button>
            <button
              onClick={() => setActiveType('income')}
              className={`px-3 py-1 text-xs font-bold rounded-lg transition ${
                activeType === 'income' ? 'bg-emerald-700 text-white shadow-xs' : 'text-slate-600'
              }`}
            >
              শুধু আয়
            </button>
            <button
              onClick={() => setActiveType('expense')}
              className={`px-3 py-1 text-xs font-bold rounded-lg transition ${
                activeType === 'expense' ? 'bg-rose-600 text-white shadow-xs' : 'text-slate-600'
              }`}
            >
              শুধু ব্যয়
            </button>
          </div>
        )}

        <div className="flex-1 min-w-[220px] relative">
          {selectedFilterParty ? (
            <div className="flex items-center justify-between px-2.5 py-1 bg-emerald-50 border border-emerald-300 rounded-lg text-xs">
              <span className="font-bold text-emerald-900 truncate">
                পার্টি: {selectedFilterParty.name}
              </span>
              <button
                type="button"
                onClick={() => {
                  setFilterPartyId('');
                  setSearch('');
                  setIsFilterPartyDropdownOpen(false);
                }}
                className="text-emerald-700 hover:text-rose-600 ml-2 shrink-0 cursor-pointer"
                title="পার্টি ফিল্টার বাতিল করুন"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          ) : (
            <div className="flex items-center space-x-2 px-2">
              <Search className="w-4 h-4 text-slate-400 shrink-0" />
              <input
                type="text"
                autoComplete="off"
                value={search}
                onChange={(e) => {
                  setSearch(e.target.value);
                  setIsFilterPartyDropdownOpen(true);
                }}
                onFocus={() => setIsFilterPartyDropdownOpen(true)}
                placeholder="পার্টির নাম, খাত বা বিবরণ খুঁজুন..."
                className="w-full text-xs outline-none bg-transparent"
              />
              {search && (
                <button
                  type="button"
                  onClick={() => {
                    setSearch('');
                    setIsFilterPartyDropdownOpen(false);
                  }}
                  className="text-slate-400 hover:text-slate-700 shrink-0 cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          )}

          {!selectedFilterParty && isFilterPartyDropdownOpen && search.trim().length > 0 && matchingFilterParties.length > 0 && (
            <div className="absolute left-0 right-0 top-full mt-1 z-30 bg-white border border-slate-200 rounded-xl shadow-xl max-h-44 overflow-y-auto divide-y divide-slate-100">
              {matchingFilterParties.map((p) => (
                <button
                  type="button"
                  key={p.id}
                  onClick={() => {
                    setFilterPartyId(p.id);
                    setSearch('');
                    setIsFilterPartyDropdownOpen(false);
                  }}
                  className="w-full text-left px-3 py-1.5 hover:bg-emerald-50 flex items-center justify-between text-xs transition cursor-pointer"
                >
                  <div className="min-w-0">
                    <span className="font-bold text-slate-900 block truncate">{p.name}</span>
                    <span className="text-[10px] text-slate-400">
                      {p.phone || 'ফোন নেই'} • বকেয়া: {formatCurrency(getPartyBalance(p.id), lang)}
                    </span>
                  </div>
                  <span className="text-[10px] font-bold text-emerald-700 shrink-0 ml-2">সিলেক্ট</span>
                </button>
              ))}
            </div>
          )}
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
            <button onClick={() => setDateFilter('')} className="text-[10px] text-slate-500">
              সব তারিখ
            </button>
          )}
        </div>
      </div>

      {/* Transactions Table */}
      <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden shadow-xs">
        <div className="overflow-x-auto">
          <table className="w-full text-[11px] sm:text-xs text-left">
            <thead className="bg-slate-100 text-slate-700 font-bold border-b">
              <tr>
                <th className="px-2 py-2.5">তারিখ</th>
                <th className="px-2 py-2.5">ধরন</th>
                <th className="px-2 py-2.5">খাত / ক্যাটাগরি</th>
                <th className="px-2 py-2.5">বিবরণ / নোট</th>
                <th className="px-2 py-2.5">মাধ্যম</th>
                <th className="px-2 py-2.5 text-right">পরিমাণ (৳)</th>
                <th className="px-2 py-2.5 text-right no-print">অ্যাকশন</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 font-medium">
              {filteredTransactions.length === 0 ? (
                <tr>
                  <td colSpan={7} className="p-8 text-center text-slate-400">
                    কোনো লেনদেন রেকর্ড পাওয়া যায়নি।
                  </td>
                </tr>
              ) : (
                filteredTransactions.map((tx) => (
                  <tr key={tx.id} className="hover:bg-slate-50 transition">
                    <td className="px-2 py-2.5 whitespace-nowrap">{formatDate(tx.date, lang)}</td>
                    <td className="px-2 py-2.5">
                      <span
                        className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                          tx.type === 'income'
                            ? 'bg-emerald-100 text-emerald-800'
                            : 'bg-rose-100 text-rose-800'
                        }`}
                      >
                        {tx.type === 'income' ? 'আয়' : 'ব্যয়'}
                      </span>
                    </td>
                    <td className="px-2 py-2.5 font-bold text-slate-800">{tx.category}</td>
                    <td className="px-2 py-2.5 text-slate-600 max-w-[180px] truncate" title={tx.description}>{tx.description}</td>
                    <td className="px-2 py-2.5 uppercase text-[10px] font-bold text-slate-500">{tx.paymentMethod}</td>
                    <td
                      className={`px-2 py-2.5 text-right font-black text-sm whitespace-nowrap ${
                        tx.type === 'income' ? 'text-emerald-700' : 'text-rose-600'
                      }`}
                    >
                      {tx.type === 'income' ? '+' : '-'} {formatCurrency(tx.amount, lang)}
                    </td>
                    <td className="px-2 py-2.5 text-right no-print">
                      <div className="flex justify-end space-x-0.5">
                        <button
                          onClick={() => setSelectedTxSlip(tx)}
                          className="p-1.5 text-emerald-700 hover:text-emerald-900 hover:bg-emerald-50 rounded"
                          title="ভাউচার বা রসিদ দেখুন ও প্রিন্ট করুন"
                        >
                          <Printer className="w-3.5 h-3.5" />
                        </button>
                        {!isReadOnly && (
                          <>
                            <button
                              onClick={() => handleOpenModal(tx.type, tx)}
                              className="p-1.5 text-slate-500 hover:text-indigo-700 hover:bg-indigo-50 rounded"
                              title="সংশোধন (Edit)"
                            >
                              <Edit2 className="w-3.5 h-3.5" />
                            </button>
                            <button
                              onClick={() => handleDelete(tx)}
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
                ))
              )}
            </tbody>
            <tfoot className="bg-slate-100 font-bold border-t text-slate-900">
              <tr>
                <td colSpan={5} className="px-2 py-2.5 text-right">
                  {mode === 'income' ? 'সর্বমোট আয়:' : mode === 'expense' ? 'সর্বমোট ব্যয়:' : 'নিট ব্যালেন্স:'}
                </td>
                <td
                  className={`px-2 py-2.5 text-right font-black text-sm whitespace-nowrap ${
                    mode === 'income'
                      ? 'text-emerald-700'
                      : mode === 'expense'
                      ? 'text-rose-600'
                      : ''
                  }`}
                >
                  {mode === 'income'
                    ? `+ ${formatCurrency(totalIncome, lang)}`
                    : mode === 'expense'
                    ? `- ${formatCurrency(totalExpense, lang)}`
                    : formatCurrency(netBalance, lang)}
                </td>
                <td className="px-2 py-2.5 no-print"></td>
              </tr>
            </tfoot>
          </table>
        </div>

        <div className="print-only p-4">
          <PrintSignatures />
        </div>
      </div>

      {/* Modal: Add Income or Expense */}
      {isModalOpen && (
        <div className="fixed inset-0 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-2 sm:p-4 z-50 overflow-y-auto">
          <div className="bg-white rounded-2xl max-w-2xl w-full p-4 shadow-2xl border my-auto max-h-[95vh] overflow-y-auto">
            <div className="flex items-center justify-between pb-2 mb-2.5 border-b">
              <h3 className="text-sm font-bold text-slate-900">
                {editingTx
                  ? editingTx.type === 'income'
                    ? 'আয় এন্ট্রি সংশোধন (Edit)'
                    : 'ব্যয় এন্ট্রি সংশোধন (Edit)'
                  : modalType === 'income'
                  ? 'নতুন আয় এন্ট্রি'
                  : 'নতুন ব্যয় এন্ট্রি'}
              </h3>
              <button
                type="button"
                onClick={() => {
                  setIsModalOpen(false);
                  setEditingTx(null);
                  setSuccessMessage('');
                }}
                className="text-slate-400 hover:text-slate-600 p-1 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            {successMessage && (
              <div className="p-2 bg-emerald-50 border border-emerald-300 text-emerald-800 text-xs font-bold rounded-xl flex items-center justify-between mb-2.5">
                <div className="flex items-center space-x-2">
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                  <span>{successMessage}</span>
                </div>
                <span className="text-[10px] bg-emerald-200/70 text-emerald-900 px-2 py-0.5 rounded-full font-semibold">
                  পরবর্তী এন্ট্রি প্রস্তুত
                </span>
              </div>
            )}
            {errorMessage && (
              <div className="p-2 bg-rose-50 border border-rose-200 text-rose-700 text-xs font-bold rounded-xl flex items-center space-x-2 mb-2.5">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{errorMessage}</span>
              </div>
            )}
            <form onSubmit={handleSave} className="space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                <div>
                  <label className="block text-[11px] font-semibold text-slate-700 mb-1">টাকার পরিমাণ (৳) *</label>
                  <SmartNumberInput
                    required
                    min={0}
                    fallbackOnBlur={0}
                    value={form.amount}
                    onValueChange={(val) => setForm({ ...form, amount: val })}
                    className={`w-full border rounded-lg p-1.5 text-sm font-bold bg-white ${
                      modalType === 'income' ? 'text-emerald-800' : 'text-rose-700'
                    }`}
                    placeholder="৳ 0.00"
                  />
                </div>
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
                  <label className="block text-[11px] font-semibold text-slate-700 mb-1">পেমেন্ট মাধ্যম</label>
                  <select
                    value={form.paymentMethod}
                    onChange={(e) => setForm({ ...form, paymentMethod: e.target.value })}
                    className="w-full border rounded-lg p-1.5 text-xs bg-white"
                  >
                    <option value="cash">নগদ (Cash)</option>
                    <option value="bank">ব্যাংক (Bank)</option>
                    <option value="bkash">বিকাশ (bKash)</option>
                    <option value="nagad">নগদ (Nagad)</option>
                    <option value="rocket">রকেট (Rocket)</option>
                    <option value="other">অন্যান্য</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-start">
                <div className="sm:col-span-5">
                  <label className="block text-[11px] font-semibold text-slate-700 mb-1">খাত / ক্যাটাগরি *</label>
                  <select
                    value={form.category}
                    onChange={(e) => setForm({ ...form, category: e.target.value })}
                    className="w-full border rounded-lg p-1.5 text-xs font-semibold text-slate-800 bg-white"
                  >
                    {activeCategoryList.map((cat) => (
                      <option key={cat} value={cat}>{cat}</option>
                    ))}
                  </select>
                </div>

                {/* Search & Add New Custom Category */}
                <div className="sm:col-span-7 relative bg-slate-50 border border-slate-200 rounded-xl p-2 space-y-1">
                  <label className="block text-[10px] font-bold text-slate-700">
                    খাত সার্চ করুন বা নতুন খাত যোগ করুন
                  </label>
                  <div className="relative flex items-center gap-1.5">
                    <div className="relative flex-1">
                      <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-2 pointer-events-none" />
                      <input
                        type="text"
                        autoComplete="off"
                        value={categorySearch}
                        onChange={(e) => {
                          setCategorySearch(e.target.value);
                          setIsCatDropdownOpen(true);
                        }}
                        onFocus={() => setIsCatDropdownOpen(true)}
                        placeholder="খাতের নাম লিখুন..."
                        className="w-full border border-slate-300 rounded-lg pl-8 pr-7 py-1 text-xs bg-white font-semibold text-slate-900"
                      />
                      {categorySearch && (
                        <button
                          type="button"
                          onClick={() => {
                            setCategorySearch('');
                            setIsCatDropdownOpen(false);
                          }}
                          className="absolute right-2 top-1.5 text-slate-400 hover:text-slate-700 cursor-pointer"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                    {trimmedCatSearch && !hasExactCategoryMatch && (
                      <button
                        type="button"
                        onClick={() => handleAddCustomCategory(trimmedCatSearch)}
                        className="px-2 py-1 bg-emerald-700 hover:bg-emerald-800 text-white rounded-lg text-[11px] font-bold flex items-center space-x-1 shrink-0 cursor-pointer"
                      >
                        <Plus className="w-3 h-3" />
                        <span>যোগ</span>
                      </button>
                    )}
                  </div>

                  {isCatDropdownOpen && trimmedCatSearch.length > 0 && (
                    <div className="border border-slate-200 bg-white rounded-lg shadow-lg max-h-32 overflow-y-auto divide-y divide-slate-100">
                      {matchingCategories.map((cat) => (
                        <button
                          type="button"
                          key={cat}
                          onClick={() => {
                            setForm({ ...form, category: cat });
                            setCategorySearch('');
                            setIsCatDropdownOpen(false);
                          }}
                          className="w-full text-left px-3 py-1.5 text-xs font-semibold text-slate-800 hover:bg-emerald-50 flex items-center justify-between cursor-pointer"
                        >
                          <span>{cat}</span>
                          {form.category === cat && (
                            <span className="text-[10px] text-emerald-700 font-bold">✓ নির্বাচিত</span>
                          )}
                        </button>
                      ))}
                      {!hasExactCategoryMatch && (
                        <button
                          type="button"
                          onClick={() => handleAddCustomCategory(trimmedCatSearch)}
                          className="w-full text-left px-3 py-1.5 text-xs font-bold text-emerald-800 bg-emerald-50 hover:bg-emerald-100 flex items-center space-x-1.5 cursor-pointer"
                        >
                          <Plus className="w-3.5 h-3.5 shrink-0" />
                          <span>+ নতুন খাত যোগ: "{trimmedCatSearch}"</span>
                        </button>
                      )}
                    </div>
                  )}
                </div>
              </div>

              {isPartyCollectionCategory && (
                <div className="relative bg-emerald-50/50 border border-emerald-200 rounded-xl p-2 space-y-1">
                  <div className="flex items-center justify-between">
                    <label className="block text-[11px] font-bold text-emerald-900">
                      পার্টি নির্বাচন (পার্টির নাম লিখে সার্চ ও সিলেক্ট করুন)
                    </label>
                    {selectedModalParty && (
                      <span className="text-[10px] font-bold text-emerald-800">
                        বর্তমান বকেয়া: {formatCurrency(getPartyBalance(selectedModalParty.id), lang)}
                      </span>
                    )}
                  </div>

                  {selectedModalParty ? (
                    <div className="flex items-center justify-between bg-white border border-emerald-300 rounded-lg px-2.5 py-1.5 text-xs">
                      <div className="min-w-0">
                        <span className="font-bold text-slate-900">{selectedModalParty.name}</span>
                        {selectedModalParty.phone && (
                          <span className="text-[10px] text-slate-500 ml-2">({selectedModalParty.phone})</span>
                        )}
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          setForm((prev) => ({ ...prev, partyId: '' }));
                          setModalPartySearch('');
                          setIsModalPartyDropdownOpen(false);
                        }}
                        className="text-slate-400 hover:text-rose-600 p-0.5 ml-2 shrink-0 cursor-pointer"
                        title="পার্টি পরিবর্তন করুন"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ) : (
                    <div className="relative">
                      <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-2 pointer-events-none" />
                      <input
                        type="text"
                        autoComplete="off"
                        value={modalPartySearch}
                        onChange={(e) => {
                          setModalPartySearch(e.target.value);
                          setIsModalPartyDropdownOpen(true);
                        }}
                        onFocus={() => setIsModalPartyDropdownOpen(true)}
                        placeholder="পার্টির নাম লিখুন (বাংলা বা ইংরেজি)..."
                        className="w-full border border-emerald-300 rounded-lg pl-8 pr-7 py-1.5 text-xs bg-white font-semibold text-slate-900"
                      />
                      {modalPartySearch && (
                        <button
                          type="button"
                          onClick={() => {
                            setModalPartySearch('');
                            setIsModalPartyDropdownOpen(false);
                          }}
                          className="absolute right-2 top-1.5 text-slate-400 hover:text-slate-700 cursor-pointer"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  )}

                  {!selectedModalParty && isModalPartyDropdownOpen && modalPartySearch.trim().length > 0 && (
                    <div className="border border-emerald-200 bg-white rounded-lg shadow-lg max-h-32 overflow-y-auto divide-y divide-slate-100">
                      {matchingModalParties.length > 0 ? (
                        matchingModalParties.map((p) => (
                          <button
                            type="button"
                            key={p.id}
                            onClick={() => {
                              setForm((prev) => ({ ...prev, partyId: p.id }));
                              setModalPartySearch('');
                              setIsModalPartyDropdownOpen(false);
                            }}
                            className="w-full text-left px-3 py-1.5 text-xs hover:bg-emerald-50 flex items-center justify-between cursor-pointer"
                          >
                            <div className="min-w-0">
                              <span className="font-bold text-slate-900 block truncate">{p.name}</span>
                              <span className="text-[10px] text-slate-500">
                                {p.phone || 'ফোন নেই'} • বকেয়া: {formatCurrency(getPartyBalance(p.id), lang)}
                              </span>
                            </div>
                            <span className="text-[10px] font-bold text-emerald-700 shrink-0 ml-2">সিলেক্ট</span>
                          </button>
                        ))
                      ) : (
                        <p className="p-2 text-center text-[11px] text-slate-400">
                          এই নামে কোনো পার্টি পাওয়া যায়নি
                        </p>
                      )}
                    </div>
                  )}
                </div>
              )}

              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pt-2.5 border-t">
                <input
                  type="text"
                  value={form.description}
                  onChange={(e) => setForm({ ...form, description: e.target.value })}
                  placeholder="বিবরণ / রসিদ রেফারেন্স (যেমন: ভাউচার নম্বর)"
                  className="flex-1 border rounded-lg p-1.5 text-xs bg-white"
                />
                <div className="flex justify-end space-x-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => {
                      setIsModalOpen(false);
                      setEditingTx(null);
                      setSuccessMessage('');
                    }}
                    className="px-3.5 py-1.5 border rounded-lg text-xs font-bold text-slate-600 hover:bg-slate-100 transition cursor-pointer"
                  >
                    {editingTx ? 'বাতিল' : 'সম্পন্ন / বন্ধ করুন'}
                  </button>
                  <button
                    type="submit"
                    className={`px-4 py-1.5 text-white rounded-lg text-xs font-bold flex items-center space-x-1.5 shadow-xs transition cursor-pointer ${
                      modalType === 'income'
                        ? 'bg-emerald-700 hover:bg-emerald-800'
                        : 'bg-rose-600 hover:bg-rose-700'
                    }`}
                  >
                    <CheckCircle2 className="w-4 h-4" />
                    <span>{editingTx ? 'আপডেট করুন' : 'সংরক্ষণ (নতুন এন্ট্রি চালু থাকবে)'}</span>
                  </button>
                </div>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Delete Transaction Confirmation Modal */}
      <ConfirmModal
        isOpen={!!txToDelete}
        title="লেনদেন মুছে ফেলা"
        message={`আপনি কি নিশ্চিত যে এই ${txToDelete?.type === 'income' ? 'আয়' : 'ব্যয়'} লেনদেনটি (${formatCurrency(txToDelete?.amount || 0, lang)}) মুছে ফেলতে চান?`}
        onConfirm={() => {
          if (txToDelete) {
            deleteTransaction(txToDelete.id);
            setTxToDelete(null);
          }
        }}
        onCancel={() => setTxToDelete(null)}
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
