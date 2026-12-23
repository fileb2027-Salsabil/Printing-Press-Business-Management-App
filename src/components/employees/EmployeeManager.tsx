import React, { useState } from 'react';
import { useDatabase } from '../../context/DatabaseContext';
import { Employee, EmployeeAdvance } from '../../types';
import { formatCurrency, formatDate, sortEmployeesByDesignation, getMonthNameBengali } from '../../utils/calculations';
import { validateAndProcessImage } from '../../utils/imageUpload';
import { matchesAnyField } from '../../utils/bilingualSearch';
import { translations } from '../../utils/i18n';
import { PrintHeader, PrintSignatures, PrintAmountInWords, triggerPrint } from '../common/PrintHeader';
import { ConfirmModal } from '../common/ConfirmModal';
import { DuplicateConfirmModal } from '../common/DuplicateConfirmModal';
import { SmartNumberInput } from '../common/SmartNumberInput';
import { DuplicateMatchItem, isSameNormalized } from '../../utils/duplicateCheck';
import { SectorChartPanel, HorizontalBarList, DonutChartCard } from '../common/SectorCharts';
import {
  UserCheck,
  Plus,
  Search,
  Printer,
  Phone,
  MapPin,
  Calendar,
  Edit2,
  Trash2,
  Upload,
  ArrowLeft,
  Banknote,
  DollarSign,
  Clock,
  CheckCircle,
  CheckCircle2,
  CreditCard,
  X,
  Award,
  UserMinus,
  RotateCcw,
  Eye,
  EyeOff,
} from 'lucide-react';
import { PhoneLink } from '../common/PhoneLink';
import { EmployeeIdCardModal } from './EmployeeIdCardModal';
import { EmployeeResignationModal } from './EmployeeResignationModal';
import { ExperienceCertificateModal } from './ExperienceCertificateModal';

