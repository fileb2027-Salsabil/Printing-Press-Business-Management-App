import React, { useState, useEffect } from 'react';
import { Employee, Language } from '../../types';
import { formatCurrency } from '../../utils/calculations';
import { UserMinus, AlertTriangle, Award, X, CheckCircle2 } from 'lucide-react';

interface EmployeeResignationModalProps {
  isOpen: boolean;
  employee: Employee | null;
  advanceBalance: number;
  employeeDueBalance: number;
  lang: Language;
  canOpenCertificate?: boolean;
  onConfirm: (payload: {
    resignationDate: string;
    resignationReason: string;
    resignationNotes: string;
    finalSettlementDone: boolean;
    openCertificateAfter: boolean;
  }) => void;
  onCancel: () => void;
}

const RESIGNATION_REASONS = [
  'স্বেচ্ছায় পদত্যাগ',
  'ব্যক্তিগত / পারিবারিক কারণ',
  'অন্যত্র ভালো সুযোগে যোগদান',
  'স্বাস্থ্যগত কারণ',
  'চুক্তির মেয়াদ শেষ',
  'প্রাতিষ্ঠানিক সিদ্ধান্ত',
  'অন্যান্য',
];

export const EmployeeResignationModal: React.FC<EmployeeResignationModalProps> = ({
  isOpen,
  employee,
  advanceBalance,
  employeeDueBalance,
  lang,
  canOpenCertificate = true,
  onConfirm,
  onCancel,
}) => {
  const today = new Date().toISOString().split('T')[0];
  const [resignationDate, setResignationDate] = useState(today);
  const [selectedReason, setSelectedReason] = useState(RESIGNATION_REASONS[0]);
  const [customReason, setCustomReason] = useState('');
  const [resignationNotes, setResignationNotes] = useState('');
  const [finalSettlementDone, setFinalSettlementDone] = useState(false);
  const [openCertificateAfter, setOpenCertificateAfter] = useState(false);

  useEffect(() => {
    if (isOpen && employee) {
      setResignationDate(employee.resignationDate || today);
      const existing = employee.resignationReason || '';
      if (existing && !RESIGNATION_REASONS.includes(existing)) {
        setSelectedReason('অন্যান্য');
        setCustomReason(existing);
      } else {
        setSelectedReason(existing || RESIGNATION_REASONS[0]);
        setCustomReason('');
      }
      setResignationNotes(employee.resignationNotes || '');
      setFinalSettlementDone(Boolean(employee.finalSettlementDone));
      setOpenCertificateAfter(false);
    }
  }, [isOpen, employee, today]);

  if (!isOpen || !employee) return null;

  const effectiveReason =
    selectedReason === 'অন্যান্য'
      ? (customReason.trim() || 'অন্যান্য')
      : selectedReason;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!resignationDate) return;
    onConfirm({
      resignationDate,
      resignationReason: effectiveReason,
      resignationNotes: resignationNotes.trim(),
      finalSettlementDone,
      openCertificateAfter: canOpenCertificate ? openCertificateAfter : false,
    });
  };

  return (
    <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-2 sm:p-4 z-50 overflow-y-auto">
      <div className="bg-white rounded-2xl max-w-2xl w-full p-4 sm:p-5 shadow-2xl border border-amber-200 my-auto max-h-[95vh] overflow-y-auto">
        <div className="flex items-start justify-between gap-2 pb-2.5 mb-3 border-b border-slate-200">
          <div className="flex items-center space-x-2.5">
            <div className="w-9 h-9 rounded-xl bg-amber-100 text-amber-700 flex items-center justify-center shrink-0">
              <UserMinus className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-sm sm:text-base font-bold text-slate-900">
                কর্মচারী অব্যাহতি / চাকরি ছেড়ে দেওয়া
              </h3>
              <p className="text-[11px] text-slate-500">
                {employee.name} ({employee.employeeId}) • {employee.designation}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onCancel}
            className="p-1 text-slate-400 hover:text-slate-600 rounded-lg"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Warning + Account Status Summary */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 mb-3">
          <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-200 text-center">
            <span className="block text-[10px] font-bold text-slate-500">যোগদানের তারিখ</span>
            <span className="text-xs font-bold text-slate-900">{employee.joiningDate || '-'}</span>
          </div>
          <div className="p-2.5 rounded-xl bg-purple-50 border border-purple-200 text-center">
            <span className="block text-[10px] font-bold text-purple-700">অবশিষ্ট অগ্রিম</span>
            <span className="text-xs font-black text-purple-900">
              {formatCurrency(advanceBalance, lang)}
            </span>
          </div>
          <div className="p-2.5 rounded-xl bg-blue-50 border border-blue-200 text-center">
            <span className="block text-[10px] font-bold text-blue-700">কোম্পানী থেকে পাওনা</span>
            <span className="text-xs font-black text-blue-900">
              {formatCurrency(employeeDueBalance, lang)}
            </span>
          </div>
        </div>

        <div className="p-2.5 rounded-xl bg-amber-50 border border-amber-200 text-[11px] text-amber-900 flex items-start space-x-2 mb-3">
          <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
          <p className="leading-snug">
            <strong>লক্ষ্য করুন:</strong> নিশ্চিত করার পর তিনি আর সচল কর্মচারী থাকবেন না। দৈনিক হাজিরা,
            সম্মিলিত হাজিরা, নতুন বেতন শিট তৈরি ও মেশিনম্যান তালিকা থেকে তাঁর নাম স্থগিত (বাদ) হয়ে যাবে।
            তবে তাঁর পূর্বের সকল হিসাব ও রেকর্ড নিরাপদে সংরক্ষিত থাকবে।
          </p>
        </div>

        <form onSubmit={handleSubmit} className="space-y-2.5">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <div>
              <label className="block text-[11px] font-semibold text-slate-700 mb-0.5">
                চাকরি ছাড়ার / শেষ কর্মদিবস *
              </label>
              <input
                type="date"
                required
                value={resignationDate}
                onChange={(e) => setResignationDate(e.target.value)}
                className="w-full border border-slate-300 rounded-lg px-2.5 py-1.5 text-xs font-semibold"
              />
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-slate-700 mb-0.5">
                চলে যাওয়ার কারণ *
              </label>
              <select
                value={selectedReason}
                onChange={(e) => setSelectedReason(e.target.value)}
                className="w-full border border-slate-300 rounded-lg px-2.5 py-1.5 text-xs bg-white font-semibold"
              >
                {RESIGNATION_REASONS.map((r) => (
                  <option key={r} value={r}>
                    {r}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {selectedReason === 'অন্যান্য' && (
            <div>
              <label className="block text-[11px] font-semibold text-slate-700 mb-0.5">
                অন্যান্য কারণ লিখুন
              </label>
              <input
                type="text"
                value={customReason}
                onChange={(e) => setCustomReason(e.target.value)}
                placeholder="কারণটি সংক্ষেপে লিখুন..."
                className="w-full border border-slate-300 rounded-lg px-2.5 py-1.5 text-xs"
              />
            </div>
          )}

          <div>
            <label className="block text-[11px] font-semibold text-slate-700 mb-0.5">
              অব্যাহতি / চূড়ান্ত হিসাবের মন্তব্য <span className="text-slate-400 font-normal">(ঐচ্ছিক)</span>
            </label>
            <input
              type="text"
              value={resignationNotes}
              onChange={(e) => setResignationNotes(e.target.value)}
              placeholder="যেমন: সকল বেতন ও অগ্রিম সমন্বয় করে বিদায় দেওয়া হলো..."
              className="w-full border border-slate-300 rounded-lg px-2.5 py-1.5 text-xs"
            />
          </div>

          <div className={`grid grid-cols-1 ${canOpenCertificate ? 'sm:grid-cols-2' : ''} gap-2 pt-1`}>
            <label className="flex items-start space-x-2 p-2.5 rounded-xl border border-slate-200 bg-slate-50 cursor-pointer hover:bg-slate-100 transition">
              <input
                type="checkbox"
                checked={finalSettlementDone}
                onChange={(e) => setFinalSettlementDone(e.target.checked)}
                className="mt-0.5 rounded border-slate-300 text-emerald-700 focus:ring-emerald-600"
              />
              <span className="text-[11px] leading-snug">
                <strong className="text-slate-800 block">চূড়ান্ত হিসাব সম্পন্ন হয়েছে</strong>
                <span className="text-slate-500">বেতন, অগ্রিম ও পাওনা যাচাই করা হয়েছে</span>
              </span>
            </label>

            {canOpenCertificate && (
              <label className="flex items-start space-x-2 p-2.5 rounded-xl border border-blue-200 bg-blue-50/70 cursor-pointer hover:bg-blue-50 transition">
                <input
                  type="checkbox"
                  checked={openCertificateAfter}
                  onChange={(e) => setOpenCertificateAfter(e.target.checked)}
                  className="mt-0.5 rounded border-blue-300 text-blue-700 focus:ring-blue-600"
                />
                <span className="text-[11px] leading-snug">
                  <strong className="text-blue-900 flex items-center space-x-1">
                    <Award className="w-3.5 h-3.5 text-blue-700" />
                    <span>অভিজ্ঞতার সার্টিফিকেট দিন (ঐচ্ছিক)</span>
                  </strong>
                  <span className="text-blue-700">চাইলে এখনই বাংলা/ইংরেজি সনদ তৈরি করুন</span>
                </span>
              </label>
            )}
          </div>

          <div className="flex items-center justify-end space-x-2 pt-2.5 border-t border-slate-200">
            <button
              type="button"
              onClick={onCancel}
              className="px-4 py-1.5 border border-slate-300 rounded-lg text-xs font-bold text-slate-600 hover:bg-slate-50"
            >
              বাতিল
            </button>
            <button
              type="submit"
              className="px-5 py-1.5 bg-amber-600 hover:bg-amber-700 text-white rounded-lg text-xs font-bold flex items-center space-x-1.5 shadow-xs"
            >
              <CheckCircle2 className="w-4 h-4" />
              <span>
                {canOpenCertificate && openCertificateAfter
                  ? 'অব্যাহতি নিশ্চিত ও সার্টিফিকেট খুলুন'
                  : 'অব্যাহতি নিশ্চিত করুন'}
              </span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
