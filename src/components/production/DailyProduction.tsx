import React, { useState, useRef, useEffect } from 'react';
import { useDatabase } from '../../context/DatabaseContext';
import { Production, ProductionItemType } from '../../types';
import { calculateProductionMetrics, formatDate, formatNumber, roundToPrecision } from '../../utils/calculations';
import { matchesAnyField } from '../../utils/bilingualSearch';
import { translations } from '../../utils/i18n';
import { PrintHeader, PrintSignatures, triggerPrint } from '../common/PrintHeader';
import { ConfirmModal } from '../common/ConfirmModal';
import { DuplicateConfirmModal } from '../common/DuplicateConfirmModal';
import { SmartNumberInput } from '../common/SmartNumberInput';
import { DuplicateMatchItem, isSameNormalized } from '../../utils/duplicateCheck';
import {
  Printer,
  Plus,
  Search,
  Edit2,
  Trash2,
  Calendar,
  FileText,
  CheckCircle2,
  ArrowLeft,
  BookOpen,
  User,
  AlertCircle,
  Palette,
  Layers,
  Box,
  Bookmark,
  X,
} from 'lucide-react';
import { PhoneLink } from '../common/PhoneLink';
import {
  SectorChartPanel,
  VerticalBarChart,
  DonutChartCard,
  HorizontalBarList,
} from '../common/SectorCharts';