export const EmployeeManager: React.FC = () => {
  const {
    db,
    updateSettings,
    addEmployee,
    updateEmployee,
    deleteEmployee,
    addAdvance,
    updateAdvance,
    deleteAdvance,
    getEmployeeAdvanceBalance,
    getEmployeeDueBalance,
    isReadOnly,
    isMainAdmin,
    currentUserAccess,
    saasRegistry,
    activeBusinessId,
    setEmployeeCertificateVisibility,
    saveEmployeeCertificate,
  } = useDatabase();
  const isSuperAdmin =
    isMainAdmin ||
    (currentUserAccess?.status === 'approved' && currentUserAccess?.role === 'super_admin');
  const getCertificateVisible = (emp: Employee): boolean => {
    const regBizMap = saasRegistry.certificateAccess?.[activeBusinessId];
    if (regBizMap && typeof regBizMap[emp.id] === 'boolean') {
      return regBizMap[emp.id];
    }
    return Boolean(emp.certificateVisible);
  };
  const canViewEmployeeCertificate = (emp: Employee) =>
    isSuperAdmin || getCertificateVisible(emp);
  const lang = db.settings.language;
  const t = translations[lang];

  const today = new Date().toISOString().split('T')[0];
  const [search, setSearch] = useState('');
  const [selectedEmpId, setSelectedEmpId] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<'summary' | 'attendance' | 'advances' | 'payrolls'>('summary');

  // Modals
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingEmp, setEditingEmp] = useState<Employee | null>(null);
  const [isAdvanceModalOpen, setIsAdvanceModalOpen] = useState(false);
  const [editingAdvance, setEditingAdvance] = useState<EmployeeAdvance | null>(null);
  const [advanceSuccessMessage, setAdvanceSuccessMessage] = useState<string | null>(null);
  const [selectedAdvanceSlip, setSelectedAdvanceSlip] = useState<EmployeeAdvance | null>(null);
  const [selectedCardEmp, setSelectedCardEmp] = useState<Employee | null>(null);
  const [selectedCertEmp, setSelectedCertEmp] = useState<Employee | null>(null);
  const [empToResign, setEmpToResign] = useState<Employee | null>(null);
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'inactive'>('all');
  const [duplicateMatches, setDuplicateMatches] = useState<DuplicateMatchItem[]>([]);
  const [duplicateModalTitle, setDuplicateModalTitle] = useState<string | undefined>(undefined);
  const [duplicateModalSubtitle, setDuplicateModalSubtitle] = useState<string | undefined>(undefined);
  const [pendingDuplicateAction, setPendingDuplicateAction] = useState<(() => void) | null>(null);

  // Form states
  const [form, setForm] = useState({
    name: '',
    fatherName: '',
    employeeId: `EMP-00${db.employees.length + 1}`,
    photoUrl: '',
    designation: 'অফসেট মেশিন অপারেটর',
    phone: '',
    address: '',
    joiningDate: today,
    monthlyBasicSalary: 15000,
    standardMonthlyHours: db.settings.standardMonthlyWorkHours || 208,
    otRatePercent: 70,
    isActive: true,
    notes: '',
  });

  const [advanceForm, setAdvanceForm] = useState({
    entryType: 'advance' as 'advance' | 'employee_due',
    amount: 0,
    date: today,
    targetMonth: today.slice(0, 7),
    paymentMethod: 'cash',
    notes: '',
  });

  const selectedEmployee = db.employees.find((e) => e.id === selectedEmpId);
  const activeCertEmp: Employee | null = selectedCertEmp
    ? (() => {
        const liveEmp = db.employees.find((e) => e.id === selectedCertEmp.id) || selectedCertEmp;
        return {
          ...liveEmp,
          certificateVisible: getCertificateVisible(liveEmp),
        };
      })()
    : null;

  const handleOpenModal = (emp?: Employee) => {
    if (isReadOnly) return;
    if (emp) {
      setEditingEmp(emp);
      setForm({
        name: emp.name,
        fatherName: emp.fatherName || '',
        employeeId: emp.employeeId,
        photoUrl: emp.photoUrl || '',
        designation: emp.designation,
        phone: emp.phone,
        address: emp.address,
        joiningDate: emp.joiningDate,
        monthlyBasicSalary: emp.monthlyBasicSalary,
        standardMonthlyHours: emp.standardMonthlyHours || 208,
        otRatePercent: emp.otRatePercent || 70,
        isActive: emp.isActive,
        notes: emp.notes || '',
      });
    } else {
      setEditingEmp(null);
      setForm({
        name: '',
        fatherName: '',
        employeeId: `EMP-00${db.employees.length + 1}`,
        photoUrl: '',
        designation: 'অফসেট মেশিন অপারেটর',
        phone: '',
        address: '',
        joiningDate: today,
        monthlyBasicSalary: 15000,
        standardMonthlyHours: db.settings.standardMonthlyWorkHours || 208,
        otRatePercent: 70,
        isActive: true,
        notes: '',
      });
    }
    setIsModalOpen(true);
  };

  const [empToDelete, setEmpToDelete] = useState<Employee | null>(null);
  const [advanceToDelete, setAdvanceToDelete] = useState<EmployeeAdvance | null>(null);
  const [photoUploadError, setPhotoUploadError] = useState('');

  const handlePhotoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      setPhotoUploadError('');
      const res = await validateAndProcessImage(file);
      setForm((prev) => ({ ...prev, photoUrl: res.dataUrl }));
    } catch (err: any) {
      setPhotoUploadError(err.message || 'ছবি আপলোড ব্যর্থ হয়েছে');
    }
  };

  const handleDelete = (emp: Employee) => {
    if (isReadOnly) return;
    setEmpToDelete(emp);
  };

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    if (isReadOnly) return;
    if (!form.name.trim()) return;

    if (editingEmp) {
      updateEmployee(editingEmp.id, form);
      setIsModalOpen(false);
    } else {
      const executeCreateEmp = () => {
        addEmployee(form);
        setIsModalOpen(false);
      };

      const matches: DuplicateMatchItem[] = db.employees
        .filter((emp) => isSameNormalized(emp.name, form.name))
        .map((emp) => ({
          id: emp.id,
          date: emp.joiningDate,
          name: `${emp.name} (${emp.employeeId})`,
          detail: `${emp.designation}${emp.phone ? ` • ${emp.phone}` : ''}`,
          amountText: formatCurrency(emp.monthlyBasicSalary, lang),
        }));

      if (matches.length > 0) {
        setDuplicateModalTitle('সতর্কতা: একই নামে কর্মচারী রয়েছে!');
        setDuplicateModalSubtitle(
          `"${form.name.trim()}" নামে আগে থেকেই কর্মচারী তালিকাভুক্ত আছেন। আপনি কি নিশ্চিতভাবে আবার যোগ করতে চান?`
        );
        setDuplicateMatches(matches);
        setPendingDuplicateAction(() => executeCreateEmp);
        return;
      }

      executeCreateEmp();
    }
  };

  const handleOpenNewAdvance = () => {
    if (isReadOnly) return;
    setEditingAdvance(null);
    setAdvanceSuccessMessage(null);
    setAdvanceForm({
      entryType: 'advance',
      amount: 0,
      date: today,
      targetMonth: today.slice(0, 7),
      paymentMethod: 'cash',
      notes: '',
    });
    setIsAdvanceModalOpen(true);
  };

  const handleOpenEditAdvance = (adv: EmployeeAdvance) => {
    if (isReadOnly) return;
    setEditingAdvance(adv);
    setAdvanceSuccessMessage(null);
    setAdvanceForm({
      entryType: adv.entryType === 'employee_due' ? 'employee_due' : 'advance',
      amount: adv.amount,
      date: adv.date,
      targetMonth: adv.targetMonth || adv.date.slice(0, 7) || today.slice(0, 7),
      paymentMethod: adv.paymentMethod === 'receivable' ? 'cash' : (adv.paymentMethod || 'cash'),
      notes: adv.notes || '',
    });
    setIsAdvanceModalOpen(true);
  };

  const handleSaveAdvance = (e: React.FormEvent, stayOpen = false) => {
    e.preventDefault();
    if (isReadOnly) return;
    if (!selectedEmployee || advanceForm.amount <= 0) return;
    const roundedAmt = Math.round(advanceForm.amount);
    const isEmpDue = advanceForm.entryType === 'employee_due';

    if (editingAdvance) {
      updateAdvance(editingAdvance.id, {
        entryType: advanceForm.entryType,
        targetMonth: isEmpDue ? advanceForm.targetMonth : undefined,
        amount: roundedAmt,
        date: advanceForm.date,
        paymentMethod: isEmpDue ? 'receivable' : advanceForm.paymentMethod,
        notes: advanceForm.notes,
      });
      setIsAdvanceModalOpen(false);
      setEditingAdvance(null);
      setAdvanceSuccessMessage(null);
      return;
    }

    const executeCreateAdvance = () => {
      addAdvance({
        employeeId: selectedEmployee.id,
        employeeName: selectedEmployee.name,
        entryType: advanceForm.entryType,
        targetMonth: isEmpDue ? advanceForm.targetMonth : undefined,
        amount: roundedAmt,
        date: advanceForm.date,
        paymentMethod: isEmpDue ? 'receivable' : advanceForm.paymentMethod,
        notes: advanceForm.notes,
      });

      if (stayOpen) {
        const mLabel = advanceForm.targetMonth ? ` (${getMonthNameBengali(advanceForm.targetMonth)})` : '';
        setAdvanceSuccessMessage(
          isEmpDue
            ? `✓ "${selectedEmployee.name}" কোম্পানী থেকে পাবে ৳${roundedAmt}${mLabel} হিসেবে যুক্ত হয়েছে (বেতনে যোগ হবে)।`
            : `✓ "${selectedEmployee.name}" এর জন্য ৳${roundedAmt} অগ্রিম সফলভাবে জমা হয়েছে! আরও এন্ট্রি করতে পারেন।`
        );
        setAdvanceForm((prev) => ({
          ...prev,
          amount: 0,
          notes: '',
        }));
      } else {
        setIsAdvanceModalOpen(false);
        setAdvanceSuccessMessage(null);
      }
    };

    const matches: DuplicateMatchItem[] = db.advances
      .filter(
        (adv) =>
          adv.date === advanceForm.date &&
          (adv.employeeId === selectedEmployee.id ||
            isSameNormalized(adv.employeeName, selectedEmployee.name))
      )
      .map((adv) => ({
        id: adv.id,
        date: adv.date,
        name: adv.employeeName,
        detail: adv.entryType === 'employee_due' ? 'কোম্পানী থেকে পাওনা' : 'অগ্রিম প্রদান',
        amountText: formatCurrency(adv.amount, lang),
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

  const handleConfirmResignation = (payload: {
    resignationDate: string;
    resignationReason: string;
    resignationNotes: string;
    finalSettlementDone: boolean;
    openCertificateAfter: boolean;
  }) => {
    if (!empToResign || isReadOnly) return;
    const targetEmp = empToResign;
    const updatedEmp: Employee = {
      ...targetEmp,
      isActive: false,
      resignationDate: payload.resignationDate,
      resignationReason: payload.resignationReason,
      resignationNotes: payload.resignationNotes,
      finalSettlementDone: payload.finalSettlementDone,
    };
    updateEmployee(targetEmp.id, {
      isActive: false,
      resignationDate: payload.resignationDate,
      resignationReason: payload.resignationReason,
      resignationNotes: payload.resignationNotes,
      finalSettlementDone: payload.finalSettlementDone,
    });
    setEmpToResign(null);
    if (payload.openCertificateAfter && canViewEmployeeCertificate(updatedEmp)) {
      setSelectedCertEmp(updatedEmp);
    }
  };

  const handleReactivateEmployee = (emp: Employee) => {
    if (isReadOnly) return;
    updateEmployee(emp.id, {
      isActive: true,
    });
  };

  const handleSaveCertificateData = (employeeId: string, certData: any) => {
    if (isReadOnly) return;
    void saveEmployeeCertificate(employeeId, certData);
    setSelectedCertEmp((prev) =>
      prev && prev.id === employeeId ? { ...prev, experienceCertificate: certData } : prev
    );
  };

  const handleToggleCertificateVisibility = (employeeId: string, nextVisible: boolean) => {
    if (!isSuperAdmin || isReadOnly) return;
    void setEmployeeCertificateVisibility(employeeId, nextVisible);
    setSelectedCertEmp((prev) =>
      prev && prev.id === employeeId ? { ...prev, certificateVisible: nextVisible } : prev
    );
  };

  const handleUpdateSettingsSeal = (sealDataUrl: string) => {
    if (isReadOnly) return;
    updateSettings({
      ...db.settings,
      ownerSealUrl: sealDataUrl,
    });
  };

  const filteredEmployees = sortEmployeesByDesignation(
    db.employees.filter((e) => {
      const matchSearch = matchesAnyField([e.name, e.employeeId, e.designation, e.phone], search);
      if (!matchSearch) return false;
      if (statusFilter === 'active') return e.isActive;
      if (statusFilter === 'inactive') return !e.isActive;
      return true;
    })
  );

  // If viewing employee advance slip
  if (selectedAdvanceSlip && selectedEmployee) {
    const totalAdvDue = getEmployeeAdvanceBalance(selectedEmployee.id);
    return (
      <div className="space-y-6">
        <div className="no-print flex items-center justify-between">
          <button
            onClick={() => setSelectedAdvanceSlip(null)}
            className="flex items-center space-x-2 text-xs font-bold text-slate-600 hover:text-slate-900 bg-white border border-slate-300 px-3 py-2 rounded-lg"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>প্রোফাইলে ফিরে যান</span>
          </button>

          <button
            onClick={() => triggerPrint()}
            className="px-4 py-2 bg-emerald-700 hover:bg-emerald-800 text-white rounded-lg text-xs font-bold flex items-center space-x-1.5 shadow-xs"
          >
            <Printer className="w-4 h-4" />
            <span>অগ্রিম স্লিপ প্রিন্ট করুন</span>
          </button>
        </div>

        {/* Printable Advance Container */}
        <div className="bg-white rounded-2xl border border-slate-200 p-8 shadow-xs max-w-2xl mx-auto print-container">
          <PrintHeader
            title="কর্মচারীর অগ্রিম স্লিপ (EMPLOYEE ADVANCE SLIP)"
            documentNo={`ADV-${selectedAdvanceSlip.id.slice(-6)}`}
            date={selectedAdvanceSlip.date}
          />

          <div className="my-6 space-y-4 text-xs text-slate-800 border p-5 rounded-xl bg-slate-50/50">
            <div className="flex justify-between border-b pb-2">
              <span className="text-slate-500 font-semibold">কর্মচারীর নাম:</span>
              <span className="font-bold text-slate-900 text-sm">{selectedEmployee.name}</span>
            </div>
            <div className="flex justify-between border-b pb-2">
              <span className="text-slate-500 font-semibold">আইডি ও পদবি:</span>
              <span className="font-semibold">{selectedEmployee.employeeId} — {selectedEmployee.designation}</span>
            </div>
            <div className="flex justify-between border-b pb-2">
              <span className="text-slate-500 font-semibold">তারিখ:</span>
              <span className="font-bold">{formatDate(selectedAdvanceSlip.date, lang)}</span>
            </div>
            {selectedAdvanceSlip.entryType === 'employee_due' &&
              (selectedAdvanceSlip.targetMonth || selectedAdvanceSlip.originPayrollMonth) && (
                <div className="flex justify-between border-b pb-2">
                  <span className="text-slate-500 font-semibold">কোন মাসের পাওনা:</span>
                  <span className="font-bold text-blue-800">
                    {getMonthNameBengali(selectedAdvanceSlip.targetMonth || selectedAdvanceSlip.originPayrollMonth || '')}
                  </span>
                </div>
              )}
            <div className="flex justify-between border-b pb-2">
              <span className="text-slate-500 font-semibold">পেমেন্ট মাধ্যম / ধরন:</span>
              <span className="font-bold uppercase">
                {selectedAdvanceSlip.entryType === 'employee_due'
                  ? 'কোম্পানী থেকে পাওনা (+)'
                  : selectedAdvanceSlip.paymentMethod}
              </span>
            </div>
            <div className="flex justify-between border-b pb-2">
              <span className="text-slate-500 font-semibold">অগ্রিম টাকার পরিমাণ:</span>
              <span className="text-base font-black text-purple-800">
                {formatCurrency(selectedAdvanceSlip.amount, lang)}
              </span>
            </div>
            <div className="flex justify-between border-b pb-2">
              <span className="text-slate-500 font-semibold">মোট অবশিষ্ট অগ্রিম:</span>
              <span className="font-bold text-amber-700">
                {formatCurrency(totalAdvDue, lang)}
              </span>
            </div>
            {selectedAdvanceSlip.notes && (
              <div className="flex justify-between pt-1">
                <span className="text-slate-500 font-semibold">বিবরণ / কারণ:</span>
                <span className="font-medium text-slate-700">{selectedAdvanceSlip.notes}</span>
              </div>
            )}
          </div>

          <PrintAmountInWords amount={selectedAdvanceSlip.amount} lang={lang} />

          <PrintSignatures />
        </div>
      </div>
    );
  }

  // If viewing single employee detailed profile
  if (selectedEmployee) {
    const advanceBalance = getEmployeeAdvanceBalance(selectedEmployee.id);
    const employeeDueBalance = getEmployeeDueBalance(selectedEmployee.id);
    const empAttendance = db.attendance.filter((a) => a.employeeId === selectedEmployee.id);
    const empAdvances = db.advances.filter((a) => a.employeeId === selectedEmployee.id);
    const empPayrolls = db.payrolls.filter((p) => p.employeeId === selectedEmployee.id);

    return (
      <div className="space-y-6">
        <div className="no-print flex items-center justify-between">
          <button
            onClick={() => setSelectedEmpId(null)}
            className="flex items-center space-x-2 text-xs font-bold text-slate-600 hover:text-slate-900 bg-white border border-slate-300 px-3 py-2 rounded-lg"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>কর্মচারী তালিকায় ফিরে যান</span>
          </button>

          <div className="flex flex-wrap gap-2">
            <button
              onClick={() => setSelectedCardEmp(selectedEmployee)}
              className="px-3.5 py-2 bg-emerald-700 hover:bg-emerald-800 text-white rounded-lg text-xs font-bold flex items-center space-x-1.5 shadow-xs"
              title="ডিজিটাল আইডি কার্ড তৈরি ও প্রিন্ট করুন"
            >
              <CreditCard className="w-4 h-4" />
              <span>আইডি কার্ড তৈরি</span>
            </button>
            {canViewEmployeeCertificate(selectedEmployee) && (
              <button
                onClick={() => setSelectedCertEmp(selectedEmployee)}
                className="px-3.5 py-2 bg-sky-700 hover:bg-sky-800 text-white rounded-lg text-xs font-bold flex items-center space-x-1.5 shadow-xs"
                title="বাংলা ও ইংরেজি অভিজ্ঞতার সার্টিফিকেট তৈরি ও প্রিন্ট করুন"
              >
                <Award className="w-4 h-4" />
                <span>অভিজ্ঞতার সার্টিফিকেট</span>
              </button>
            )}
            {isSuperAdmin && !isReadOnly && (() => {
              const isCertVis = getCertificateVisible(selectedEmployee);
              return (
                <button
                  type="button"
                  onClick={() =>
                    handleToggleCertificateVisibility(selectedEmployee.id, !isCertVis)
                  }
                  className={`px-3 py-2 rounded-lg text-xs font-bold flex items-center space-x-1.5 border shadow-xs transition cursor-pointer ${
                    isCertVis
                      ? 'bg-emerald-50 border-emerald-400 text-emerald-800 hover:bg-emerald-100'
                      : 'bg-amber-50 border-amber-300 text-amber-800 hover:bg-amber-100'
                  }`}
                  title={
                    isCertVis
                      ? 'ম্যানেজমেন্ট ও মালিক এখন এই কর্মচারীর সার্টিফিকেট দেখতে পারবেন (লুকাতে ক্লিক করুন)'
                      : 'শুধু সুপার অ্যাডমিন দেখতে পাচ্ছেন (অন্যদের জন্য দৃশ্যমান করতে ক্লিক করুন)'
                  }
                >
                  {isCertVis ? (
                    <Eye className="w-4 h-4" />
                  ) : (
                    <EyeOff className="w-4 h-4" />
                  )}
                  <span>
                    {isCertVis ? 'সার্টিফিকেট দৃশ্যমান' : 'সার্টিফিকেট লুকানো'}
                  </span>
                </button>
              );
            })()}
            {!isReadOnly && selectedEmployee.isActive && (
              <button
                onClick={() => setEmpToResign(selectedEmployee)}
                className="px-3 py-2 bg-amber-600 hover:bg-amber-700 text-white rounded-lg text-xs font-bold flex items-center space-x-1.5 shadow-xs"
                title="চাকরি ছেড়ে দিলে অব্যাহতি দিন (হাজিরা ও সক্রিয় হিসাব স্থগিত হবে)"
              >
                <UserMinus className="w-4 h-4" />
                <span>অব্যাহতি / বিদায়</span>
              </button>
            )}
            {!isReadOnly && !selectedEmployee.isActive && (
              <button
                onClick={() => handleReactivateEmployee(selectedEmployee)}
                className="px-3 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-xs font-bold flex items-center space-x-1.5 shadow-xs"
              >
                <RotateCcw className="w-4 h-4" />
                <span>পুনরায় সচল করুন</span>
              </button>
            )}
            {!isReadOnly && (
              <button
                onClick={handleOpenNewAdvance}
                className="px-3.5 py-2 bg-purple-700 hover:bg-purple-800 text-white rounded-lg text-xs font-bold flex items-center space-x-1.5 shadow-xs"
              >
                <Banknote className="w-4 h-4" />
                <span>অগ্রিম প্রদান করুন</span>
              </button>
            )}
            <button
              onClick={() => triggerPrint()}
              className="px-3 py-2 bg-slate-800 hover:bg-slate-900 text-white rounded-lg text-xs font-bold flex items-center space-x-1.5"
            >
              <Printer className="w-4 h-4" />
              <span>প্রিন্ট প্রোফাইল</span>
            </button>
          </div>
        </div>

        {!selectedEmployee.isActive && (
          <div className="no-print p-3.5 rounded-2xl bg-amber-50 border border-amber-200 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs text-amber-950">
            <div className="space-y-0.5">
              <p className="font-bold flex items-center space-x-1.5">
                <UserMinus className="w-4 h-4 text-amber-700" />
                <span>এই কর্মচারী অব্যাহতিপ্রাপ্ত / নিষ্ক্রিয় (হাজিরা ও সচল হিসাব স্থগিত)</span>
              </p>
              <p className="text-[11px] text-amber-800">
                {selectedEmployee.resignationDate ? `শেষ কর্মদিবস: ${formatDate(selectedEmployee.resignationDate, lang)}` : 'বিদায়ের তারিখ উল্লেখ নেই'}
                {selectedEmployee.resignationReason ? ` • কারণ: ${selectedEmployee.resignationReason}` : ''}
                {selectedEmployee.finalSettlementDone ? ' • চূড়ান্ত হিসাব সম্পন্ন' : ''}
                {selectedEmployee.resignationNotes ? ` • মন্তব্য: ${selectedEmployee.resignationNotes}` : ''}
              </p>
            </div>
            {canViewEmployeeCertificate(selectedEmployee) && (
              <button
                type="button"
                onClick={() => setSelectedCertEmp(selectedEmployee)}
                className="px-3 py-1.5 bg-sky-700 hover:bg-sky-800 text-white rounded-lg text-[11px] font-bold flex items-center space-x-1 shrink-0"
              >
                <Award className="w-3.5 h-3.5" />
                <span>{selectedEmployee.experienceCertificate ? 'সার্টিফিকেট দেখুন / এডিট' : 'সার্টিফিকেট দিন (ঐচ্ছিক)'}</span>
              </button>
            )}
          </div>
        )}

        <div className="print-only">
          <PrintHeader
            title="কর্মচারীর প্রোফাইল ও বিবরণী"
            subtitle={`${selectedEmployee.name} | ${selectedEmployee.designation} (${selectedEmployee.employeeId})`}
          />
        </div>

        {/* Profile Card Header */}
        <div className="bg-white p-6 rounded-2xl border border-slate-200 shadow-xs flex flex-col md:flex-row justify-between items-start md:items-center gap-4">
          <div className="flex items-center space-x-4">
            {selectedEmployee.photoUrl ? (
              <img
                src={selectedEmployee.photoUrl}
                alt={selectedEmployee.name}
                className="w-20 h-20 rounded-2xl object-cover border-2 border-emerald-500 shadow-xs"
              />
            ) : (
              <div className="w-20 h-20 rounded-2xl bg-emerald-100 text-emerald-800 flex items-center justify-center font-bold text-2xl">
                {selectedEmployee.name.slice(0, 1)}
              </div>
            )}
            <div>
              <div className="flex items-center space-x-2">
                <h2 className="text-xl font-bold text-slate-900">{selectedEmployee.name}</h2>
                <span className="font-mono text-xs bg-slate-100 px-2 py-0.5 rounded font-bold text-slate-700">
                  {selectedEmployee.employeeId}
                </span>
              </div>
              <p className="text-xs font-semibold text-emerald-700 mt-0.5">{selectedEmployee.designation}</p>
              <div className="flex flex-wrap items-center gap-3 text-xs text-slate-600 mt-2">
                {selectedEmployee.fatherName && (
                  <span className="flex items-center space-x-1">
                    <span className="text-slate-400">পিতা:</span>
                    <span className="font-semibold text-slate-800">{selectedEmployee.fatherName}</span>
                  </span>
                )}
                <PhoneLink phone={selectedEmployee.phone} showWhatsApp={true} />
                <span className="flex items-center space-x-1">
                  <MapPin className="w-3.5 h-3.5 text-slate-400" />
                  <span>{selectedEmployee.address}</span>
                </span>
                <span className="flex items-center space-x-1">
                  <Calendar className="w-3.5 h-3.5 text-slate-400" />
                  <span>যোগদান: {selectedEmployee.joiningDate}</span>
                </span>
              </div>
            </div>
          </div>

          <div className="bg-slate-50 border border-slate-200 p-4 rounded-xl text-right space-y-1">
            <span className="text-[10px] uppercase font-bold text-slate-400">মাসিক মূল বেতন</span>
            <div className="text-xl font-black text-slate-900">
              {formatCurrency(selectedEmployee.monthlyBasicSalary, lang)}
            </div>
            <div className="text-[11px] text-purple-700 font-bold">
              অবশিষ্ট অগ্রিম: {formatCurrency(advanceBalance, lang)}
            </div>
            {employeeDueBalance > 0 && (
              <div className="text-[11px] text-blue-700 font-bold">
                কোম্পানী থেকে পাওনা: {formatCurrency(employeeDueBalance, lang)}
              </div>
            )}
          </div>
        </div>

        {/* Tab Navigation */}
        <div className="no-print border-b border-slate-200 flex space-x-2">
          {[
            { id: 'summary', label: 'সারসংক্ষেপ' },
            { id: 'attendance', label: `হাজিরা (${empAttendance.length})` },
            { id: 'advances', label: `অগ্রিম রেজিস্টার (${empAdvances.length})` },
            { id: 'payrolls', label: `বেতন শিট (${empPayrolls.length})` },
          ].map((tab) => (
            <button
              key={tab.id}
              onClick={() => setActiveTab(tab.id as any)}
              className={`px-4 py-2 text-xs font-bold rounded-lg transition ${
                activeTab === tab.id
                  ? 'bg-emerald-700 text-white shadow-xs'
                  : 'text-slate-600 hover:bg-slate-100'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {/* Tab: Advances */}
        {activeTab === 'advances' && (
          <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden shadow-xs">
            <div className="p-4 bg-slate-50 border-b flex justify-between items-center">
              <h3 className="text-sm font-bold text-slate-800">কর্মচারীর অগ্রিম হিসাব রেজিস্টার</h3>
              {!isReadOnly && (
                <button
                  onClick={handleOpenNewAdvance}
                  className="px-3 py-1.5 bg-purple-700 text-white rounded text-xs font-bold"
                >
                  + অগ্রিম প্রদান
                </button>
              )}
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-[11px] sm:text-xs text-left">
                <thead className="bg-slate-100 text-slate-700 font-bold border-b">
                  <tr>
                    <th className="px-2 py-2.5">তারিখ</th>
                    <th className="px-2 py-2.5">পেমেন্ট মাধ্যম</th>
                    <th className="px-2 py-2.5">মন্তব্য</th>
                    <th className="px-2 py-2.5 text-center">কর্তনের অবস্থা</th>
                    <th className="px-2 py-2.5 text-right">টাকার পরিমাণ (৳)</th>
                    <th className="px-2 py-2.5 text-center">অ্যাকশন</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {empAdvances.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="p-6 text-center text-slate-400">
                        কোনো অগ্রিম প্রদান করা হয়নি।
                      </td>
                    </tr>
                  ) : (
                    empAdvances.map((adv) => {
                      const isEmpDue = adv.entryType === 'employee_due';
                      return (
                      <tr key={adv.id} className="hover:bg-slate-50">
                        <td className="px-2 py-2.5 whitespace-nowrap">{formatDate(adv.date, lang)}</td>
                        <td className="px-2 py-2.5 uppercase text-[10px] font-bold text-slate-600">
                          {isEmpDue ? (
                            <div className="space-y-0.5">
                              <span className="px-1.5 py-0.5 rounded bg-blue-50 text-blue-800 border border-blue-200 inline-block">
                                কোম্পানী থেকে পাবে (+)
                              </span>
                              {(adv.targetMonth || adv.originPayrollMonth) && (
                                <span className="block text-[10px] font-semibold text-blue-700 normal-case">
                                  মাস: {getMonthNameBengali(adv.targetMonth || adv.originPayrollMonth || '')}
                                </span>
                              )}
                            </div>
                          ) : (
                            adv.paymentMethod
                          )}
                        </td>
                        <td className="px-2 py-2.5 text-slate-600">{adv.notes || '-'}</td>
                        <td className="px-2 py-2.5 text-center">
                          <span
                            className={`inline-block px-2 py-0.5 rounded text-[10px] font-bold ${
                              adv.isDeducted
                                ? 'bg-emerald-100 text-emerald-800'
                                : adv.deductedAmount && adv.deductedAmount > 0
                                ? 'bg-blue-100 text-blue-800'
                                : 'bg-amber-100 text-amber-800'
                            }`}
                          >
                            {adv.isDeducted
                              ? isEmpDue
                                ? 'বেতনে যোগ হয়েছে'
                                : 'বেতন থেকে সমন্বিত'
                              : adv.deductedAmount && adv.deductedAmount > 0
                              ? `আংশিক সমন্বয় (বাকি ${formatCurrency(adv.amount - adv.deductedAmount, lang)})`
                              : 'সম্পূর্ণ বকেয়া'}
                          </span>
                        </td>
                        <td className={`px-2 py-2.5 text-right font-bold whitespace-nowrap ${isEmpDue ? 'text-blue-700' : 'text-purple-700'}`}>
                          {isEmpDue ? '+' : ''}{formatCurrency(adv.amount, lang)}
                        </td>
                        <td className="px-2 py-2.5 text-center">
                          <div className="flex items-center justify-center space-x-1">
                            <button
                              onClick={() => setSelectedAdvanceSlip(adv)}
                              className="px-2 py-1 bg-purple-50 hover:bg-purple-100 text-purple-700 rounded text-[10px] font-bold flex items-center space-x-1"
                              title="অগ্রিম স্লিপ প্রিন্ট করুন"
                            >
                              <Printer className="w-3 h-3" />
                              <span>স্লিপ</span>
                            </button>
                            {!isReadOnly && (
                              <>
                                <button
                                  onClick={() => handleOpenEditAdvance(adv)}
                                  className="p-1 text-slate-500 hover:text-indigo-700 hover:bg-indigo-50 rounded"
                                  title="সংশোধন (Edit)"
                                >
                                  <Edit2 className="w-3.5 h-3.5" />
                                </button>
                                <button
                                  onClick={() => setAdvanceToDelete(adv)}
                                  className="p-1 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded"
                                  title="অগ্রিম রেকর্ড মুছুন"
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
                <tfoot className="bg-slate-100 font-bold border-t">
                  <tr>
                    <td colSpan={4} className="px-2 py-2.5 text-right">মোট অবশিষ্ট অগ্রিম:</td>
                    <td className="px-2 py-2.5 text-right text-purple-800 font-black whitespace-nowrap">
                      {formatCurrency(advanceBalance, lang)}
                    </td>
                    <td></td>
                  </tr>
                  {employeeDueBalance > 0 && (
                    <tr className="bg-blue-50/70">
                      <td colSpan={4} className="px-2 py-2 text-right text-blue-900">কোম্পানী থেকে কর্মচারীর পাওনা:</td>
                      <td className="px-2 py-2 text-right text-blue-800 font-black whitespace-nowrap">
                        +{formatCurrency(employeeDueBalance, lang)}
                      </td>
                      <td></td>
                    </tr>
                  )}
                </tfoot>
              </table>
            </div>
          </div>
        )}

        {/* Tab: Attendance */}
        {activeTab === 'attendance' && (
          <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden shadow-xs">
            <div className="p-4 bg-slate-50 border-b">
              <h3 className="text-sm font-bold text-slate-800">হাজিরা ইতিহাস</h3>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-[11px] sm:text-xs text-left">
                <thead className="bg-slate-100 text-slate-700 font-bold border-b">
                  <tr>
                    <th className="px-2 py-2.5">তারিখ</th>
                    <th className="px-2 py-2.5 text-center">স্ট্যাটাস</th>
                    <th className="px-2 py-2.5 text-center">ওভারটাইম ঘণ্টা</th>
                    <th className="px-2 py-2.5">মন্তব্য</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {empAttendance.length === 0 ? (
                    <tr>
                      <td colSpan={4} className="p-6 text-center text-slate-400">
                        হাজিরা রেকর্ড নেই।
                      </td>
                    </tr>
                  ) : (
                    empAttendance.map((a) => (
                      <tr key={a.id} className="hover:bg-slate-50">
                        <td className="px-2 py-2.5 whitespace-nowrap">{formatDate(a.date, lang)}</td>
                        <td className="px-2 py-2.5 text-center font-bold">
                          <span
                            className={`px-2 py-0.5 rounded text-[10px] ${
                              a.status === 'present'
                                ? 'bg-emerald-100 text-emerald-800'
                                : 'bg-rose-100 text-rose-800'
                            }`}
                          >
                            {a.status === 'present' ? '✓ উপস্থিত' : '✕ অনুপস্থিত'}
                          </span>
                        </td>
                        <td className="px-2 py-2.5 text-center font-mono font-semibold">{a.otHours} ঘণ্টা</td>
                        <td className="px-2 py-2.5 text-slate-500">{a.notes || '-'}</td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* Tab: Payrolls */}
        {activeTab === 'payrolls' && (
          <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden shadow-xs">
            <div className="p-4 bg-slate-50 border-b">
              <h3 className="text-sm font-bold text-slate-800">মাসিক বেতন শিট ও পরিশোধ ইতিহাস</h3>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-[11px] sm:text-xs text-left">
                <thead className="bg-slate-100 text-slate-700 font-bold border-b">
                  <tr>
                    <th className="px-2 py-2.5">মাস</th>
                    <th className="px-2 py-2.5 text-center">উপস্থিতি</th>
                    <th className="px-2 py-2.5 text-right">মূল বেতন</th>
                    <th className="px-2 py-2.5 text-right">বোনাস</th>
                    <th className="px-2 py-2.5 text-right">OT টাকা</th>
                    <th className="px-2 py-2.5 text-right">অগ্রিম কর্তন</th>
                    <th className="px-2 py-2.5 text-right">নিট প্রদেয়</th>
                    <th className="px-2 py-2.5 text-center">স্ট্যাটাস</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 font-medium">
                  {empPayrolls.length === 0 ? (
                    <tr>
                      <td colSpan={8} className="p-6 text-center text-slate-400">
                        কোনো বেতন শিট তৈরি করা হয়নি।
                      </td>
                    </tr>
                  ) : (
                    empPayrolls.map((pr) => (
                      <tr key={pr.id} className="hover:bg-slate-50">
                        <td className="px-2 py-2.5 font-mono font-bold whitespace-nowrap">{pr.monthYear}</td>
                        <td className="px-2 py-2.5 text-center whitespace-nowrap">{pr.presentDays} / {pr.daysInMonth}</td>
                        <td className="px-2 py-2.5 text-right whitespace-nowrap">{formatCurrency(pr.attendanceSalary, lang)}</td>
                        <td className="px-2 py-2.5 text-right text-emerald-700 font-bold whitespace-nowrap">{formatCurrency(pr.attendanceBonus, lang)}</td>
                        <td className="px-2 py-2.5 text-right whitespace-nowrap">{formatCurrency(pr.otPay, lang)}</td>
                        <td className="px-2 py-2.5 text-right text-purple-700 font-bold whitespace-nowrap">- {formatCurrency(pr.advanceDeduction, lang)}</td>
                        <td className="px-2 py-2.5 text-right font-black text-slate-900 whitespace-nowrap">{formatCurrency(pr.netPayable, lang)}</td>
                        <td className="px-2 py-2.5 text-center">
                          <span
                            className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                              pr.status === 'paid' ? 'bg-emerald-100 text-emerald-800' : 'bg-amber-100 text-amber-800'
                            }`}
                          >
                            {pr.status === 'paid' ? 'পরিশোধিত' : 'খসড়া'}
                          </span>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* Modal: Advance */}
        {isAdvanceModalOpen && (
          <div className="fixed inset-0 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-2 sm:p-4 z-50 overflow-y-auto">
            <div className="bg-white rounded-2xl max-w-2xl w-full p-4 shadow-2xl border my-auto max-h-[95vh] overflow-y-auto">
              <div className="flex items-center justify-between pb-2 mb-2.5 border-b">
                <h3 className="text-sm sm:text-base font-bold text-slate-900">
                  {editingAdvance
                    ? `"${selectedEmployee.name}" এর অগ্রিম / পাওনা সংশোধন`
                    : `"${selectedEmployee.name}" কে অগ্রিম / পাওনা এন্ট্রি`}
                </h3>
                <button
                  type="button"
                  onClick={() => {
                    setIsAdvanceModalOpen(false);
                    setEditingAdvance(null);
                    setAdvanceSuccessMessage(null);
                  }}
                  className="text-slate-400 hover:text-slate-600 p-1 rounded-lg"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {advanceSuccessMessage && (
                <div className="mb-2.5 p-2 bg-emerald-50 border border-emerald-200 text-emerald-800 rounded-xl text-xs font-bold flex items-center space-x-2">
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                  <span>{advanceSuccessMessage}</span>
                </div>
              )}

              <form onSubmit={(e) => handleSaveAdvance(e, false)} className="space-y-2.5">
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setAdvanceForm({ ...advanceForm, entryType: 'advance' })}
                    className={`p-2 rounded-xl border text-left text-[11px] font-bold transition ${
                      advanceForm.entryType === 'advance'
                        ? 'bg-purple-700 text-white border-purple-700 shadow-xs'
                        : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-purple-50'
                    }`}
                  >
                    <span className="block">অগ্রিম প্রদান (বেতন থেকে কাটা)</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setAdvanceForm({ ...advanceForm, entryType: 'employee_due' })}
                    className={`p-2 rounded-xl border text-left text-[11px] font-bold transition ${
                      advanceForm.entryType === 'employee_due'
                        ? 'bg-blue-700 text-white border-blue-700 shadow-xs'
                        : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-blue-50'
                    }`}
                  >
                    <span className="block">কোম্পানী থেকে পাবে (বেতনে + যোগ হবে)</span>
                  </button>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-700 mb-0.5">টাকার পরিমাণ (৳) *</label>
                    <SmartNumberInput
                      required
                      min={0}
                      fallbackOnBlur={0}
                      value={advanceForm.amount}
                      onValueChange={(val) => setAdvanceForm({ ...advanceForm, amount: val })}
                      className={`w-full border rounded-lg px-2.5 py-1.5 text-sm font-bold ${
                        advanceForm.entryType === 'employee_due' ? 'text-blue-800' : 'text-purple-800'
                      }`}
                      placeholder="৳ টাকার অংক"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-700 mb-0.5">তারিখ</label>
                    <input
                      type="date"
                      value={advanceForm.date}
                      onChange={(e) => setAdvanceForm({ ...advanceForm, date: e.target.value })}
                      className="w-full border rounded-lg px-2.5 py-1.5 text-xs"
                    />
                  </div>
                  {advanceForm.entryType === 'advance' ? (
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-700 mb-0.5">পেমেন্ট মাধ্যম</label>
                      <select
                        value={advanceForm.paymentMethod}
                        onChange={(e) => setAdvanceForm({ ...advanceForm, paymentMethod: e.target.value })}
                        className="w-full border rounded-lg px-2.5 py-1.5 text-xs bg-white"
                      >
                        <option value="cash">নগদ (Cash)</option>
                        <option value="bank">ব্যাংক</option>
                        <option value="bkash">বিকাশ</option>
                        <option value="nagad">নগদ</option>
                      </select>
                    </div>
                  ) : (
                    <div className="flex items-end">
                      <div className="w-full p-2 rounded-lg bg-blue-50 border border-blue-200 text-[10px] font-bold text-blue-800">
                        ক্যাশ কমবে না; বেতনে যোগ হবে।
                      </div>
                    </div>
                  )}
                </div>

                {advanceForm.entryType === 'employee_due' && (
                  <div className="p-2.5 rounded-xl bg-blue-50 border border-blue-200 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <label className="text-[11px] font-bold text-blue-950 shrink-0">
                      কোন মাসের পাওনা *
                    </label>
                    <div className="grid grid-cols-2 gap-2 sm:w-64">
                      <select
                        value={parseInt((advanceForm.targetMonth || today.slice(0, 7)).split('-')[1] || '1', 10)}
                        onChange={(e) => {
                          const yr = (advanceForm.targetMonth || today.slice(0, 7)).split('-')[0] || String(new Date().getFullYear());
                          setAdvanceForm({
                            ...advanceForm,
                            targetMonth: `${yr}-${String(parseInt(e.target.value, 10)).padStart(2, '0')}`,
                          });
                        }}
                        className="w-full border border-blue-300 rounded-lg px-2 py-1.5 text-xs font-bold text-slate-900 bg-white"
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
                        value={parseInt((advanceForm.targetMonth || today.slice(0, 7)).split('-')[0] || String(new Date().getFullYear()), 10)}
                        onValueChange={(yr) => {
                          if (yr >= 2000 && yr <= 2100) {
                            const mn = (advanceForm.targetMonth || today.slice(0, 7)).split('-')[1] || '01';
                            setAdvanceForm({
                              ...advanceForm,
                              targetMonth: `${yr}-${mn}`,
                            });
                          }
                        }}
                        className="w-full border border-blue-300 rounded-lg px-2 py-1.5 text-xs font-bold text-center text-slate-900 bg-white"
                      />
                    </div>
                  </div>
                )}

                <div>
                  <label className="block text-[11px] font-semibold text-slate-700 mb-0.5">মন্তব্য</label>
                  <input
                    type="text"
                    value={advanceForm.notes}
                    onChange={(e) => setAdvanceForm({ ...advanceForm, notes: e.target.value })}
                    placeholder={advanceForm.entryType === 'employee_due' ? 'যেমন: পূর্বের বকেয়া বা পাওনা' : 'অগ্রিমের কারণ বা বিবরণ'}
                    className="w-full border rounded-lg px-2.5 py-1.5 text-xs"
                  />
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 pt-2.5 border-t">
                  <button
                    type="button"
                    onClick={() => {
                      setIsAdvanceModalOpen(false);
                      setEditingAdvance(null);
                      setAdvanceSuccessMessage(null);
                    }}
                    className="px-3.5 py-1.5 border rounded-lg text-xs font-bold text-slate-600 hover:bg-slate-50 cursor-pointer"
                  >
                    {editingAdvance ? 'বাতিল' : advanceSuccessMessage ? 'সম্পন্ন / বন্ধ করুন' : 'বাতিল'}
                  </button>
                  <div className="flex items-center space-x-2">
                    {!editingAdvance && (
                      <button
                        type="button"
                        onClick={(e) => handleSaveAdvance(e, true)}
                        className="px-3 py-1.5 bg-purple-100 hover:bg-purple-200 text-purple-900 rounded-lg text-xs font-bold border border-purple-300 shadow-xs cursor-pointer flex items-center space-x-1"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        <span>সংরক্ষণ ও আরও যোগ করুন</span>
                      </button>
                    )}
                    <button
                      type="submit"
                      className="px-4 py-1.5 bg-purple-700 hover:bg-purple-800 text-white rounded-lg text-xs font-bold shadow-xs cursor-pointer"
                    >
                      {editingAdvance ? 'আপডেট করুন' : 'সংরক্ষণ ও বন্ধ করুন'}
                    </button>
                  </div>
                </div>
              </form>
            </div>
          </div>
        )}

        <EmployeeResignationModal
          isOpen={!!empToResign}
          employee={empToResign}
          advanceBalance={empToResign ? getEmployeeAdvanceBalance(empToResign.id) : 0}
          employeeDueBalance={empToResign ? getEmployeeDueBalance(empToResign.id) : 0}
          lang={lang}
          canOpenCertificate={empToResign ? canViewEmployeeCertificate(empToResign) : false}
          onConfirm={handleConfirmResignation}
          onCancel={() => setEmpToResign(null)}
        />

        {activeCertEmp && canViewEmployeeCertificate(activeCertEmp) && (
          <ExperienceCertificateModal
            isOpen={!!activeCertEmp}
            employee={activeCertEmp}
            settings={db.settings}
            isReadOnly={isReadOnly}
            isSuperAdmin={isSuperAdmin}
            onToggleVisibility={
              isSuperAdmin && !isReadOnly ? handleToggleCertificateVisibility : undefined
            }
            onSaveCertificate={handleSaveCertificateData}
            onUpdateSettingsSeal={handleUpdateSettingsSeal}
            onClose={() => setSelectedCertEmp(null)}
          />
        )}

        {selectedCardEmp && (
          <EmployeeIdCardModal
            employee={selectedCardEmp}
            settings={db.settings}
            isOpen={!!selectedCardEmp}
            onClose={() => setSelectedCardEmp(null)}
          />
        )}

        <DuplicateConfirmModal
          isOpen={duplicateMatches.length > 0}
          title={duplicateModalTitle}
          subtitle={duplicateModalSubtitle}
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
  }

  // Master Employee List View
  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
        <div>
          <h2 className="text-xl font-bold text-slate-900">{t.employeeList}</h2>
          <p className="text-xs text-slate-500">
            কর্মকর্তা ও কর্মচারীদের তালিকা ও প্রোফাইল ব্যবস্থাপনা | মোট কর্মী: {db.employees.length} জন
          </p>
        </div>

        {!isReadOnly && (
          <button
            onClick={() => handleOpenModal()}
            className="px-4 py-2.5 bg-emerald-700 hover:bg-emerald-800 text-white rounded-xl text-xs font-bold flex items-center space-x-2 shadow-xs transition"
          >
            <Plus className="w-4 h-4" />
            <span>{t.addEmployee}</span>
          </button>
        )}
      </div>

      {/* Search & Status Filter */}
      <div className="bg-white p-3 rounded-2xl border border-slate-200 shadow-xs flex flex-col sm:flex-row sm:items-center gap-2.5">
        <div className="flex items-center space-x-3 flex-1">
          <Search className="w-4 h-4 text-slate-400 shrink-0 ml-2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="কর্মচারীর নাম, পদবি বা আইডি দিয়ে খুঁজুন..."
            className="w-full text-xs outline-none bg-transparent"
          />
        </div>
        <div className="flex items-center gap-1 shrink-0 border-t sm:border-t-0 sm:border-l border-slate-200 pt-2 sm:pt-0 sm:pl-2.5">
          {[
            { id: 'all', label: `সবাই (${db.employees.length})` },
            { id: 'active', label: `সচল (${db.employees.filter((e) => e.isActive).length})` },
            { id: 'inactive', label: `প্রাক্তন (${db.employees.filter((e) => !e.isActive).length})` },
          ].map((f) => (
            <button
              key={f.id}
              type="button"
              onClick={() => setStatusFilter(f.id as any)}
              className={`px-2.5 py-1 rounded-lg text-[11px] font-bold transition ${
                statusFilter === f.id
                  ? 'bg-slate-900 text-white'
                  : 'text-slate-600 hover:bg-slate-100'
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>
      </div>

      {/* Visual Analytics */}
      <SectorChartPanel
        title="কর্মচারীদের বেতন ও অগ্রিমের গ্রাফ চিত্র"
        subtitle="সক্রিয় কর্মীদের মূল বেতন তুলনা ও অগ্রিম ব্যালেন্স"
        className="no-print"
      >
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
          <HorizontalBarList
            title="মূল বেতন তুলনা (শীর্ষ ৬ জন)"
            data={filteredEmployees.map((emp) => ({
              label: emp.name,
              value: emp.monthlyBasicSalary || 0,
            }))}
            valueType="currency"
            barColor="#059669"
            lang={lang}
          />
          <HorizontalBarList
            title="কর্মচারী অনুযায়ী বকেয়া অগ্রিম (৳)"
            data={filteredEmployees
              .map((emp) => ({
                label: emp.name,
                value: Math.max(0, getEmployeeAdvanceBalance(emp.id)),
                color: '#7c3aed',
              }))
              .filter((d) => d.value > 0)}
            valueType="currency"
            lang={lang}
          />
          <DonutChartCard
            title="কর্মী অবস্থা (সক্রিয় বনাম নিষ্ক্রিয়)"
            centerLabel="মোট কর্মী"
            unitSuffix="জন"
            lang={lang}
            slices={[
              {
                label: 'সক্রিয় কর্মী',
                value: db.employees.filter((e) => e.isActive).length,
                color: '#059669',
              },
              {
                label: 'নিষ্ক্রিয় কর্মী',
                value: db.employees.filter((e) => !e.isActive).length,
                color: '#94a3b8',
              },
            ]}
          />
        </div>
      </SectorChartPanel>

      {/* Employees Grid */}
      {filteredEmployees.length === 0 ? (
        <div className="bg-white p-12 rounded-2xl border border-slate-200 text-center space-y-3">
          <UserCheck className="w-12 h-12 text-slate-300 mx-auto" />
          <h4 className="font-bold text-slate-700 text-base">{t.emptyStateTitle}</h4>
          <p className="text-xs text-slate-500">কোনো কর্মচারী পাওয়া যায়নি। নতুন কর্মচারী যোগ করুন।</p>
          {!isReadOnly && (
            <button
              onClick={() => handleOpenModal()}
              className="px-4 py-2 bg-emerald-700 text-white rounded-lg text-xs font-bold"
            >
              + প্রথম কর্মচারী যোগ করুন
            </button>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {filteredEmployees.map((emp) => {
            const advBalance = getEmployeeAdvanceBalance(emp.id);
            return (
              <div
                key={emp.id}
                className="bg-white rounded-2xl border border-slate-200 hover:border-emerald-500/50 shadow-xs hover:shadow-md transition p-5 flex flex-col justify-between group"
              >
                <div>
                  <div className="flex justify-between items-start mb-3">
                    <div className="flex items-center space-x-3">
                      {emp.photoUrl ? (
                        <img
                          src={emp.photoUrl}
                          alt={emp.name}
                          className="w-12 h-12 rounded-xl object-cover border border-slate-200"
                        />
                      ) : (
                        <div className="w-12 h-12 rounded-xl bg-emerald-100 text-emerald-800 flex items-center justify-center font-bold text-lg">
                          {emp.name.slice(0, 1)}
                        </div>
                      )}
                      <div>
                        <h3
                          onClick={() => setSelectedEmpId(emp.id)}
                          className="font-bold text-base text-slate-900 group-hover:text-emerald-700 transition cursor-pointer"
                        >
                          {emp.name}
                        </h3>
                        <p className="text-xs text-slate-500 font-semibold">{emp.designation}</p>
                        {!emp.isActive && (
                          <span className="inline-block mt-1 px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 border border-amber-200 text-[10px] font-bold">
                            প্রাক্তন কর্মী{emp.resignationDate ? ` • ${formatDate(emp.resignationDate, lang)}` : ''}
                          </span>
                        )}
                        {getCertificateVisible(emp) && (
                          <span className="inline-flex items-center space-x-1 mt-1 ml-1 px-1.5 py-0.5 rounded bg-sky-50 text-sky-800 border border-sky-200 text-[10px] font-bold">
                            <Award className="w-2.5 h-2.5 text-sky-600" />
                            <span>সার্টিফিকেট দৃশ্যমান</span>
                          </span>
                        )}
                      </div>
                    </div>

                    <div className="flex flex-wrap justify-end gap-0.5">
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          setSelectedCardEmp(emp);
                        }}
                        className="p-1.5 text-slate-400 hover:text-emerald-700 hover:bg-emerald-50 rounded-md transition"
                        title="ডিজিটাল আইডি কার্ড তৈরি ও প্রিন্ট করুন"
                      >
                        <CreditCard className="w-3.5 h-3.5 text-emerald-600" />
                      </button>
                      {canViewEmployeeCertificate(emp) && (
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            setSelectedCertEmp(emp);
                          }}
                          className="p-1.5 text-slate-400 hover:text-sky-700 hover:bg-sky-50 rounded-md transition"
                          title="অভিজ্ঞতার সার্টিফিকেট (বাংলা / ইংরেজি)"
                        >
                          <Award className="w-3.5 h-3.5 text-sky-600" />
                        </button>
                      )}
                      {isSuperAdmin && !isReadOnly && (() => {
                        const isCertVis = getCertificateVisible(emp);
                        return (
                          <button
                            onClick={(e) => {
                              e.stopPropagation();
                              handleToggleCertificateVisibility(emp.id, !isCertVis);
                            }}
                            className={`p-1.5 rounded-md transition ${
                              isCertVis
                                ? 'text-emerald-700 bg-emerald-50 hover:bg-emerald-100'
                                : 'text-slate-400 hover:text-amber-700 hover:bg-amber-50'
                            }`}
                            title={
                              isCertVis
                                ? 'সার্টিফিকেট সবার জন্য দৃশ্যমান (লুকাতে ক্লিক করুন)'
                                : 'সার্টিফিকেট লুকানো আছে (ম্যানেজমেন্ট/মালিকের জন্য দৃশ্যমান করতে ক্লিক করুন)'
                            }
                          >
                            {isCertVis ? (
                              <Eye className="w-3.5 h-3.5" />
                            ) : (
                              <EyeOff className="w-3.5 h-3.5" />
                            )}
                          </button>
                        );
                      })()}
                      {!isReadOnly && emp.isActive && (
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            setEmpToResign(emp);
                          }}
                          className="p-1.5 text-slate-400 hover:text-amber-700 hover:bg-amber-50 rounded-md transition"
                          title="অব্যাহতি / চাকরি ছেড়ে দেওয়া"
                        >
                          <UserMinus className="w-3.5 h-3.5 text-amber-600" />
                        </button>
                      )}
                      {!isReadOnly && !emp.isActive && (
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            handleReactivateEmployee(emp);
                          }}
                          className="p-1.5 text-slate-400 hover:text-emerald-700 hover:bg-emerald-50 rounded-md transition"
                          title="পুনরায় সচল করুন"
                        >
                          <RotateCcw className="w-3.5 h-3.5 text-emerald-600" />
                        </button>
                      )}
                      {!isReadOnly && (
                        <>
                          <button
                            onClick={() => handleOpenModal(emp)}
                            className="p-1.5 text-slate-400 hover:text-slate-700 hover:bg-slate-100 rounded-md"
                            title="সম্পাদনা"
                          >
                            <Edit2 className="w-3.5 h-3.5" />
                          </button>
                          <button
                            onClick={() => handleDelete(emp)}
                            className="p-1.5 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-md"
                            title="মুছুন"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </>
                      )}
                    </div>
                  </div>

                  <div className="space-y-1.5 text-xs text-slate-600 mb-4">
                    <div className="flex items-center space-x-1.5">
                      <PhoneLink phone={emp.phone} />
                    </div>
                    <p className="flex items-center space-x-1.5">
                      <MapPin className="w-3.5 h-3.5 text-slate-400" />
                      <span className="truncate">{emp.address}</span>
                    </p>
                  </div>

                  <div className="grid grid-cols-2 gap-2 text-center text-xs py-2 bg-slate-50 rounded-xl mb-4">
                    <div>
                      <span className="text-[10px] text-slate-400 uppercase font-bold">মূল বেতন</span>
                      <p className="font-bold text-slate-800">{formatCurrency(emp.monthlyBasicSalary, lang)}</p>
                    </div>
                    <div>
                      <span className="text-[10px] text-slate-400 uppercase font-bold">অবশিষ্ট অগ্রিম</span>
                      <p className="font-bold text-purple-700">{formatCurrency(advBalance, lang)}</p>
                    </div>
                  </div>
                </div>

                <button
                  onClick={() => setSelectedEmpId(emp.id)}
                  className="w-full py-2 bg-slate-900 group-hover:bg-emerald-700 text-white rounded-lg text-xs font-bold transition flex items-center justify-center space-x-1"
                >
                  <span>প্রোফাইল ও খাতা দেখুন</span>
                  <span>→</span>
                </button>
              </div>
            );
          })}
        </div>
      )}

      {/* Modal: Add/Edit Employee */}
      {isModalOpen && (
        <div className="fixed inset-0 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-2 sm:p-4 z-50 overflow-y-auto">
          <div className="bg-white rounded-2xl max-w-3xl w-full p-4 shadow-2xl border my-auto max-h-[95vh] overflow-y-auto">
            <div className="flex items-center justify-between pb-2 mb-2.5 border-b">
              <h3 className="text-sm sm:text-base font-bold text-slate-900">
                {editingEmp ? 'কর্মচারীর তথ্য সংশোধন' : 'নতুন কর্মচারী যোগ করুন'}
              </h3>
              <button
                type="button"
                onClick={() => setIsModalOpen(false)}
                className="text-slate-400 hover:text-slate-600 p-1 rounded-lg"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleSave} className="space-y-2.5">
              {/* Photo Upload Bar */}
              <div className="flex items-center justify-between gap-3 border p-2 rounded-xl bg-slate-50">
                <div className="flex items-center space-x-3">
                  {form.photoUrl ? (
                    <img src={form.photoUrl} alt="Preview" className="w-11 h-11 rounded-xl object-cover border" />
                  ) : (
                    <div className="w-11 h-11 rounded-xl bg-slate-200 flex items-center justify-center text-slate-400 font-bold text-[10px]">
                      ছবি নেই
                    </div>
                  )}
                  <div>
                    <p className="text-xs font-bold text-slate-800">কর্মচারীর ছবি (ঐচ্ছিক)</p>
                    <p className="text-[10px] text-slate-500">JPG, PNG বা WebP (সর্বোচ্চ ৩MB)</p>
                    {photoUploadError && (
                      <p className="text-[10px] text-rose-600 font-semibold">{photoUploadError}</p>
                    )}
                  </div>
                </div>
                <label className="cursor-pointer bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-bold px-3 py-1.5 rounded-lg inline-flex items-center space-x-1 shrink-0">
                  <Upload className="w-3.5 h-3.5" />
                  <span>ছবি নির্বাচন</span>
                  <input type="file" accept="image/*" onChange={handlePhotoUpload} className="hidden" />
                </label>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                <div>
                  <label className="block text-[11px] font-semibold text-slate-700 mb-0.5">কর্মচারীর নাম *</label>
                  <input
                    type="text"
                    required
                    value={form.name}
                    onChange={(e) => setForm({ ...form, name: e.target.value })}
                    placeholder="যেমন: আব্দুল করিম"
                    className="w-full border rounded-lg px-2.5 py-1.5 text-xs font-medium"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-700 mb-0.5">পদবি *</label>
                  <input
                    type="text"
                    required
                    value={form.designation}
                    onChange={(e) => setForm({ ...form, designation: e.target.value })}
                    placeholder="যেমন: অফসেট মেশিন অপারেটর"
                    className="w-full border rounded-lg px-2.5 py-1.5 text-xs"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-700 mb-0.5">কর্মচারী আইডি</label>
                  <input
                    type="text"
                    value={form.employeeId}
                    onChange={(e) => setForm({ ...form, employeeId: e.target.value })}
                    className="w-full border rounded-lg px-2.5 py-1.5 text-xs font-mono"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                <div>
                  <label className="block text-[11px] font-semibold text-slate-700 mb-0.5">ফোন নম্বর *</label>
                  <input
                    type="text"
                    required
                    value={form.phone}
                    onChange={(e) => setForm({ ...form, phone: e.target.value })}
                    placeholder="০১৭XX-XXXXXX"
                    className="w-full border rounded-lg px-2.5 py-1.5 text-xs"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-700 mb-0.5">
                    পিতার নাম <span className="text-slate-400 font-normal">(ঐচ্ছিক)</span>
                  </label>
                  <input
                    type="text"
                    value={form.fatherName}
                    onChange={(e) => setForm({ ...form, fatherName: e.target.value })}
                    placeholder="পিতার নাম লিখুন"
                    className="w-full border rounded-lg px-2.5 py-1.5 text-xs"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-700 mb-0.5">ঠিকানা</label>
                  <input
                    type="text"
                    value={form.address}
                    onChange={(e) => setForm({ ...form, address: e.target.value })}
                    placeholder="বর্তমান/স্থায়ী ঠিকানা"
                    className="w-full border rounded-lg px-2.5 py-1.5 text-xs"
                  />
                </div>
              </div>

              <div className="grid grid-cols-3 gap-2.5">
                <div>
                  <label className="block text-[11px] font-semibold text-slate-700 mb-0.5">যোগদানের তারিখ</label>
                  <input
                    type="date"
                    value={form.joiningDate}
                    onChange={(e) => setForm({ ...form, joiningDate: e.target.value })}
                    className="w-full border rounded-lg px-2.5 py-1.5 text-xs"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-700 mb-0.5">মাসিক মূল বেতন (৳) *</label>
                  <SmartNumberInput
                    required
                    min={0}
                    fallbackOnBlur={0}
                    value={form.monthlyBasicSalary}
                    onValueChange={(val) => setForm({ ...form, monthlyBasicSalary: val })}
                    className="w-full border rounded-lg px-2.5 py-1.5 text-xs font-bold text-emerald-800"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-700 mb-0.5">স্বাভাবিক কর্মঘণ্টা</label>
                  <SmartNumberInput
                    integer
                    min={0}
                    fallbackOnBlur={208}
                    value={form.standardMonthlyHours}
                    onValueChange={(val) => setForm({ ...form, standardMonthlyHours: val })}
                    className="w-full border rounded-lg px-2.5 py-1.5 text-xs"
                  />
                </div>
              </div>

              <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-2.5 pt-2.5 border-t">
                <div className="flex-1">
                  <label className="block text-[11px] font-semibold text-slate-700 mb-0.5">মন্তব্য</label>
                  <input
                    type="text"
                    value={form.notes}
                    onChange={(e) => setForm({ ...form, notes: e.target.value })}
                    placeholder="কর্মচারী সম্পর্কে কোনো নোট (ঐচ্ছিক)..."
                    className="w-full border rounded-lg px-2.5 py-1.5 text-xs"
                  />
                </div>
                <div className="flex items-center justify-end space-x-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => setIsModalOpen(false)}
                    className="px-4 py-1.5 border rounded-lg text-xs font-bold text-slate-600"
                  >
                    বাতিল
                  </button>
                  <button
                    type="submit"
                    className="px-5 py-1.5 bg-emerald-700 hover:bg-emerald-800 text-white rounded-lg text-xs font-bold"
                  >
                    সংরক্ষণ করুন
                  </button>
                </div>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Delete Employee Confirmation Modal */}
      <ConfirmModal
        isOpen={!!empToDelete}
        title="কর্মচারী মুছে ফেলা / নিষ্ক্রিয় করা"
        message={`আপনি কি নিশ্চিত যে "${empToDelete?.name}" কর্মচারীর প্রোফাইল নিষ্ক্রিয় বা মুছে ফেলতে চান?`}
        onConfirm={() => {
          if (empToDelete) {
            deleteEmployee(empToDelete.id);
            if (selectedEmpId === empToDelete.id) {
              setSelectedEmpId(null);
            }
            setEmpToDelete(null);
          }
        }}
        onCancel={() => setEmpToDelete(null)}
      />

      {/* Delete Advance Confirmation Modal */}
      <ConfirmModal
        isOpen={!!advanceToDelete}
        title="অগ্রিম রেকর্ড মুছে ফেলা"
        message={`আপনি কি নিশ্চিত যে এই ${formatCurrency(advanceToDelete?.amount || 0, lang)} টাকার অগ্রিম রেকর্ডটি মুছে ফেলতে চান?`}
        onConfirm={() => {
          if (advanceToDelete) {
            deleteAdvance(advanceToDelete.id);
            if (selectedAdvanceSlip?.id === advanceToDelete.id) {
              setSelectedAdvanceSlip(null);
            }
            setAdvanceToDelete(null);
          }
        }}
        onCancel={() => setAdvanceToDelete(null)}
      />

      {/* Employee Resignation / Offboarding Modal */}
      <EmployeeResignationModal
        isOpen={!!empToResign}
        employee={empToResign}
        advanceBalance={empToResign ? getEmployeeAdvanceBalance(empToResign.id) : 0}
        employeeDueBalance={empToResign ? getEmployeeDueBalance(empToResign.id) : 0}
        lang={lang}
        canOpenCertificate={empToResign ? canViewEmployeeCertificate(empToResign) : false}
        onConfirm={handleConfirmResignation}
        onCancel={() => setEmpToResign(null)}
      />

      {/* Experience Certificate Modal */}
      {activeCertEmp && canViewEmployeeCertificate(activeCertEmp) && (
        <ExperienceCertificateModal
          isOpen={!!activeCertEmp}
          employee={activeCertEmp}
          settings={db.settings}
          isReadOnly={isReadOnly}
          isSuperAdmin={isSuperAdmin}
          onToggleVisibility={
            isSuperAdmin && !isReadOnly ? handleToggleCertificateVisibility : undefined
          }
          onSaveCertificate={handleSaveCertificateData}
          onUpdateSettingsSeal={handleUpdateSettingsSeal}
          onClose={() => setSelectedCertEmp(null)}
        />
      )}

      {/* Employee ID Card Generator Modal */}
      {selectedCardEmp && (
        <EmployeeIdCardModal
          employee={selectedCardEmp}
          settings={db.settings}
          isOpen={!!selectedCardEmp}
          onClose={() => setSelectedCardEmp(null)}
        />
      )}

      <DuplicateConfirmModal
        isOpen={duplicateMatches.length > 0}
        title={duplicateModalTitle}
        subtitle={duplicateModalSubtitle}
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
