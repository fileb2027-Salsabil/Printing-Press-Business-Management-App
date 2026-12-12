import React from 'react';
import { AlertTriangle, CheckCircle2, X } from 'lucide-react';
import { DuplicateMatchItem } from '../../utils/duplicateCheck';
import { formatDate } from '../../utils/calculations';

interface DuplicateConfirmModalProps {
  isOpen: boolean;
  title?: string;
  subtitle?: string;
  matches: DuplicateMatchItem[];
  onConfirm: () => void;
  onCancel: () => void;
}

export const DuplicateConfirmModal: React.FC<DuplicateConfirmModalProps> = ({
  isOpen,
  title = 'সতর্কতা: একই তারিখে একই নামে তথ্য রয়েছে!',
  subtitle = 'একই তারিখে একই নামে আগে থেকেই এন্ট্রি করা আছে। ভুলে ২য় বার এন্ট্রি হওয়া থেকে বাঁচতে নিচের তথ্য দেখে নিশ্চিত করুন আপনি কি পুনরায় এন্ট্রি করতে চান?',
  matches,
  onConfirm,
  onCancel,
}) => {
  if (!isOpen) return null;

  return (
    <div className="no-print fixed inset-0 z-[90] flex items-center justify-center p-3 sm:p-6 bg-slate-900/65 backdrop-blur-xs animate-in fade-in duration-150 overflow-y-auto">
      <div className="bg-white rounded-2xl max-w-lg w-full p-5 shadow-2xl border border-amber-300 space-y-4 my-auto max-h-[92vh] overflow-y-auto">
        <div className="flex items-start justify-between gap-2">
          <div className="flex items-center space-x-3">
            <div className="w-10 h-10 rounded-xl bg-amber-100 text-amber-700 flex items-center justify-center shrink-0">
              <AlertTriangle className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-sm sm:text-base font-bold text-slate-900">{title}</h3>
              <p className="text-[11px] font-semibold text-amber-700 mt-0.5">
                মোট {matches.length}টি মিল পাওয়া গেছে
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onCancel}
            className="text-slate-400 hover:text-slate-600 p-1 rounded-lg cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <p className="text-xs text-slate-600 leading-relaxed bg-amber-50/70 border border-amber-200 rounded-xl p-3">
          {subtitle}
        </p>

        <div className="border border-slate-200 rounded-xl overflow-hidden max-h-52 overflow-y-auto divide-y divide-slate-100 bg-slate-50/60">
          {matches.map((m, idx) => (
            <div
              key={m.id || idx}
              className="px-3 py-2 flex items-center justify-between gap-3 text-xs bg-white"
            >
              <div className="min-w-0">
                <div className="font-bold text-slate-800 truncate">{m.name}</div>
                <div className="text-[11px] text-slate-500 flex flex-wrap items-center gap-x-2">
                  {m.date && <span>তারিখ: {formatDate(m.date)}</span>}
                  {m.detail && <span>• {m.detail}</span>}
                </div>
              </div>
              {m.amountText && (
                <div className="font-bold text-amber-800 bg-amber-50 border border-amber-200 px-2 py-0.5 rounded-lg shrink-0 text-[11px]">
                  {m.amountText}
                </div>
              )}
            </div>
          ))}
        </div>

        <div className="flex flex-wrap justify-end gap-2 pt-2 border-t border-slate-100">
          <button
            type="button"
            onClick={onCancel}
            className="px-4 py-2 border border-slate-300 hover:bg-slate-50 text-slate-700 rounded-xl text-xs font-bold transition cursor-pointer"
          >
            না, বাতিল করুন
          </button>
          <button
            type="button"
            onClick={onConfirm}
            className="px-4 py-2 bg-amber-600 hover:bg-amber-700 text-white rounded-xl text-xs font-bold transition flex items-center space-x-1.5 shadow-xs cursor-pointer"
          >
            <CheckCircle2 className="w-3.5 h-3.5" />
            <span>হ্যাঁ, অনুমতি দিচ্ছি — এন্ট্রি করুন</span>
          </button>
        </div>
      </div>
    </div>
  );
};