export const DailyProduction: React.FC = () => {
  const { db, isReadOnly, addProduction, updateProduction, deleteProduction, addParty, addBook, getPaperStockBalance } = useDatabase();
  const lang = db.settings.language;
  const numFmt = db.settings.numberFormat;
  const t = translations[lang];

  const today = new Date().toISOString().split('T')[0];
  const [dateFilter, setDateFilter] = useState('');
  const [partyFilter, setPartyFilter] = useState('');
  const [itemFilter, setItemFilter] = useState<'all' | 'book' | 'cover'>('all');
  const [search, setSearch] = useState('');

  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingProd, setEditingProd] = useState<Production | null>(null);
  const [selectedProdSlip, setSelectedProdSlip] = useState<Production | null>(null);
  const [prodToDelete, setProdToDelete] = useState<Production | null>(null);
  const [warningMessage, setWarningMessage] = useState('');
  const [errorMessage, setErrorMessage] = useState('');
  const [successMessage, setSuccessMessage] = useState('');
  const [duplicateMatches, setDuplicateMatches] = useState<DuplicateMatchItem[]>([]);
  const [pendingDuplicateAction, setPendingDuplicateAction] = useState<(() => void) | null>(null);

  // Ref to automatically focus first input for continuous data entry
  const partyInputRef = useRef<HTMLInputElement>(null);

  // Search & Combobox states for Party, Book & Operator
  const [partySearch, setPartySearch] = useState('');
  const [bookSearch, setBookSearch] = useState('');
  const [isPartyDropdownOpen, setIsPartyDropdownOpen] = useState(false);
  const [isBookDropdownOpen, setIsBookDropdownOpen] = useState(false);
  const [isOperatorDropdownOpen, setIsOperatorDropdownOpen] = useState(false);
  const [selectedOperators, setSelectedOperators] = useState<string[]>([]);
  const [operatorSearch, setOperatorSearch] = useState('');

  const parseOperatorsList = (opName?: string, opNames?: string[]): string[] => {
    const raw = opNames && opNames.length > 0 ? opNames : (opName || '').split(',');
    const unique: string[] = [];
    raw.forEach((item) => {
      const cleaned = item.trim();
      if (cleaned && !unique.includes(cleaned)) {
        unique.push(cleaned);
      }
    });
    return unique;
  };

  const [form, setForm] = useState({
    date: today,
    partyId: '',
    bookId: '',
    itemType: 'book' as ProductionItemType,
    operatorName: '',
    forma: 1,
    plates: 4,
    chhapa: 1000,
    copies: 1000,
    sheets: 500,
    reams: 1,
    calculationMethod: 'forma_impression',
    paperSize: '২৩×৩৬',
    paperGsm: '৭০ গ্রাম',
    paperType: 'অফসেট পেপার',
    colorCount: 4,
    singleColorType: 'black' as 'black' | 'color',
    notes: '',
  });

  // Focus the first input field whenever modal is opened
  useEffect(() => {
    if (isModalOpen) {
      setTimeout(() => {
        partyInputRef.current?.focus();
      }, 100);
    }
  }, [isModalOpen]);

  // When party changes, pre-select their first book if available
  const handlePartyChange = (partyId: string) => {
    const party = db.parties.find((p) => p.id === partyId);
    const partyBooks = db.books.filter((b) => b.partyIds?.includes(partyId));
    const firstBook = partyBooks[0];
    setForm((prev) => {
      const isCoverMode = prev.itemType === 'cover';
      const nextForma = isCoverMode ? 1 : (firstBook?.forma ?? prev.forma);
      const nextPlates = isCoverMode
        ? (firstBook?.coverPlates && firstBook.coverPlates > 0 ? firstBook.coverPlates : 4)
        : (firstBook?.plates ?? prev.plates);
      const metrics = calculateProductionMetrics(
        nextForma,
        prev.chhapa,
        prev.copies,
        db.settings.sheetsPerReam || 500,
        prev.calculationMethod as any
      );
      return {
        ...prev,
        partyId,
        bookId: firstBook?.id || '',
        forma: nextForma,
        plates: nextPlates,
        sheets: metrics.calculatedSheets,
        reams: metrics.calculatedReams,
      };
    });
    if (party) setPartySearch(party.name);
    if (firstBook) setBookSearch(firstBook.name);
    setIsPartyDropdownOpen(false);
  };

  const handleBookChange = (bookId: string) => {
    const book = db.books.find((b) => b.id === bookId);
    if (book) {
      setForm((prev) => {
        const isCoverMode = prev.itemType === 'cover';
        const nextForma = isCoverMode ? 1 : book.forma;
        const nextPlates = isCoverMode
          ? (book.coverPlates && book.coverPlates > 0 ? book.coverPlates : 4)
          : book.plates;
        const metrics = calculateProductionMetrics(
          nextForma,
          prev.chhapa,
          prev.copies,
          db.settings.sheetsPerReam || 500,
          prev.calculationMethod as any
        );
        return {
          ...prev,
          bookId,
          forma: nextForma,
          plates: nextPlates,
          paperSize: book.size || prev.paperSize,
          sheets: metrics.calculatedSheets,
          reams: metrics.calculatedReams,
        };
      });
      setBookSearch(book.name);
      setIsBookDropdownOpen(false);
    }
  };

  const handleQuickAddParty = (name: string) => {
    if (!name.trim()) return;
    const existing = db.parties.find(
      (p) => p.name.trim().toLowerCase() === name.trim().toLowerCase()
    );
    if (existing) {
      handlePartyChange(existing.id);
      return;
    }
    const created = addParty({
      name: name.trim(),
      contactPerson: '',
      address: '',
      phone: '',
      openingDue: 0,
      isActive: true,
    });
    setForm((prev) => ({ ...prev, partyId: created.id }));
    setPartySearch(created.name);
    setIsPartyDropdownOpen(false);
  };

  const handleQuickAddBook = (name: string) => {
    if (!name.trim()) return;
    const existing = db.books.find(
      (b) => b.name.trim().toLowerCase() === name.trim().toLowerCase()
    );
    if (existing) {
      handleBookChange(existing.id);
      return;
    }
    const created = addBook({
      name: name.trim(),
      code: `BK-${Date.now().toString().slice(-4)}`,
      forma: form.itemType === 'cover' ? 1 : (form.forma ?? 0),
      plates: form.itemType === 'cover' ? 4 : (form.plates ?? 0),
      coverPlates: form.itemType === 'cover' ? (form.plates ?? 4) : 0,
      defaultRate: db.settings.globalDefaultRatePerForma || 450,
      partyIds: form.partyId ? [form.partyId] : [],
      isActive: true,
    });
    setForm((prev) => ({
      ...prev,
      bookId: created.id,
      forma: prev.itemType === 'cover' ? 1 : created.forma,
      plates: prev.itemType === 'cover' ? (created.coverPlates || 4) : created.plates,
    }));
    setBookSearch(created.name);
    setIsBookDropdownOpen(false);
  };

  const recalcMetrics = (forma: number, chhapa: number, copies: number, methodOverride?: string) => {
    setForm((prev) => {
      const metrics = calculateProductionMetrics(
        forma,
        chhapa,
        copies,
        db.settings.sheetsPerReam || 500,
        (methodOverride || prev.calculationMethod) as any
      );
      return {
        ...prev,
        sheets: metrics.calculatedSheets,
        reams: metrics.calculatedReams,
      };
    });
  };

  const handleOpenModal = (prod?: Production) => {
    if (isReadOnly) return;
    setErrorMessage('');
    setSuccessMessage('');
    setIsPartyDropdownOpen(false);
    setIsBookDropdownOpen(false);
    setIsOperatorDropdownOpen(false);

    if (prod) {
      setEditingProd(prod);
      const existingParty = db.parties.find((p) => p.id === prod.partyId);
      const existingBook = db.books.find((b) => b.id === prod.bookId);
      setPartySearch(existingParty?.name || '');
      setBookSearch(existingBook?.name || '');
      const initialOps = parseOperatorsList(prod.operatorName, prod.operatorNames);
      setSelectedOperators(initialOps);
      setOperatorSearch('');
      setForm({
        date: prod.date,
        partyId: prod.partyId,
        bookId: prod.bookId,
        itemType: prod.itemType || 'book',
        operatorName: initialOps.join(', '),
        forma: prod.forma,
        plates: prod.plates,
        chhapa: prod.chhapa,
        copies: prod.copies,
        sheets: prod.sheets,
        reams: prod.reams,
        calculationMethod: prod.calculationMethod || 'forma_impression',
        paperSize: prod.paperSize || '২৩×৩৬',
        paperGsm: prod.paperGsm || '৭০ গ্রাম',
        paperType: prod.paperType || 'অফসেট পেপার',
        colorCount: prod.colorCount !== undefined ? prod.colorCount : (prod.plates || 4),
        singleColorType: prod.singleColorType || 'black',
        notes: prod.notes || '',
      });
    } else {
      setEditingProd(null);
      setPartySearch('');
      setBookSearch('');
      setSelectedOperators([]);
      setOperatorSearch('');
      setForm({
        date: today,
        partyId: '',
        bookId: '',
        itemType: 'book',
        operatorName: '',
        forma: 1,
        plates: 4,
        chhapa: 1000,
        copies: 1000,
        sheets: 500,
        reams: 1,
        calculationMethod: 'forma_impression',
        paperSize: '২৩×৩৬',
        paperGsm: '৭০ গ্রাম',
        paperType: 'অফসেট পেপার',
        colorCount: 4,
        singleColorType: 'black',
        notes: '',
      });
    }
    setIsModalOpen(true);
  };

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage('');

    let finalPartyId = form.partyId;
    if (!finalPartyId && partySearch.trim()) {
      const existing = db.parties.find(
        (p) => p.name.trim().toLowerCase() === partySearch.trim().toLowerCase()
      );
      if (existing) {
        finalPartyId = existing.id;
      } else {
        const createdParty = addParty({
          name: partySearch.trim(),
          contactPerson: '',
          address: '',
          phone: '',
          openingDue: 0,
          isActive: true,
        });
        finalPartyId = createdParty.id;
      }
    }

    if (!finalPartyId) {
      setErrorMessage('অনুগ্রহ করে সার্চ করে পার্টি নির্বাচন করুন অথবা নতুন পার্টির নাম লিখুন');
      return;
    }

    let finalBookId = form.bookId;
    if (!finalBookId && bookSearch.trim()) {
      const existingBook = db.books.find(
        (b) => b.name.trim().toLowerCase() === bookSearch.trim().toLowerCase()
      );
      if (existingBook) {
        finalBookId = existingBook.id;
      } else {
        const createdBook = addBook({
          name: bookSearch.trim(),
          code: `BK-${Date.now().toString().slice(-4)}`,
          forma: form.itemType === 'cover' ? 1 : (form.forma ?? 0),
          plates: form.itemType === 'cover' ? 4 : (form.plates ?? 0),
          coverPlates: form.itemType === 'cover' ? (form.plates ?? 4) : 0,
          defaultRate: db.settings.globalDefaultRatePerForma || 450,
          partyIds: [finalPartyId],
          isActive: true,
        });
        finalBookId = createdBook.id;
      }
    }

    if (!finalBookId) {
      setErrorMessage('অনুগ্রহ করে সার্চ করে বই নির্বাচন করুন অথবা নতুন বইয়ের নাম লিখুন');
      return;
    }

    const finalOps = [...selectedOperators];
    if (operatorSearch.trim()) {
      const matchedEmp = db.employees.find(
        (emp) => emp.isActive && emp.name.trim().toLowerCase() === operatorSearch.trim().toLowerCase()
      );
      if (matchedEmp && !finalOps.includes(matchedEmp.name)) {
        finalOps.push(matchedEmp.name);
      }
    }

    const payload = {
      ...form,
      itemType: form.itemType || 'book',
      operatorName: finalOps.join(', '),
      operatorNames: finalOps,
      partyId: finalPartyId,
      bookId: finalBookId,
    };

    if (editingProd) {
      updateProduction(editingProd.id, payload);
      setIsModalOpen(false);
    } else {
      const executeCreate = () => {
        addProduction(payload);
        setSuccessMessage(`প্রডাকশন (${form.itemType === 'cover' ? 'কভার' : 'বই'}) সফলভাবে সেভ হয়েছে! নতুন এন্ট্রি করতে পারেন।`);
        setTimeout(() => setSuccessMessage(''), 4000);
        // Reset numeric and detail fields ready for next entry while preserving date and selected party
        setForm((prev) => ({
          ...prev,
          chhapa: 1000,
          copies: 1000,
          sheets: 500,
          reams: 1,
          notes: '',
        }));
        // Automatically return focus to the first field so user never needs to touch the mouse
        setTimeout(() => {
          partyInputRef.current?.focus();
          partyInputRef.current?.select();
        }, 50);
      };

      const targetPartyObj = db.parties.find((p) => p.id === finalPartyId);
      const targetBookObj = db.books.find((b) => b.id === finalBookId);

      const matches: DuplicateMatchItem[] = db.productions
        .filter((p) => {
          if (p.date !== form.date) return false;
          const pBook = db.books.find((b) => b.id === p.bookId);
          const sameBook =
            p.bookId === finalBookId ||
            (targetBookObj && pBook && isSameNormalized(pBook.name, targetBookObj.name));
          const sameParty =
            p.partyId === finalPartyId ||
            (targetPartyObj &&
              isSameNormalized(db.parties.find((pty) => pty.id === p.partyId)?.name, targetPartyObj.name));
          return Boolean(sameBook && sameParty);
        })
        .map((p) => {
          const pBook = db.books.find((b) => b.id === p.bookId);
          const pParty = db.parties.find((pty) => pty.id === p.partyId);
          return {
            id: p.id,
            date: p.date,
            name: `${pBook?.name || 'বই'} (${pParty?.name || 'পার্টি'})`,
            detail: `${p.itemType === 'cover' ? 'কভার' : 'বই'} • ${formatNumber(p.forma, numFmt)} ফর্মা • ${formatNumber(p.plates, numFmt)} প্লেট`,
            amountText: `${formatNumber(p.copies, numFmt)} কপি`,
          };
        });

      if (matches.length > 0) {
        setDuplicateMatches(matches);
        setPendingDuplicateAction(() => executeCreate);
        return;
      }

      executeCreate();
    }
  };

  const handleDelete = (prod: Production) => {
    if (isReadOnly) return;
    if (prod.isBilled) {
      setWarningMessage(
        'এই প্রডাকশনটির বিপরীতে ইনভয়েস তৈরি করা হয়েছে। প্রথমে ইনভয়েস ডিলিট বা পরিবর্তন করুন।'
      );
      return;
    }
    setProdToDelete(prod);
  };

  // Filtered productions
  const filteredProductions = db.productions.filter((p) => {
    const matchDate = dateFilter ? p.date === dateFilter : true;
    const matchParty = partyFilter ? p.partyId === partyFilter : true;
    const pItemType = p.itemType || 'book';
    const matchItem = itemFilter === 'all' ? true : pItemType === itemFilter;
    const party = db.parties.find((pty) => pty.id === p.partyId);
    const book = db.books.find((b) => b.id === p.bookId);
    const matchSearch = search
      ? matchesAnyField(
          [
            party?.name,
            book?.name,
            book?.code,
            p.operatorName,
            pItemType === 'cover' ? 'কভার cover' : 'বই book',
          ],
          search
        )
      : true;
    return matchDate && matchParty && matchItem && matchSearch;
  });

  const totalReams = roundToPrecision(filteredProductions.reduce((s, p) => s + p.reams, 0), 6);
  const totalSheets = roundToPrecision(filteredProductions.reduce((s, p) => s + p.sheets, 0), 6);
  const totalBookReams = roundToPrecision(
    filteredProductions.filter(p => (p.itemType || 'book') === 'book').reduce((s, p) => s + p.reams, 0),
    6
  );
  const totalCoverReams = roundToPrecision(
    filteredProductions.filter(p => p.itemType === 'cover').reduce((s, p) => s + p.reams, 0),
    6
  );

  if (selectedProdSlip) {
    const slipParty = db.parties.find((pty) => pty.id === selectedProdSlip.partyId);
    const slipBook = db.books.find((b) => b.id === selectedProdSlip.bookId);

    return (
      <div className="space-y-6">
        <div className="no-print flex items-center justify-between">
          <button
            onClick={() => setSelectedProdSlip(null)}
            className="flex items-center space-x-2 text-xs font-bold text-slate-600 hover:text-slate-900 bg-white border border-slate-300 px-3 py-2 rounded-lg"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>প্রডাকশন তালিকায় ফিরে যান</span>
          </button>

          <button
            onClick={() => triggerPrint()}
            className="px-4 py-2 bg-emerald-700 hover:bg-emerald-800 text-white rounded-lg text-xs font-bold flex items-center space-x-1.5 shadow-xs"
          >
            <Printer className="w-4 h-4" />
            <span>প্রডাকশন স্লিপ প্রিন্ট করুন</span>
          </button>
        </div>

        {/* Printable Production Slip */}
        <div className="bg-white rounded-2xl border border-slate-200 p-8 shadow-xs max-w-2xl mx-auto print-container">
          <PrintHeader
            title="দৈনিক প্রডাকশন স্লিপ (PRODUCTION SLIP / JOB SLIP)"
            documentNo={`PROD-${selectedProdSlip.id.slice(-6)}`}
            date={selectedProdSlip.date}
          />

          <div className="my-6 space-y-4 text-xs text-slate-800 border p-5 rounded-xl bg-slate-50/50">
            <div className="flex justify-between border-b pb-2">
              <span className="text-slate-500 font-semibold">কাস্টমার / পার্টির নাম:</span>
              <span className="font-bold text-slate-900 text-sm">{slipParty?.name || 'অজ্ঞাত পার্টি'}</span>
            </div>
            {slipParty && (
              <div className="flex justify-between border-b pb-2 items-center">
                <span className="text-slate-500 font-semibold">যোগাযোগ ও ফোন:</span>
                <span className="flex items-center space-x-1 font-semibold">
                  <span>{slipParty.contactPerson || '-'} |</span>
                  <PhoneLink phone={slipParty.phone} showWhatsApp={true} />
                </span>
              </div>
            )}
            <div className="flex justify-between border-b pb-2">
              <span className="text-slate-500 font-semibold">কাজের বিবরণ / বইয়ের নাম:</span>
              <span className="font-bold text-slate-900 text-sm">{slipBook?.name || 'অজ্ঞাত বই'}</span>
            </div>
            <div className="flex justify-between border-b pb-2">
              <span className="text-slate-500 font-semibold">ছাপার ধরন / আইটেম:</span>
              <span className="font-bold text-slate-900 text-sm">
                {selectedProdSlip.itemType === 'cover' ? '📕 কভার (Cover)' : '📖 বই (Book - ভেতরের ফর্মা)'}
              </span>
            </div>
            <div className="flex justify-between border-b pb-2">
              <span className="text-slate-500 font-semibold">প্রডাকশন তারিখ:</span>
              <span className="font-bold tabular-nums">{formatDate(selectedProdSlip.date, lang, numFmt)}</span>
            </div>

            <div className="flex justify-between border-b pb-2">
              <span className="text-slate-500 font-semibold">মেশিনম্যান / অপারেটর:</span>
              <span className="font-bold text-slate-800">{selectedProdSlip.operatorName || 'সাধারণ অপারেটর'}</span>
            </div>

            <div className="grid grid-cols-2 gap-3 bg-white p-3 rounded-lg border">
              <div>
                <span className="text-slate-500 text-[11px] block">কাগজের সাইজ ও গ্রাম:</span>
                <span className="font-bold text-sm text-slate-900">
                  {selectedProdSlip.paperSize || 'অনির্দিষ্ট'} {selectedProdSlip.paperGsm ? `(${selectedProdSlip.paperGsm})` : ''}
                </span>
              </div>
              <div>
                <span className="text-slate-500 text-[11px] block">কাগজের ধরন:</span>
                <span className="font-bold text-sm text-slate-900">{selectedProdSlip.paperType || 'অফসেট পেপার'}</span>
              </div>
              <div>
                <span className="text-slate-500 text-[11px] block">ছাপার কালার:</span>
                <span className="font-bold text-sm text-indigo-900">
                  {selectedProdSlip.colorCount ? `${formatNumber(selectedProdSlip.colorCount, lang, numFmt)} কালার` : '৪ কালার'}
                  {selectedProdSlip.colorCount === 1 ? (
                    selectedProdSlip.singleColorType === 'color' ? ' (🎨 রঙিন / স্পট)' : ' (⚫ কালো)'
                  ) : ''}
                </span>
              </div>
              <div>
                <span className="text-slate-500 text-[11px] block">ফর্মা সংখ্যা:</span>
                <span className="font-bold text-sm text-slate-900 tabular-nums">{formatNumber(selectedProdSlip.forma, lang, numFmt)} ফর্মা</span>
              </div>
              <div>
                <span className="text-slate-500 text-[11px] block">প্লেট সংখ্যা:</span>
                <span className="font-bold text-sm text-slate-900 tabular-nums">{formatNumber(selectedProdSlip.plates, lang, numFmt)} টি প্লেট</span>
              </div>
              <div>
                <span className="text-slate-500 text-[11px] block">ছাপা / ইমপ্রেশন:</span>
                <span className="font-mono font-bold text-sm text-slate-900 tabular-nums">{formatNumber(selectedProdSlip.chhapa, lang, numFmt)}</span>
              </div>
              <div>
                <span className="text-slate-500 text-[11px] block">মুদ্রিত কপি:</span>
                <span className="font-bold text-sm text-slate-900 tabular-nums">{formatNumber(selectedProdSlip.copies, lang, numFmt)} কপি</span>
              </div>
              <div>
                <span className="text-slate-500 text-[11px] block">মোট শিট (কাগজ):</span>
                <span className="font-mono font-bold text-sm text-slate-900 tabular-nums">{formatNumber(selectedProdSlip.sheets, lang, numFmt)} শিট</span>
              </div>
              <div className="col-span-2 bg-emerald-50/70 p-2 rounded border border-emerald-200 flex justify-between items-center">
                <span className="text-emerald-800 text-xs font-bold">কাগজের পরিমাণ (রিম):</span>
                <span className="font-black text-base text-emerald-800 tabular-nums">{formatNumber(selectedProdSlip.reams, lang, numFmt)} রিম</span>
              </div>
            </div>

            <div className="flex justify-between border-b pb-2 pt-1">
              <span className="text-slate-500 font-semibold">বিল স্ট্যাটাস:</span>
              <span className={`font-bold ${selectedProdSlip.isBilled ? 'text-emerald-700' : 'text-amber-700'}`}>
                {selectedProdSlip.isBilled ? 'বিল তৈরি সম্পন্ন' : 'বিল করা হয়নি (বকেয়া)'}
              </span>
            </div>

            {selectedProdSlip.notes && (
              <div className="flex justify-between pt-1">
                <span className="text-slate-500 font-semibold">মন্তব্য ও বিশেষ নির্দেশনা:</span>
                <span className="font-medium text-slate-700">{selectedProdSlip.notes}</span>
              </div>
            )}
          </div>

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
          <h2 className="text-xl font-bold text-slate-900">{t.productionList}</h2>
          <p className="text-xs text-slate-500">
            দৈনিক অফসেট ছাপা ও প্রডাকশন এন্ট্রি | মোট রেকর্ড: {db.productions.length} টি
          </p>
        </div>

        <div className="flex space-x-2">
          <button
            onClick={() => triggerPrint()}
            className="px-3 py-2 bg-slate-800 hover:bg-slate-900 text-white rounded-xl text-xs font-bold flex items-center space-x-1.5"
          >
            <Printer className="w-4 h-4" />
            <span>প্রিন্ট শিট</span>
          </button>
          {!isReadOnly && (
            <button
              onClick={() => handleOpenModal()}
              className="px-4 py-2 bg-emerald-700 hover:bg-emerald-800 text-white rounded-xl text-xs font-bold flex items-center space-x-2 shadow-xs transition"
            >
              <Plus className="w-4 h-4" />
              <span>{t.addProduction}</span>
            </button>
          )}
        </div>
      </div>

      {/* Printable Header */}
      <div className="print-only">
        <PrintHeader
          title="দৈনিক প্রডাকশন শিট (Offset Printing Sheet)"
          subtitle={`তারিখ: ${dateFilter || 'সর্বমোট রিপোর্ট'} | মোট রিম: ${totalReams}`}
        />
      </div>

      {/* Filter Bar */}
      <div className="no-print bg-white p-3 rounded-2xl border border-slate-200 shadow-xs flex flex-wrap gap-3 items-center">
        <div className="flex-1 min-w-[200px] flex items-center space-x-2 px-2">
          <Search className="w-4 h-4 text-slate-400" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="পার্টি বা বইয়ের নাম..."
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
            <button onClick={() => setDateFilter('')} className="text-[10px] text-slate-500 hover:text-black">
              সব তারিখ
            </button>
          )}
        </div>

        <div className="border-l pl-3">
          <select
            value={partyFilter}
            onChange={(e) => setPartyFilter(e.target.value)}
            className="text-xs border rounded p-1.5"
          >
            <option value="">সকল পার্টি</option>
            {db.parties.map((p) => (
              <option key={p.id} value={p.id}>{p.name}</option>
            ))}
          </select>
        </div>

        {/* Item Type Filter (বই নাকি কভার) */}
        <div className="border-l pl-3">
          <select
            value={itemFilter}
            onChange={(e) => setItemFilter(e.target.value as 'all' | 'book' | 'cover')}
            className="text-xs border rounded p-1.5 font-medium bg-slate-50"
          >
            <option value="all">সকল আইটেম (বই ও কভার)</option>
            <option value="book">📖 শুধু বই (ভেতরের ফর্মা)</option>
            <option value="cover">📕 শুধু কভার</option>
          </select>
        </div>

        {/* Summary Badges for Book vs Cover */}
        <div className="border-l pl-3 flex items-center space-x-2 text-[11px]">
          <span className="px-2 py-0.5 rounded-full bg-blue-50 text-blue-800 border border-blue-200 font-bold tabular-nums">
            📖 বই: {formatNumber(totalBookReams, lang, numFmt)} রিম
          </span>
          <span className="px-2 py-0.5 rounded-full bg-purple-50 text-purple-800 border border-purple-200 font-bold tabular-nums">
            📕 কভার: {formatNumber(totalCoverReams, lang, numFmt)} রিম
          </span>
        </div>
      </div>

      {/* Production Visual Charts */}
      <SectorChartPanel
        title="প্রডাকশন গ্রাফ ও বিশ্লেষণ"
        subtitle={`মোট ${formatNumber(filteredProductions.length, lang, numFmt)} টি রেকর্ড • ${formatNumber(totalReams, lang, numFmt)} রিম (${formatNumber(totalSheets, lang, numFmt)} শিট)`}
        className="no-print"
      >
        {(() => {
          const dateTotals = new Map<string, number>();
          const bookTotals = new Map<string, number>();
          filteredProductions.forEach((p) => {
            dateTotals.set(p.date, roundToPrecision((dateTotals.get(p.date) || 0) + (p.reams || 0), 4));
            const bkName = db.books.find((b) => b.id === p.bookId)?.name || 'অন্যান্য বই';
            bookTotals.set(bkName, roundToPrecision((bookTotals.get(bkName) || 0) + (p.reams || 0), 4));
          });
          const dateChartData = Array.from(dateTotals.keys())
            .sort()
            .slice(-12)
            .map((d) => ({ label: d.slice(5), value: dateTotals.get(d) || 0 }));
          const topBookData = Array.from(bookTotals.entries()).map(([label, value]) => ({
            label,
            value,
          }));
          return (
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
              <VerticalBarChart
                title="তারিখ অনুযায়ী উৎপাদন (রিম)"
                data={dateChartData}
                primaryLabel="রিম"
                primaryColor="#059669"
                unitSuffix="রিম"
                lang={lang}
                numFmt={numFmt}
              />
              <DonutChartCard
                title="বই বনাম কভার বিভাজন (রিম)"
                slices={[
                  { label: '📖 বই (ভেতরের ফর্মা)', value: totalBookReams, color: '#2563eb' },
                  { label: '📕 কভার', value: totalCoverReams, color: '#9333ea' },
                ]}
                centerLabel="মোট রিম"
                unitSuffix="রিম"
                lang={lang}
                numFmt={numFmt}
              />
              <HorizontalBarList
                title="সর্বোচ্চ উৎপাদিত বইসমূহ (রিম)"
                data={topBookData}
                unitSuffix="রিম"
                barColor="#0d9488"
                lang={lang}
                numFmt={numFmt}
              />
            </div>
          );
        })()}
      </SectorChartPanel>

      {/* Productions Table */}
      <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden shadow-xs">
        <div className="overflow-x-auto">
          <table className="w-full text-[11px] sm:text-xs text-left">
            <thead className="bg-slate-100 text-slate-700 font-bold border-b">
              <tr>
                <th className="px-2 py-2.5">তারিখ</th>
                <th className="px-2 py-2.5">পার্টি ও বই</th>
                <th className="px-2 py-2.5">মেশিনম্যান</th>
                <th className="px-2 py-2.5">কাগজ ও কালার</th>
                <th className="px-2 py-2.5 text-center">ফর্মা / প্লেট</th>
                <th className="px-2 py-2.5 text-center">ছাপা / কপি</th>
                <th className="px-2 py-2.5 text-center">শিট ও রিম</th>
                <th className="px-2 py-2.5 text-center">বিলের অবস্থা</th>
                <th className="px-2 py-2.5 text-right no-print">অ্যাকশন</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 font-medium">
              {filteredProductions.length === 0 ? (
                <tr>
                  <td colSpan={9} className="p-8 text-center text-slate-400">
                    কোনো প্রডাকশন রেকর্ড পাওয়া যায়নি।
                  </td>
                </tr>
              ) : (
                filteredProductions.map((p) => {
                  const party = db.parties.find((pty) => pty.id === p.partyId);
                  const book = db.books.find((b) => b.id === p.bookId);

                  return (
                    <tr key={p.id} className="hover:bg-slate-50 transition">
                      <td className="px-2 py-2.5 whitespace-nowrap tabular-nums text-slate-600">
                        {formatDate(p.date, lang, numFmt)}
                      </td>
                      <td className="px-2 py-2.5 min-w-[130px]">
                        <div className="font-bold text-slate-900 leading-snug">{party?.name || 'অজ্ঞাত'}</div>
                        <div className="flex flex-wrap items-center gap-1 mt-0.5">
                          <span className="font-semibold text-slate-700 leading-snug">
                            {book?.name || 'অজ্ঞাত বই'}
                          </span>
                          {p.itemType === 'cover' ? (
                            <span className="inline-flex items-center px-1.5 py-0.2 rounded text-[10px] font-bold bg-purple-100 text-purple-800 border border-purple-200">
                              📕 কভার
                            </span>
                          ) : (
                            <span className="inline-flex items-center px-1.5 py-0.2 rounded text-[10px] font-bold bg-blue-100 text-blue-800 border border-blue-200">
                              📖 বই
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="px-2 py-2.5 font-medium text-slate-800">
                        {p.operatorName || '-'}
                      </td>
                      <td className="px-2 py-2.5">
                        <span className="font-bold text-slate-900 block">{p.paperSize || '২৩×৩৬'}</span>
                        <span className="text-[10px] text-slate-500 font-medium block">
                          {p.paperGsm || '৭০ গ্রাম'}{p.paperType ? ` | ${p.paperType}` : ''}
                        </span>
                        <span className="inline-block mt-0.5">
                          {p.colorCount === 1 ? (
                            <span
                              className={`inline-flex items-center px-1.5 py-0.2 rounded text-[10px] font-bold ${
                                p.singleColorType === 'color'
                                  ? 'bg-pink-100 text-pink-800 border border-pink-200'
                                  : 'bg-slate-200 text-slate-800 border border-slate-300'
                              }`}
                            >
                              {p.singleColorType === 'color' ? '🎨 ১ (রঙিন)' : '⚫ ১ (কালো)'}
                            </span>
                          ) : (
                            <span className="inline-flex items-center px-1.5 py-0.2 rounded text-[10px] font-bold bg-indigo-100 text-indigo-800 border border-indigo-200">
                              {p.colorCount ? `${formatNumber(p.colorCount, lang, numFmt)} কালার` : '৪ কালার'}
                            </span>
                          )}
                        </span>
                      </td>
                      <td className="px-2 py-2.5 text-center tabular-nums">
                        <span className="font-semibold text-slate-900 block">
                          {formatNumber(p.forma, lang, numFmt)} ফর্মা
                        </span>
                        <span className="text-[10px] text-slate-500 font-semibold block">
                          {formatNumber(p.plates, lang, numFmt)} প্লেট
                        </span>
                      </td>
                      <td className="px-2 py-2.5 text-center tabular-nums">
                        <span className="font-mono font-semibold text-slate-900 block">
                          {formatNumber(p.chhapa, lang, numFmt)}
                        </span>
                        <span className="text-[10px] text-slate-500 font-semibold block">
                          {formatNumber(p.copies, lang, numFmt)} কপি
                        </span>
                      </td>
                      <td className="px-2 py-2.5 text-center tabular-nums">
                        <span className="font-bold text-emerald-700 block">
                          {formatNumber(p.reams, lang, numFmt)} রিম
                        </span>
                        <span className="text-[10px] text-slate-500 font-semibold block">
                          {formatNumber(p.sheets, lang, numFmt)} শিট
                        </span>
                      </td>
                      <td className="px-2 py-2.5 text-center">
                        <span
                          className={`inline-block px-1.5 py-0.5 rounded text-[10px] font-bold ${
                            p.isBilled
                              ? 'bg-emerald-100 text-emerald-800'
                              : 'bg-amber-100 text-amber-800'
                          }`}
                        >
                          {p.isBilled ? 'বিল হয়েছে' : 'বকেয়া বিল'}
                        </span>
                      </td>
                      <td className="px-2 py-2.5 text-right no-print">
                        <div className="flex justify-end items-center space-x-0.5">
                          <button
                            onClick={() => setSelectedProdSlip(p)}
                            className="p-1.5 text-emerald-700 hover:text-emerald-900 hover:bg-emerald-50 rounded"
                            title="প্রডাকশন স্লিপ দেখুন ও প্রিন্ট করুন"
                          >
                            <Printer className="w-3.5 h-3.5" />
                          </button>
                          {!isReadOnly && (
                            <>
                              <button
                                onClick={() => handleOpenModal(p)}
                                className="p-1.5 text-blue-600 hover:text-blue-800 hover:bg-blue-50 rounded"
                                title="সম্পাদনা"
                              >
                                <Edit2 className="w-3.5 h-3.5" />
                              </button>
                              <button
                                onClick={() => handleDelete(p)}
                                className="p-1.5 text-slate-500 hover:text-rose-600 hover:bg-rose-50 rounded"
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
                <td colSpan={6} className="px-2 py-2.5 text-right">
                  সর্বমোট (বই: {formatNumber(totalBookReams, lang, numFmt)} রিম, কভার: {formatNumber(totalCoverReams, lang, numFmt)} রিম):
                </td>
                <td className="px-2 py-2.5 text-center tabular-nums">
                  <span className="text-emerald-800 font-black block">
                    {formatNumber(totalReams, lang, numFmt)} রিম
                  </span>
                  <span className="text-[10px] text-slate-600 font-semibold block">
                    {formatNumber(totalSheets, lang, numFmt)} শিট
                  </span>
                </td>
                <td colSpan={2} className="px-2 py-2.5"></td>
              </tr>
            </tfoot>
          </table>
        </div>

        <div className="print-only p-4">
          <PrintSignatures />
        </div>
      </div>

      {/* Modal: Add/Edit Production — 1-Page Compact Grid Layout with Multi Machine Men */}
      {isModalOpen && (
        <div className="fixed inset-0 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-2 sm:p-4 z-50 overflow-y-auto">
          <div className="bg-white rounded-2xl max-w-4xl w-full p-4 shadow-2xl border my-auto max-h-[95vh] overflow-y-auto">
            <div className="flex flex-wrap items-center justify-between gap-2 pb-2 mb-2.5 border-b border-slate-200">
              <div className="flex items-center space-x-2">
                <h3 className="text-sm sm:text-base font-bold text-slate-900">
                  {editingProd ? 'প্রডাকশন রেকর্ড সংশোধন' : 'নতুন দৈনিক প্রডাকশন এন্ট্রি'}
                </h3>
                <span className="text-[10px] font-bold text-slate-600 bg-slate-100 px-2 py-0.5 rounded border">
                  {form.itemType === 'cover' ? '📕 কভার মোড' : '📖 বই মোড'}
                </span>
              </div>

              <div className="flex items-center space-x-1.5">
                <button
                  type="button"
                  onClick={() => {
                    setForm((prev) => {
                      const selectedBook = db.books.find((b) => b.id === prev.bookId);
                      const nextForma = selectedBook ? selectedBook.forma : prev.forma;
                      const nextPlates = selectedBook ? selectedBook.plates : prev.plates;
                      const metrics = calculateProductionMetrics(
                        nextForma,
                        prev.chhapa,
                        prev.copies,
                        db.settings.sheetsPerReam || 500,
                        prev.calculationMethod as any
                      );
                      return {
                        ...prev,
                        itemType: 'book',
                        forma: nextForma,
                        plates: nextPlates,
                        paperType: prev.paperType === 'আর্ট পেপার' ? 'অফসেট পেপার' : prev.paperType,
                        sheets: metrics.calculatedSheets,
                        reams: metrics.calculatedReams,
                      };
                    });
                  }}
                  className={`py-1 px-2.5 rounded-lg text-xs font-bold border transition ${
                    form.itemType === 'book'
                      ? 'bg-blue-600 text-white border-blue-600 shadow-xs'
                      : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-100'
                  }`}
                >
                  📖 বই (ফর্মা)
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setForm((prev) => {
                      const selectedBook = db.books.find((b) => b.id === prev.bookId);
                      const coverPlateVal =
                        selectedBook && (selectedBook.coverPlates || 0) > 0
                          ? (selectedBook.coverPlates as number)
                          : 4;
                      const metrics = calculateProductionMetrics(
                        1,
                        prev.chhapa,
                        prev.copies,
                        db.settings.sheetsPerReam || 500,
                        prev.calculationMethod as any
                      );
                      return {
                        ...prev,
                        itemType: 'cover',
                        forma: 1,
                        plates: coverPlateVal,
                        colorCount: 4,
                        paperType: prev.paperType === 'অফসেট পেপার' ? 'আর্ট পেপার' : prev.paperType,
                        sheets: metrics.calculatedSheets,
                        reams: metrics.calculatedReams,
                      };
                    });
                  }}
                  className={`py-1 px-2.5 rounded-lg text-xs font-bold border transition ${
                    form.itemType === 'cover'
                      ? 'bg-purple-600 text-white border-purple-600 shadow-xs'
                      : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-100'
                  }`}
                >
                  📕 কভার
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setIsModalOpen(false);
                    setSuccessMessage('');
                  }}
                  className="p-1 text-slate-400 hover:text-slate-700 rounded-lg hover:bg-slate-100"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            {successMessage && (
              <div className="mb-2.5 px-3 py-1.5 bg-emerald-50 border border-emerald-300 text-emerald-800 rounded-xl text-xs font-bold flex items-center justify-between">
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
              <div className="mb-2.5 px-3 py-1.5 bg-rose-50 border border-rose-200 text-rose-700 rounded-xl text-xs font-bold flex items-center space-x-2">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{errorMessage}</span>
              </div>
            )}

            <form onSubmit={handleSave} className="space-y-2.5">
              {/* Row 1: Date, Calc Method, Party Search, Book Search */}
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-2.5">
                <div className="lg:col-span-2">
                  <label className="block text-[11px] font-semibold text-slate-700 mb-0.5">তারিখ *</label>
                  <input
                    type="date"
                    required
                    value={form.date}
                    onChange={(e) => setForm({ ...form, date: e.target.value })}
                    className="w-full border rounded-lg px-2 py-1.5 text-xs font-semibold"
                  />
                </div>

                <div className="lg:col-span-2">
                  <label className="block text-[11px] font-semibold text-slate-700 mb-0.5">হিসাব পদ্ধতি</label>
                  <select
                    value={form.calculationMethod}
                    onChange={(e) => {
                      const nextMethod = e.target.value;
                      setForm((prev) => {
                        const metrics = calculateProductionMetrics(
                          prev.forma,
                          prev.chhapa,
                          prev.copies,
                          db.settings.sheetsPerReam || 500,
                          nextMethod as any
                        );
                        return {
                          ...prev,
                          calculationMethod: nextMethod,
                          sheets: metrics.calculatedSheets,
                          reams: metrics.calculatedReams,
                        };
                      });
                    }}
                    className="w-full border rounded-lg px-2 py-1.5 text-xs"
                  >
                    <option value="forma_impression">ফর্মা × ছাপা</option>
                    <option value="copies_direct">কপি সরাসরি</option>
                  </select>
                </div>

                {/* Party Search Bar */}
                <div className="relative lg:col-span-4">
                  <div className="flex items-center justify-between mb-0.5">
                    <label className="block text-[11px] font-semibold text-slate-700">
                      পার্টি অনুসন্ধান / যোগ *
                    </label>
                    {form.partyId && (
                      <span className="text-[9.5px] text-emerald-700 font-bold bg-emerald-50 px-1.5 rounded border border-emerald-200">
                        ✓ নির্বাচিত
                      </span>
                    )}
                  </div>
                  <div className="relative">
                    <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-2 pointer-events-none" />
                    <input
                      ref={partyInputRef}
                      type="text"
                      required
                      autoComplete="off"
                      value={partySearch}
                      onChange={(e) => {
                        setPartySearch(e.target.value);
                        setForm((prev) => ({ ...prev, partyId: '' }));
                        setIsPartyDropdownOpen(true);
                      }}
                      onFocus={() => setIsPartyDropdownOpen(true)}
                      placeholder="পার্টির নাম বা ফোন লিখে সার্চ..."
                      className="w-full border rounded-lg pl-8 pr-2 py-1.5 text-xs font-bold text-slate-900 bg-white"
                    />
                  </div>

                  {isPartyDropdownOpen && partySearch.trim().length > 0 && (
                    <div className="absolute top-full left-0 right-0 z-30 mt-1 bg-white border border-slate-200 rounded-xl shadow-2xl max-h-48 overflow-y-auto">
                      {db.parties
                        .filter((p) => matchesAnyField([p.name, p.phone], partySearch))
                        .map((p) => (
                          <button
                            type="button"
                            key={p.id}
                            onClick={() => handlePartyChange(p.id)}
                            className="w-full text-left p-2 hover:bg-emerald-50 cursor-pointer text-xs border-b border-slate-100 flex justify-between items-center transition"
                          >
                            <div>
                              <span className="font-bold text-slate-900 block">{p.name}</span>
                              <span className="text-[10px] text-slate-400">{p.phone || 'ফোন নেই'}</span>
                            </div>
                            <span className="text-[10px] font-bold text-slate-500">নির্বাচন</span>
                          </button>
                        ))}

                      {partySearch.trim() && (
                        <button
                          type="button"
                          onClick={() => handleQuickAddParty(partySearch)}
                          className="w-full text-left p-2 bg-emerald-50/80 hover:bg-emerald-100 text-emerald-800 text-xs font-bold cursor-pointer flex items-center space-x-1.5 transition"
                        >
                          <Plus className="w-4 h-4 text-emerald-700 shrink-0" />
                          <span>+ নতুন পার্টি যোগ: &quot;{partySearch}&quot;</span>
                        </button>
                      )}
                    </div>
                  )}
                </div>

                {/* Book Search Bar */}
                <div className="relative lg:col-span-4">
                  <div className="flex items-center justify-between mb-0.5">
                    <label className="block text-[11px] font-semibold text-slate-700">
                      বইয়ের নাম অনুসন্ধান / যোগ *
                    </label>
                    {form.bookId && (
                      <span className="text-[9.5px] text-emerald-700 font-bold bg-emerald-50 px-1.5 rounded border border-emerald-200">
                        ✓ নির্বাচিত
                      </span>
                    )}
                  </div>
                  <div className="relative">
                    <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-2 pointer-events-none" />
                    <input
                      type="text"
                      required
                      autoComplete="off"
                      value={bookSearch}
                      onChange={(e) => {
                        setBookSearch(e.target.value);
                        setForm((prev) => ({ ...prev, bookId: '' }));
                        setIsBookDropdownOpen(true);
                      }}
                      onFocus={() => setIsBookDropdownOpen(true)}
                      placeholder="বইয়ের নাম বা কোড লিখে সার্চ..."
                      className="w-full border rounded-lg pl-8 pr-2 py-1.5 text-xs font-bold text-slate-900 bg-white"
                    />
                  </div>

                  {isBookDropdownOpen && bookSearch.trim().length > 0 && (
                    <div className="absolute top-full left-0 right-0 z-30 mt-1 bg-white border border-slate-200 rounded-xl shadow-2xl max-h-48 overflow-y-auto">
                      {db.books
                        .filter((b) => matchesAnyField([b.name, b.code], bookSearch))
                        .map((b) => {
                          const isPartyBook = form.partyId && b.partyIds?.includes(form.partyId);
                          return (
                            <button
                              type="button"
                              key={b.id}
                              onClick={() => handleBookChange(b.id)}
                              className="w-full text-left p-2 hover:bg-emerald-50 cursor-pointer text-xs border-b border-slate-100 flex justify-between items-center transition"
                            >
                              <div>
                                <div className="flex items-center space-x-1.5">
                                  <span className="font-bold text-slate-900">{b.name}</span>
                                  {isPartyBook && (
                                    <span className="text-[9px] bg-blue-100 text-blue-800 px-1 rounded font-bold">
                                      এই পার্টির বই
                                    </span>
                                  )}
                                </div>
                                <span className="text-[10px] text-slate-400 font-mono">
                                  {b.code} | {b.forma} ফর্মা | প্লেট: {b.plates}
                                </span>
                              </div>
                              <span className="text-[10px] font-bold text-slate-500">নির্বাচন</span>
                            </button>
                          );
                        })}

                      {bookSearch.trim() && (
                        <button
                          type="button"
                          onClick={() => handleQuickAddBook(bookSearch)}
                          className="w-full text-left p-2 bg-emerald-50/80 hover:bg-emerald-100 text-emerald-800 text-xs font-bold cursor-pointer flex items-center space-x-1.5 transition"
                        >
                          <Plus className="w-4 h-4 text-emerald-700 shrink-0" />
                          <span>+ নতুন বই যোগ: &quot;{bookSearch}&quot;</span>
                        </button>
                      )}
                    </div>
                  )}
                </div>
              </div>

              {/* Compact Category-Filtered Plate Inventory Strip */}
              {form.partyId && (() => {
                const targetCategory = form.itemType === 'cover' ? 'cover' : 'book';
                const matchingCategoryPlates = (db.plates || []).filter(
                  (p) =>
                    p.partyId === form.partyId &&
                    (p.plateCategory || 'book') === targetCategory &&
                    (!form.bookId || !p.bookId || p.bookId === form.bookId)
                );
                const totalMatchedPlates = matchingCategoryPlates.reduce((s, p) => s + (p.plateCount || 0), 0);
                return (
                  <div
                    className={`px-2.5 py-1.5 rounded-xl border text-[11px] flex flex-wrap items-center justify-between gap-1.5 ${
                      targetCategory === 'cover'
                        ? 'bg-purple-50/70 border-purple-200 text-purple-900'
                        : 'bg-blue-50/70 border-blue-200 text-blue-900'
                    }`}
                  >
                    <span className="font-bold">
                      {targetCategory === 'cover' ? '📕 কভার প্লেট খাতা:' : '📖 ফর্মা প্লেট খাতা:'}
                    </span>
                    {matchingCategoryPlates.length > 0 ? (
                      <div className="flex flex-wrap items-center gap-1">
                        <span className="font-black bg-white px-2 py-0.5 rounded border border-current/20">
                          মোট: {totalMatchedPlates} টি
                        </span>
                        {matchingCategoryPlates.slice(0, 3).map((mp) => (
                          <button
                            type="button"
                            key={mp.id}
                            onClick={() => setForm((prev) => ({ ...prev, plates: mp.plateCount }))}
                            className="bg-white/90 hover:bg-white px-2 py-0.5 rounded border border-slate-300 font-semibold transition cursor-pointer"
                            title="ক্লিক করলে প্লেট সংখ্যা বসবে"
                          >
                            {mp.bookName}: {mp.plateCount} ({mp.location === 'press' ? 'প্রেস' : mp.godownName || 'গোডাউন'})
                          </button>
                        ))}
                      </div>
                    ) : (
                      <span className="font-semibold opacity-80">
                        রেকর্ড নেই — সেভ করলে নতুন প্লেট হিসেবে যুক্ত হবে।
                      </span>
                    )}
                  </div>
                );
              })()}

              {/* Row 2: Numeric Fields (Forma, Plates, Chhapa, Copies, Sheets, Reams) */}
              <div className="grid grid-cols-3 sm:grid-cols-6 gap-2 bg-slate-50 p-2.5 rounded-xl border border-slate-200">
                <div>
                  <label className="block text-[10.5px] font-bold text-slate-700 mb-0.5">ফর্মা (ঐচ্ছিক)</label>
                  <SmartNumberInput
                    min={0}
                    fallbackOnBlur={0}
                    value={form.forma}
                    onValueChange={(f) => {
                      setForm((prev) => {
                        const metrics = calculateProductionMetrics(
                          f,
                          prev.chhapa,
                          prev.copies,
                          db.settings.sheetsPerReam || 500,
                          prev.calculationMethod as any
                        );
                        return {
                          ...prev,
                          forma: f,
                          sheets: metrics.calculatedSheets,
                          reams: metrics.calculatedReams,
                        };
                      });
                    }}
                    className="w-full border rounded-lg p-1.5 text-xs text-center font-bold bg-white"
                  />
                </div>
                <div>
                  <label className="block text-[10.5px] font-bold text-slate-700 mb-0.5">প্লেট (ঐচ্ছিক)</label>
                  <SmartNumberInput
                    min={0}
                    fallbackOnBlur={0}
                    value={form.plates}
                    onValueChange={(val) => setForm((prev) => ({ ...prev, plates: val }))}
                    className="w-full border rounded-lg p-1.5 text-xs text-center font-bold bg-white"
                  />
                </div>
                <div>
                  <label className="block text-[10.5px] font-bold text-slate-700 mb-0.5">ছাপা (ঐচ্ছিক)</label>
                  <SmartNumberInput
                    min={0}
                    fallbackOnBlur={0}
                    value={form.chhapa}
                    onValueChange={(ch) => {
                      setForm((prev) => {
                        const metrics = calculateProductionMetrics(
                          prev.forma,
                          ch,
                          prev.copies,
                          db.settings.sheetsPerReam || 500,
                          prev.calculationMethod as any
                        );
                        return {
                          ...prev,
                          chhapa: ch,
                          sheets: metrics.calculatedSheets,
                          reams: metrics.calculatedReams,
                        };
                      });
                    }}
                    className="w-full border rounded-lg p-1.5 text-xs text-center font-bold font-mono bg-white"
                  />
                </div>
                <div>
                  <label className="block text-[10.5px] font-bold text-slate-700 mb-0.5">কপি (ঐচ্ছিক)</label>
                  <SmartNumberInput
                    min={0}
                    fallbackOnBlur={0}
                    value={form.copies}
                    onValueChange={(cp) => {
                      setForm((prev) => {
                        const metrics = calculateProductionMetrics(
                          prev.forma,
                          prev.chhapa,
                          cp,
                          db.settings.sheetsPerReam || 500,
                          prev.calculationMethod as any
                        );
                        return {
                          ...prev,
                          copies: cp,
                          sheets: metrics.calculatedSheets,
                          reams: metrics.calculatedReams,
                        };
                      });
                    }}
                    className="w-full border rounded-lg p-1.5 text-xs text-center font-bold bg-white"
                  />
                </div>
                <div>
                  <label className="block text-[10.5px] font-bold text-emerald-800 mb-0.5">মোট শিট</label>
                  <SmartNumberInput
                    min={0}
                    fallbackOnBlur={0}
                    value={form.sheets}
                    onValueChange={(sh) => {
                      setForm((prev) => ({
                        ...prev,
                        sheets: sh,
                        reams: roundToPrecision(sh / (db.settings.sheetsPerReam || 500), 6),
                      }));
                    }}
                    className="w-full border border-emerald-300 rounded-lg p-1.5 text-xs text-center font-bold bg-emerald-50 text-emerald-900"
                  />
                </div>
                <div>
                  <label className="block text-[10.5px] font-bold text-emerald-800 mb-0.5">মোট রিম</label>
                  <SmartNumberInput
                    min={0}
                    fallbackOnBlur={0}
                    value={form.reams}
                    onValueChange={(rm) => {
                      setForm((prev) => ({
                        ...prev,
                        reams: rm,
                        sheets: roundToPrecision(rm * (db.settings.sheetsPerReam || 500), 6),
                      }));
                    }}
                    className="w-full border border-emerald-300 rounded-lg p-1.5 text-xs text-center font-bold bg-emerald-50 text-emerald-900"
                  />
                </div>
              </div>

              {/* Row 3: Paper Box (Compact 3-Col + Balance strip) */}
              <div className="bg-amber-50/50 p-2.5 rounded-xl border border-amber-200 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-[11px] font-bold text-amber-950 flex items-center space-x-1">
                    <Box className="w-3.5 h-3.5 text-amber-700" />
                    <span>কাগজের সাইজ, গ্রাম ও ধরন (পার্টির স্টক থেকে খরচ হবে)</span>
                  </span>
                  {form.partyId && (
                    <div className="flex items-center space-x-2 text-[11px]">
                      <span className="text-slate-600 font-semibold">স্টক ব্যালেন্স:</span>
                      <span
                        className={`font-black font-mono ${
                          getPaperStockBalance(form.paperSize, form.paperType, form.partyId, form.paperGsm) <= 0
                            ? 'text-rose-600'
                            : 'text-emerald-700'
                        }`}
                      >
                        {formatNumber(roundToPrecision(getPaperStockBalance(form.paperSize, form.paperType, form.partyId, form.paperGsm), 4), lang, numFmt)} রিম
                      </span>
                      <span className="text-[10px] text-amber-900 font-semibold bg-amber-100/80 px-1.5 py-0.5 rounded">
                        খরচ: {formatNumber(form.reams, lang, numFmt)} রিম
                      </span>
                    </div>
                  )}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  <div>
                    <input
                      type="text"
                      value={form.paperSize}
                      onChange={(e) => setForm({ ...form, paperSize: e.target.value })}
                      placeholder="সাইজ (যেমন: ২৩×৩৬)"
                      className="w-full border rounded-lg px-2 py-1 text-xs font-bold bg-white text-slate-900 border-amber-300"
                    />
                    <div className="flex flex-wrap gap-1 mt-1">
                      {['20*30 DC', '23*36 DD', '২৩×৩৬', '২০×৩০', '২৫×৩৭'].map((s) => (
                        <button
                          type="button"
                          key={s}
                          onClick={() => setForm({ ...form, paperSize: s })}
                          className={`px-1.5 py-0.5 rounded text-[9.5px] font-bold border transition ${
                            form.paperSize === s ||
                            (s === '20*30 DC' && (form.paperSize === '২০×৩০' || form.paperSize === '20*30')) ||
                            (s === '23*36 DD' && (form.paperSize === '২৩×৩৬' || form.paperSize === '23*36'))
                              ? 'bg-amber-600 text-white border-amber-600'
                              : 'bg-white text-slate-700 border-slate-200 hover:bg-amber-50'
                          }`}
                        >
                          {s}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div>
                    <input
                      type="text"
                      value={form.paperGsm}
                      onChange={(e) => setForm({ ...form, paperGsm: e.target.value })}
                      placeholder="গ্রাম (যেমন: ৭০ গ্রাম)"
                      className="w-full border rounded-lg px-2 py-1 text-xs font-bold bg-white text-slate-900 border-amber-300"
                    />
                    <div className="flex flex-wrap gap-1 mt-1">
                      {['৫৫ গ্রাম', '৬৫ গ্রাম', '৭০ গ্রাম', '৮০ গ্রাম', '১০০ গ্রাম'].map((g) => (
                        <button
                          type="button"
                          key={g}
                          onClick={() => setForm({ ...form, paperGsm: g })}
                          className={`px-1.5 py-0.5 rounded text-[9.5px] font-bold border transition ${
                            form.paperGsm === g
                              ? 'bg-amber-600 text-white border-amber-600'
                              : 'bg-white text-slate-700 border-slate-200 hover:bg-amber-50'
                          }`}
                        >
                          {g}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div>
                    <input
                      type="text"
                      value={form.paperType}
                      onChange={(e) => setForm({ ...form, paperType: e.target.value })}
                      placeholder="কাগজের ধরন"
                      className="w-full border rounded-lg px-2 py-1 text-xs font-bold bg-white text-slate-900 border-amber-300"
                    />
                    <div className="flex flex-wrap gap-1 mt-1">
                      {['অফসেট পেপার', 'হোয়াইট পেপার', 'আর্ট পেপার', 'নিউজপ্রিন্ট'].map((pt) => (
                        <button
                          type="button"
                          key={pt}
                          onClick={() => setForm({ ...form, paperType: pt })}
                          className={`px-1.5 py-0.5 rounded text-[9.5px] border transition ${
                            form.paperType === pt
                              ? 'bg-amber-600 text-white border-amber-600 font-bold'
                              : 'bg-white text-slate-700 border-slate-200 hover:bg-amber-50'
                          }`}
                        >
                          {pt}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              </div>

              {/* Row 4: Side-by-Side Color Selection & Multi Machine Men */}
              <div className="grid grid-cols-1 md:grid-cols-12 gap-2.5">
                {/* Printing Color Selection */}
                <div className="md:col-span-5 bg-indigo-50/60 p-2.5 rounded-xl border border-indigo-200 space-y-1.5">
                  <div className="flex items-center justify-between">
                    <label className="text-[11px] font-bold text-slate-800 flex items-center space-x-1">
                      <Palette className="w-3.5 h-3.5 text-indigo-700" />
                      <span>কয় কালার ছাপা?</span>
                    </label>
                    <span className="text-[9.5px] text-indigo-700 font-bold bg-indigo-100 px-1.5 py-0.5 rounded-full">
                      কালার
                    </span>
                  </div>

                  <div className="grid grid-cols-4 gap-1.5">
                    {[1, 2, 3, 4].map((num) => (
                      <button
                        type="button"
                        key={num}
                        onClick={() => {
                          setForm((prev) => ({
                            ...prev,
                            colorCount: num,
                            plates: num === 1 ? (prev.plates > 2 ? 1 : prev.plates) : roundToPrecision(num * (prev.forma || 0), 4),
                          }));
                        }}
                        className={`py-1.5 rounded-lg text-[11px] font-bold border transition ${
                          form.colorCount === num
                            ? 'bg-indigo-700 text-white border-indigo-700 shadow-xs'
                            : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                        }`}
                      >
                        {num} কালার
                      </button>
                    ))}
                  </div>

                  {form.colorCount === 1 && (
                    <div className="flex gap-1.5 pt-1">
                      <label
                        className={`flex-1 cursor-pointer px-2 py-1 rounded-lg text-[10.5px] font-bold border flex items-center justify-center transition ${
                          form.singleColorType === 'black'
                            ? 'bg-slate-900 text-white border-slate-900'
                            : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-100'
                        }`}
                      >
                        <input
                          type="radio"
                          name="singleColorType"
                          value="black"
                          checked={form.singleColorType === 'black'}
                          onChange={() => setForm((prev) => ({ ...prev, singleColorType: 'black' }))}
                          className="hidden"
                        />
                        <span>⚫ কালো</span>
                      </label>

                      <label
                        className={`flex-1 cursor-pointer px-2 py-1 rounded-lg text-[10.5px] font-bold border flex items-center justify-center transition ${
                          form.singleColorType === 'color'
                            ? 'bg-pink-600 text-white border-pink-600'
                            : 'bg-white text-pink-700 border-pink-200 hover:bg-pink-50'
                        }`}
                      >
                        <input
                          type="radio"
                          name="singleColorType"
                          value="color"
                          checked={form.singleColorType === 'color'}
                          onChange={() => setForm((prev) => ({ ...prev, singleColorType: 'color' }))}
                          className="hidden"
                        />
                        <span>🎨 রঙিন / স্পট</span>
                      </label>
                    </div>
                  )}
                </div>

                {/* Multiple Machine Men / Operators (Searchable + Multi Select) */}
                {(() => {
                  const activeOperators = db.employees.filter((e) => e.isActive);
                  const trimmedOp = operatorSearch.trim();
                  const matchingOperators = trimmedOp
                    ? activeOperators.filter((emp) =>
                        matchesAnyField([emp.name, emp.designation, emp.employeeId], trimmedOp)
                      )
                    : [];

                  const toggleOperator = (name: string) => {
                    setSelectedOperators((prev) => {
                      const next = prev.includes(name)
                        ? prev.filter((item) => item !== name)
                        : [...prev, name];
                      setForm((f) => ({ ...f, operatorName: next.join(', ') }));
                      return next;
                    });
                  };

                  return (
                    <div
                      className="md:col-span-7 bg-slate-50 p-2.5 rounded-xl border border-slate-200 relative space-y-1.5"
                      onBlur={(e) => {
                        const root = e.currentTarget;
                        setTimeout(() => {
                          if (!root.contains(document.activeElement)) {
                            setIsOperatorDropdownOpen(false);
                          }
                        }, 150);
                      }}
                    >
                      <div className="flex items-center justify-between">
                        <label className="text-[11px] font-bold text-slate-800">
                          মেশিনম্যান / অপারেটর (একাধিক যোগ করা যাবে)
                        </label>
                        <span className="text-[9.5px] text-slate-500 font-medium">
                          {selectedOperators.length > 0
                            ? `${formatNumber(selectedOperators.length, lang, numFmt)} জন নির্বাচিত`
                            : 'বিলে দেখাবে না'}
                        </span>
                      </div>

                      {selectedOperators.length > 0 && (
                        <div className="flex flex-wrap gap-1">
                          {selectedOperators.map((op) => (
                            <span
                              key={op}
                              className="inline-flex items-center space-x-1 px-2 py-0.5 rounded-md bg-emerald-700 text-white text-[10.5px] font-bold"
                            >
                              <span>{op}</span>
                              <button
                                type="button"
                                onClick={() => toggleOperator(op)}
                                className="hover:text-rose-200 ml-0.5"
                                title="বাদ দিন"
                              >
                                <X className="w-3 h-3" />
                              </button>
                            </span>
                          ))}
                        </div>
                      )}

                      <div className="relative">
                        <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-2 pointer-events-none" />
                        <input
                          type="text"
                          autoComplete="off"
                          value={operatorSearch}
                          onChange={(e) => {
                            setOperatorSearch(e.target.value);
                            setIsOperatorDropdownOpen(true);
                          }}
                          onFocus={() => {
                            if (operatorSearch.trim().length > 0) {
                              setIsOperatorDropdownOpen(true);
                            }
                          }}
                          placeholder="মেশিনম্যানের নাম লিখে সার্চ করুন..."
                          className="w-full border rounded-lg pl-8 pr-2 py-1.5 text-xs font-semibold bg-white text-slate-900 border-slate-300 focus:ring-1 focus:ring-emerald-500"
                        />
                      </div>

                      {isOperatorDropdownOpen && trimmedOp.length > 0 && matchingOperators.length > 0 && (
                        <div className="absolute left-2.5 right-2.5 z-30 mt-1 bg-white border border-slate-200 rounded-xl shadow-2xl max-h-40 overflow-y-auto">
                          {matchingOperators.map((emp) => {
                            const isAdded = selectedOperators.includes(emp.name);
                            return (
                              <button
                                type="button"
                                key={emp.id}
                                onMouseDown={(e) => e.preventDefault()}
                                onClick={() => {
                                  toggleOperator(emp.name);
                                  setOperatorSearch('');
                                  setIsOperatorDropdownOpen(false);
                                }}
                                className={`w-full text-left px-3 py-1.5 hover:bg-emerald-50 border-b border-slate-100 last:border-b-0 flex items-center justify-between text-xs transition ${
                                  isAdded ? 'bg-emerald-50/70' : ''
                                }`}
                              >
                                <div>
                                  <span className="font-bold text-slate-900 block">{emp.name}</span>
                                  <span className="text-[10px] text-slate-500">{emp.designation}</span>
                                </div>
                                <span className={`text-[10px] font-bold ${isAdded ? 'text-rose-600' : 'text-emerald-700'}`}>
                                  {isAdded ? '✓ নির্বাচিত (বাদ দিন)' : '+ যোগ করুন'}
                                </span>
                              </button>
                            );
                          })}
                        </div>
                      )}

                      {trimmedOp.length === 0 && activeOperators.length > 0 && (
                        <div className="flex flex-wrap gap-1">
                          {activeOperators.slice(0, 6).map((emp) => {
                            const isAdded = selectedOperators.includes(emp.name);
                            return (
                              <button
                                type="button"
                                key={emp.id}
                                onClick={() => {
                                  toggleOperator(emp.name);
                                  setIsOperatorDropdownOpen(false);
                                }}
                                className={`px-2 py-0.5 rounded text-[10px] border transition ${
                                  isAdded
                                    ? 'bg-emerald-100 text-emerald-900 border-emerald-400 font-bold'
                                    : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-100'
                                }`}
                              >
                                {isAdded ? `✓ ${emp.name}` : `+ ${emp.name}`}
                              </button>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  );
                })()}
              </div>

              {/* Row 5: Notes & Footer in Single Compact Bar */}
              <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 pt-2 border-t border-slate-200">
                <input
                  type="text"
                  value={form.notes}
                  onChange={(e) => setForm({ ...form, notes: e.target.value })}
                  placeholder="মন্তব্য (ঐচ্ছিক — বিশেষ বিবরণ বা কাজের নোট)"
                  className="flex-1 border rounded-lg px-2.5 py-1.5 text-xs bg-white"
                />
                <div className="flex justify-end space-x-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => {
                      setIsModalOpen(false);
                      setSuccessMessage('');
                    }}
                    className="px-3.5 py-1.5 border rounded-lg text-xs font-bold text-slate-600 hover:bg-slate-100 transition"
                  >
                    বন্ধ করুন
                  </button>
                  <button
                    type="submit"
                    className="px-4 py-1.5 bg-emerald-700 hover:bg-emerald-800 text-white rounded-lg text-xs font-bold flex items-center space-x-1.5 shadow-xs transition"
                  >
                    <CheckCircle2 className="w-4 h-4" />
                    <span>{editingProd ? 'আপডেট করুন' : 'সেভ করুন (নতুন এন্ট্রি চালু)'}</span>
                  </button>
                </div>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Warning Dialog */}
      {warningMessage && (
        <div className="fixed inset-0 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-2 sm:p-4 z-50 overflow-y-auto">
          <div className="bg-white rounded-2xl max-w-sm w-full p-4 shadow-2xl border text-center space-y-2.5 my-auto max-h-[95vh] overflow-y-auto">
            <AlertCircle className="w-10 h-10 text-amber-500 mx-auto" />
            <h4 className="font-bold text-slate-900 text-sm">সতর্কতা</h4>
            <p className="text-xs text-slate-600 leading-relaxed">{warningMessage}</p>
            <button
              onClick={() => setWarningMessage('')}
              className="w-full py-2 bg-slate-800 text-white rounded-xl text-xs font-bold hover:bg-slate-900"
            >
              ঠিক আছে
            </button>
          </div>
        </div>
      )}

      {/* Delete Confirmation Modal */}
      <ConfirmModal
        isOpen={!!prodToDelete}
        title="প্রডাকশন রেকর্ড মুছে ফেলা"
        message="আপনি কি নিশ্চিত যে এই প্রডাকশন রেকর্ড মুছে ফেলতে চান? এটি মুছে দিলে উৎপাদন হিসাব থেকে বাদ পড়বে।"
        onConfirm={() => {
          if (prodToDelete) {
            deleteProduction(prodToDelete.id);
            setProdToDelete(null);
          }
        }}
        onCancel={() => setProdToDelete(null)}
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

