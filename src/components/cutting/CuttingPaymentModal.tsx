import React, { useState } from 'react';
import { useDatabase } from '../../context/DatabaseContext';
import { CuttingWorker } from '../../types';
import { formatCurrency } from '../../utils/calculations';
import { Wallet, X, Check, Calendar, CreditCard, FileText } from 'lucide-react';
import { SmartNumberInput } from '../common/SmartNumberInput';
import { DuplicateConfirmModal } from '../common/DuplicateConfirmModal';
import { DuplicateMatchItem, isSameNormalized } from '../../utils/duplicateCheck';

interface CuttingPaymentModalProps {
  isOpen: boolean;
  onClose: () => void;
  worker: CuttingWorker | null;
}

export const CuttingPaymentModal: React.FC<CuttingPaymentModalProps> = ({
  isOpen,
  onClose,
  worker,
}) => {
  const { db, addCuttingWorkerPayment, addCuttingWorkerDue, getCuttingWorkerLedger, isReadOnly } = useDatabase();
  const lang = db.settings.language;
  const today = new Date().toISOString().split('T')[0];

  const stats = worker ? getCuttingWorkerLedger(worker.id) : null;
  const suggestedAmount = stats && stats.balanceDue > 0 ? stats.balanceDue : 0;

  const [mode, setMode] = useState<'payment' | 'worker_due'>('payment');
  const [date, setDate] = useState(today);
  const [targetMonth, setTargetMonth] = useState(today.slice(0, 7));
  const [amount, setAmount] = useState<number | ''>(suggestedAmount || '');
  const [paymentMethod, setPaymentMethod] = useState('cash');
  const [notes, setNotes] = useState('');
  const [error, setError] = useState('');
  const [successMessage, setSuccessMessage] = useState('');
  const [duplicateMatches, setDuplicateMatches] = useState<DuplicateMatchItem[]>([]);
  const [pendingDuplicateAction, setPendingDuplicateAction] = useState<(() => void) | null>(null);

  if (!isOpen || !worker || isReadOnly) return null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (isReadOnly) return;
    setError('');

    const numAmount = typeof amount === 'number' ? amount : parseFloat(amount);
    if (!numAmount || numAmount <= 0) {
      setError('অনুগ্রহ করে সঠিক টাকার পরিমাণ দিন।');
      return;
    }

    const executeCreate = () => {
      if (mode === 'worker_due') {
        addCuttingWorkerDue({
          workerId: worker.id,
          workerName: worker.name,
          date,
          amount: numAmount,
          targetMonth,
          notes: notes.trim() || undefined,
        });
        setSuccessMessage(`কাটিংম্যানের পাওনা সফলভাবে যোগ হয়েছে (${formatCurrency(numAmount, lang)})!`);
      } else {
        addCuttingWorkerPayment({
          workerId: worker.id,
          workerName: worker.name,
          date,
          amount: numAmount,
          paymentMethod,
          notes: notes.trim() || undefined,
        });
        setSuccessMessage(`পেমেন্ট সফলভাবে সংরক্ষিত হয়েছে (${formatCurrency(numAmount, lang)})!`);
      }

      setAmount('');
      setNotes('');
    };

    const matches: DuplicateMatchItem[] =
      mode === 'worker_due'
        ? db.cuttingRecords
            .filter(
              (r) =>
                r.date === date &&
                r.recordType === 'worker_due' &&
                (r.cuttingWorkerId === worker.id || isSameNormalized(r.cuttingWorkerName, worker.name))
            )
            .map((r) => ({
              id: r.id,
              date: r.date,
              name: r.cuttingWorkerName,
              detail: 'কাটিংম্যান পাওনা এন্ট্রি',
              amountText: formatCurrency(r.totalCost, lang),
            }))
        : db.transactions
            .filter(
              (tx) =>
                tx.date === date &&
                tx.sourceType === 'cutting_payment' &&
                (tx.cuttingWorkerId === worker.id || isSameNormalized(tx.cuttingWorkerName, worker.name))
            )
            .map((tx) => ({
              id: tx.id,
              date: tx.date,
              name: tx.cuttingWorkerName || worker.name,
              detail: tx.description || 'কাটিংম্যান পেমেন্ট',
              amountText: formatCurrency(tx.amount, lang),
            }));

    if (matches.length > 0) {
      setDuplicateMatches(matches);
      setPendingDuplicateAction(() => executeCreate);
      return;
    }

    executeCreate();
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-2 sm:p-4 overflow-y-auto">
      <div className="bg-white rounded-2xl max-w-2xl w-full p-4 shadow-2xl border border-slate-200 space-y-3 my-auto max-h-[95vh] overflow-y-auto">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-slate-100 pb-2">
          <div className="flex items-center space-x-2">
            <div className={`w-8 h-8 rounded-xl flex items-center justify-center ${
              mode === 'worker_due' ? 'bg-blue-100 text-blue-800' : 'bg-emerald-100 text-emerald-800'
            }`}>
              <Wallet className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-slate-900">
                {mode === 'worker_due' ? 'কাটিংম্যান কোম্পানী থেকে পাবে' : 'কাটিংম্যানকে টাকা প্রদান'}
              </h3>
              <p className="text-[11px] text-slate-500 font-medium">{worker.name}</p>
            </div>
          </div>
          <div className="flex items-center space-x-3">
            {stats && (
              <div className="bg-slate-50 px-2.5 py-1 rounded-lg border border-slate-200 text-xs">
                <span className="text-slate-500 mr-1.5">বকেয়া:</span>
                <span className={`font-black ${stats.balanceDue > 0 ? 'text-rose-600' : 'text-emerald-700'}`}>
                  {formatCurrency(stats.balanceDue, lang)}
                </span>
              </div>
            )}
            <button
              onClick={onClose}
              className="p-1 text-slate-400 hover:text-slate-700 hover:bg-slate-100 rounded-full transition cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Mode Toggle */}
        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={() => {
              setMode('payment');
              setError('');
              setSuccessMessage('');
            }}
            className={`p-2 rounded-xl border text-left text-[11px] font-bold transition cursor-pointer ${
              mode === 'payment'
                ? 'bg-emerald-700 text-white border-emerald-700 shadow-xs'
                : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-emerald-50'
            }`}
          >
            <span className="block">টাকা প্রদান (বকেয়া পরিশোধ / অগ্রিম)</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setMode('worker_due');
              setAmount('');
              setError('');
              setSuccessMessage('');
            }}
            className={`p-2 rounded-xl border text-left text-[11px] font-bold transition cursor-pointer ${
              mode === 'worker_due'
                ? 'bg-blue-700 text-white border-blue-700 shadow-xs'
                : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-blue-50'
            }`}
          >
            <span className="block">কাটিংম্যান পাবে (পূর্বের / অতিরিক্ত পাওনা +)</span>
          </button>
        </div>

        {/* Form */}
        <form onSubmit={handleSubmit} className="space-y-3 text-xs">
          {error && (
            <div className="p-2 bg-rose-50 border border-rose-200 text-rose-700 rounded-lg font-semibold">
              {error}
            </div>
          )}

          {successMessage && (
            <div className="p-2 bg-emerald-50 border border-emerald-300 text-emerald-800 rounded-xl font-bold flex items-center space-x-2">
              <Check className="w-4 h-4 text-emerald-600 shrink-0" />
              <span>{successMessage}</span>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
            <div>
              <label className="block text-[11px] font-semibold text-slate-700 mb-1 flex items-center space-x-1">
                <Calendar className="w-3.5 h-3.5 text-slate-400" />
                <span>{mode === 'worker_due' ? 'পাওনার তারিখ *' : 'প্রদানের তারিখ *'}</span>
              </label>
              <input
                type="date"
                required
                value={date}
                onChange={(e) => setDate(e.target.value)}
                className="w-full border rounded-lg p-1.5 text-xs font-medium bg-white"
              />
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-slate-700 mb-1 flex items-center space-x-1">
                <Wallet className={`w-3.5 h-3.5 ${mode === 'worker_due' ? 'text-blue-600' : 'text-emerald-600'}`} />
                <span>{mode === 'worker_due' ? 'পাওনা টাকা (৳) *' : 'প্রদত্ত টাকা (৳) *'}</span>
              </label>
              <SmartNumberInput
                required
                min={0}
                clearableToEmpty
                placeholder="টাকার পরিমাণ"
                value={amount}
                onTextValueChange={(s) =>
                  setAmount(s === '' ? '' : Number.isFinite(parseFloat(s)) ? parseFloat(s) : '')
                }
                className={`w-full border-2 rounded-lg p-1.5 text-sm font-black text-slate-900 bg-white ${
                  mode === 'worker_due'
                    ? 'border-blue-500/40 focus:outline-blue-600'
                    : 'border-emerald-500/40 focus:outline-emerald-600'
                }`}
              />
            </div>

            {mode === 'payment' ? (
              <div>
                <label className="block text-[11px] font-semibold text-slate-700 mb-1 flex items-center space-x-1">
                  <CreditCard className="w-3.5 h-3.5 text-slate-400" />
                  <span>পেমেন্ট মাধ্যম *</span>
                </label>
                <select
                  value={paymentMethod}
                  onChange={(e) => setPaymentMethod(e.target.value)}
                  className="w-full border rounded-lg p-1.5 text-xs font-semibold text-slate-800 bg-white"
                >
                  <option value="cash">নগদ (Cash)</option>
                  <option value="bkash">বিকাশ (bKash)</option>
                  <option value="nagad">নগদ (Nagad)</option>
                  <option value="rocket">রকেট (Rocket)</option>
                  <option value="bank">ব্যাংক ট্রান্সফার</option>
                </select>
              </div>
            ) : (
              <div>
                <label className="block text-[11px] font-semibold text-blue-950 mb-1">
                  কোন মাসের পাওনা *
                </label>
                <div className="grid grid-cols-2 gap-1">
                  <select
                    value={parseInt((targetMonth || today.slice(0, 7)).split('-')[1] || '1', 10)}
                    onChange={(e) => {
                      const yr = (targetMonth || today.slice(0, 7)).split('-')[0] || String(new Date().getFullYear());
                      setTargetMonth(`${yr}-${String(parseInt(e.target.value, 10)).padStart(2, '0')}`);
                    }}
                    className="w-full border border-blue-300 rounded-lg p-1.5 text-[11px] font-bold text-slate-900 bg-white"
                  >
                    {[
                      'জানুয়ারি', 'ফেব্রুয়ারি', 'মার্চ', 'এপ্রিল', 'মে', 'জুন',
                      'জুলাই', 'আগস্ট', 'সেপ্টেম্বর', 'অক্টোবর', 'নভেম্বর', 'ডিসেম্বর',
                    ].map((mName, idx) => (
                      <option key={idx + 1} value={idx + 1}>
                        {mName}
                      </option>
                    ))}
                  </select>
                  <SmartNumberInput
                    integer
                    min={2000}
                    max={2100}
                    fallbackOnBlur={new Date().getFullYear()}
                    value={parseInt((targetMonth || today.slice(0, 7)).split('-')[0] || String(new Date().getFullYear()), 10)}
                    onValueChange={(yr) => {
                      if (yr >= 2000 && yr <= 2100) {
                        const mn = (targetMonth || today.slice(0, 7)).split('-')[1] || '01';
                        setTargetMonth(`${yr}-${mn}`);
                      }
                    }}
                    className="w-full border border-blue-300 rounded-lg p-1.5 text-xs font-bold text-center text-slate-900 bg-white"
                  />
                </div>
              </div>
            )}
          </div>

          {mode === 'worker_due' && (
            <div className="p-2 rounded-lg bg-blue-50 border border-blue-200 text-[11px] font-bold text-blue-900">
              নগদ ক্যাশ কমবে না; কাটিংম্যানের মোট পাওনা/বকেয়ার সাথে সরাসরি যোগ হবে।
            </div>
          )}

          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pt-2.5 border-t border-slate-100">
            <input
              type="text"
              placeholder={mode === 'worker_due' ? 'মন্তব্য: যেমন পূর্বের কাজের বকেয়া পাওনা' : 'মন্তব্য: যেমন সপ্তাহের কাটিং বিল পরিশোধ'}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              className="flex-1 border rounded-lg p-1.5 text-xs bg-white"
            />
            <div className="flex justify-end space-x-2 shrink-0">
              <button
                type="button"
                onClick={() => {
                  setSuccessMessage('');
                  onClose();
                }}
                className="px-3.5 py-1.5 border border-slate-300 rounded-lg font-bold text-slate-600 hover:bg-slate-50 transition cursor-pointer"
              >
                সম্পন্ন / বন্ধ করুন
              </button>
              <button
                type="submit"
                className={`px-4 py-1.5 text-white rounded-lg font-bold flex items-center space-x-1.5 shadow-xs transition cursor-pointer ${
                  mode === 'worker_due'
                    ? 'bg-blue-700 hover:bg-blue-800'
                    : 'bg-emerald-700 hover:bg-emerald-800'
                }`}
              >
                <Check className="w-4 h-4" />
                <span>{mode === 'worker_due' ? 'পাওনা সেভ করুন' : 'পরিশোধ সেভ করুন'}</span>
              </button>
            </div>
          </div>
        </form>
      </div>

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
