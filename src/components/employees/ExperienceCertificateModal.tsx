import React, { useState, useEffect, useRef } from 'react';
import { jsPDF } from 'jspdf';
import { toPng } from 'html-to-image';
import {
  CompanySettings,
  Employee,
  ExperienceCertificateData,
  ExperienceCertificateTemplateId,
  CertificateSealSignatureMode,
  Language,
} from '../../types';
import {
  CERTIFICATE_TEMPLATES,
  ROLE_PRESET_LABELS,
  RolePresetId,
  buildDefaultIntroParagraph,
  calculateTenureLabel,
  createDefaultCertificateData,
  detectRolePreset,
  formatCertDate,
  getCompanyInitials,
  getResponsibilitiesPreset,
} from '../../utils/experienceCertificateTemplates';
import { validateAndProcessImage } from '../../utils/imageUpload';
import {
  X,
  Printer,
  Download,
  Save,
  CheckCircle2,
  Palette,
  FileText,
  Calendar,
  Plus,
  Trash2,
  RotateCcw,
  Upload,
  Stamp,
  PenTool,
  Image as ImageIcon,
  Award,
  MapPin,
  Phone,
  Mail,
} from 'lucide-react';

interface ExperienceCertificateModalProps {
  isOpen: boolean;
  employee: Employee;
  settings: CompanySettings;
  isReadOnly?: boolean;
  onSaveCertificate: (employeeId: string, data: ExperienceCertificateData) => void;
  onUpdateSettingsSeal?: (sealDataUrl: string) => void;
  onClose: () => void;
}

const A4_WIDTH = 794;
const A4_HEIGHT = 1123;

interface AutoSealProps {
  topText: string;
  centerText: string;
  bottomText: string;
  color?: string;
  size?: number;
  uid: string;
}

const AutoCircularSeal: React.FC<AutoSealProps> = ({
  topText,
  centerText,
  bottomText,
  color = '#1236c4',
  size = 136,
  uid,
}) => {
  const topPathId = `seal-top-${uid}`;
  const bottomPathId = `seal-bot-${uid}`;
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 180 180"
      xmlns="http://www.w3.org/2000/svg"
      style={{ display: 'block', userSelect: 'none' }}
    >
      <defs>
        <path id={topPathId} d="M 28,90 A 62,62 0 1,1 152,90" fill="none" />
        <path id={bottomPathId} d="M 22,92 A 68,68 0 0,0 158,92" fill="none" />
      </defs>
      <circle cx="90" cy="90" r="82" fill="none" stroke={color} strokeWidth="3.5" />
      <circle cx="90" cy="90" r="76" fill="none" stroke={color} strokeWidth="1.6" />
      <circle cx="90" cy="90" r="46" fill="none" stroke={color} strokeWidth="2.2" />
      <text
        fill={color}
        fontSize="14.5"
        fontWeight="800"
        letterSpacing="1.4"
        fontFamily="Arial, 'Hind Siliguri', sans-serif"
      >
        <textPath href={`#${topPathId}`} startOffset="50%" textAnchor="middle">
          {topText}
        </textPath>
      </text>
      <text
        fill={color}
        fontSize="12.5"
        fontWeight="700"
        letterSpacing="0.6"
        fontFamily="Arial, 'Hind Siliguri', sans-serif"
      >
        <textPath href={`#${bottomPathId}`} startOffset="50%" textAnchor="middle">
          {bottomText}
        </textPath>
      </text>
      <text x="27" y="96" fill={color} fontSize="15" fontWeight="900" textAnchor="middle">
        ★
      </text>
      <text x="153" y="96" fill={color} fontSize="15" fontWeight="900" textAnchor="middle">
        ★
      </text>
      <text
        x="90"
        y="102"
        fill={color}
        fontSize={centerText.length > 3 ? '28' : '36'}
        fontWeight="900"
        fontStyle="italic"
        textAnchor="middle"
        fontFamily="Arial, Georgia, sans-serif"
      >
        {centerText}
      </text>
    </svg>
  );
};

interface SignatureSealBlockProps {
  data: ExperienceCertificateData;
  settings: CompanySettings;
  sealColor: string;
  accentColor: string;
  mutedColor?: string;
  borderColor?: string;
  uid: string;
}

const SignatureSealBlock: React.FC<SignatureSealBlockProps> = ({
  data,
  settings,
  sealColor,
  accentColor,
  mutedColor = '#334155',
  borderColor = '#1e293b',
  uid,
}) => {
  const showSig = data.sealAndSignatureMode === 'both' || data.sealAndSignatureMode === 'signature';
  const showSeal = data.sealAndSignatureMode === 'both' || data.sealAndSignatureMode === 'seal';
  const hasUploadedSeal = Boolean(settings.ownerSealUrl);
  const useUploadedSeal = data.sealSource === 'uploaded' && hasUploadedSeal;
  const hasUploadedSig = Boolean(settings.ownerSignatureUrl);

  const sealNode = showSeal ? (
    useUploadedSeal ? (
      <img
        src={settings.ownerSealUrl}
        alt="Official Seal"
        style={{
          width: '128px',
          height: '128px',
          objectFit: 'contain',
          mixBlendMode: 'multiply',
          transform: 'rotate(-4deg)',
        }}
      />
    ) : (
      <div style={{ transform: 'rotate(-6deg)', opacity: 0.92 }}>
        <AutoCircularSeal
          topText={data.autoSealTopText || (data.companyName || 'COMPANY').toUpperCase()}
          centerText={data.autoSealCenterText || getCompanyInitials(data.companyName)}
          bottomText={data.autoSealBottomText || ''}
          color={sealColor}
          size={132}
          uid={uid}
        />
      </div>
    )
  ) : null;

  const isOverlap = data.sealPosition === 'overlap' && showSeal && showSig;

  return (
    <div
      style={{
        display: 'flex',
        alignItems: 'flex-end',
        justifyContent: showSeal && !isOverlap ? 'flex-start' : 'flex-start',
        gap: isOverlap ? '0px' : '84px',
        position: 'relative',
      }}
    >
      {/* Left: Signature & Signatory Info */}
      <div style={{ position: 'relative', minWidth: '250px' }}>
        <p
          style={{
            fontSize: '15.5px',
            color: '#0f172a',
            marginBottom: '6px',
            fontWeight: 500,
          }}
        >
          {data.sincerelyLabel}
        </p>

        <div
          style={{
            position: 'relative',
            height: '66px',
            display: 'flex',
            alignItems: 'flex-end',
            justifyContent: 'flex-start',
            paddingLeft: '8px',
          }}
        >
          {showSig && hasUploadedSig && (
            <img
              src={settings.ownerSignatureUrl}
              alt="Owner Signature"
              style={{
                maxHeight: '62px',
                maxWidth: '210px',
                objectFit: 'contain',
                mixBlendMode: 'multiply',
                position: 'relative',
                zIndex: 2,
              }}
            />
          )}
          {showSig && !hasUploadedSig && (
            <div style={{ height: '52px', width: '180px' }} />
          )}
          {isOverlap && sealNode && (
            <div
              style={{
                position: 'absolute',
                left: '95px',
                bottom: '-24px',
                zIndex: 3,
                pointerEvents: 'none',
                opacity: 0.85,
              }}
            >
              {sealNode}
            </div>
          )}
        </div>

        <div
          style={{
            width: '250px',
            borderTop: `1.5px solid ${borderColor}`,
            marginTop: '4px',
            marginBottom: '6px',
          }}
        />
        <div style={{ lineHeight: 1.32 }}>
          {data.signatoryName && (
            <p style={{ fontSize: '16px', fontWeight: 800, color: accentColor, margin: 0 }}>
              {data.signatoryName}
            </p>
          )}
          {data.signatoryTitle && (
            <p style={{ fontSize: '14.5px', fontWeight: 500, color: mutedColor, margin: 0 }}>
              {data.signatoryTitle}
            </p>
          )}
          {data.signatoryCompany && (
            <p style={{ fontSize: '14.5px', fontWeight: 600, color: mutedColor, margin: 0 }}>
              {data.signatoryCompany}
            </p>
          )}
        </div>
      </div>

      {/* Right: Standalone / Beside Seal */}
      {showSeal && !isOverlap && sealNode && (
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            marginBottom: '4px',
          }}
        >
          {sealNode}
        </div>
      )}
    </div>
  );
};

interface CertificateCanvasProps {
  data: ExperienceCertificateData;
  settings: CompanySettings;
  uid: string;
}

const CertificateCanvas: React.FC<CertificateCanvasProps> = ({ data, settings, uid }) => {
  const isBn = data.language === 'bn';
  const fontBody = isBn
    ? "'Hind Siliguri', 'Noto Sans Bengali', sans-serif"
    : "Georgia, 'Times New Roman', Times, serif";
  const fontSans = isBn
    ? "'Hind Siliguri', 'Noto Sans Bengali', sans-serif"
    : "'Inter', Arial, Helvetica, sans-serif";

  const formattedIssueDate = formatCertDate(data.issueDate, data.language);
  const initials = getCompanyInitials(settings.nameEn || data.companyName || 'MP');
  const tenureText = !data.isCurrentlyWorking
    ? calculateTenureLabel(data.fromDate, data.toDate, data.language)
    : calculateTenureLabel(data.fromDate, data.toDate, data.language);

  const logoBlock = (accent: string, size = 76) =>
    settings.logoUrl ? (
      <img
        src={settings.logoUrl}
        alt="Logo"
        style={{ width: `${size}px`, height: `${size}px`, objectFit: 'contain' }}
      />
    ) : (
      <div
        style={{
          width: `${size}px`,
          height: `${size}px`,
          borderRadius: '18px',
          background: accent,
          color: '#ffffff',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          fontWeight: 900,
          fontSize: `${Math.round(size * 0.42)}px`,
          fontFamily: fontSans,
          letterSpacing: '1px',
          boxShadow: '0 4px 12px rgba(0,0,0,0.12)',
        }}
      >
        {initials}
      </div>
    );

  const commonBodyContent = (bulletColor: string, textColor = '#0f172a', compact = false) => (
    <div style={{ fontFamily: fontBody, color: textColor }}>
      <p
        style={{
          fontSize: compact ? '15px' : '16px',
          lineHeight: isBn ? 1.72 : 1.56,
          textAlign: 'justify',
          marginBottom: compact ? '14px' : '16px',
          whiteSpace: 'pre-line',
        }}
      >
        {data.introParagraph}
      </p>

      {data.responsibilities.filter((r) => r.trim()).length > 0 && (
        <>
          <p
            style={{
              fontSize: compact ? '15px' : '15.8px',
              lineHeight: 1.5,
              marginBottom: '10px',
              fontWeight: isBn ? 600 : 500,
            }}
          >
            {data.responsibilitiesTitle}
          </p>
          <ul
            style={{
              margin: '0 0 16px 0',
              paddingLeft: '24px',
              listStyle: 'none',
            }}
          >
            {data.responsibilities
              .filter((r) => r.trim())
              .map((item, idx) => (
                <li
                  key={idx}
                  style={{
                    fontSize: compact ? '14px' : '14.8px',
                    lineHeight: isBn ? 1.58 : 1.44,
                    marginBottom: compact ? '5px' : '6px',
                    position: 'relative',
                    paddingLeft: '14px',
                  }}
                >
                  <span
                    style={{
                      position: 'absolute',
                      left: '-6px',
                      top: isBn ? '9px' : '8px',
                      width: '6px',
                      height: '6px',
                      borderRadius: '999px',
                      backgroundColor: bulletColor,
                      display: 'inline-block',
                    }}
                  />
                  {item}
                </li>
              ))}
          </ul>
        </>
      )}

      {data.closingParagraph1 && (
        <p
          style={{
            fontSize: compact ? '14.5px' : '15.5px',
            lineHeight: isBn ? 1.65 : 1.52,
            marginBottom: '12px',
            textAlign: 'justify',
            whiteSpace: 'pre-line',
          }}
        >
          {data.closingParagraph1}
        </p>
      )}
      {data.closingParagraph2 && (
        <p
          style={{
            fontSize: compact ? '14.5px' : '15.5px',
            lineHeight: isBn ? 1.65 : 1.52,
            marginBottom: '12px',
            textAlign: 'justify',
            whiteSpace: 'pre-line',
          }}
        >
          {data.closingParagraph2}
        </p>
      )}
      {data.wishLine && (
        <p
          style={{
            fontSize: compact ? '14.5px' : '15.5px',
            lineHeight: 1.5,
            marginBottom: compact ? '12px' : '16px',
            fontWeight: isBn ? 600 : 500,
          }}
        >
          {data.wishLine}
        </p>
      )}
    </div>
  );

  // TEMPLATE 1: Corporate Wave (Inspired by Makka Printers Demo!)
  if (data.templateId === 'corporate_wave') {
    return (
      <div
        style={{
          width: `${A4_WIDTH}px`,
          height: `${A4_HEIGHT}px`,
          backgroundColor: '#f8fafc',
          position: 'relative',
          overflow: 'hidden',
          boxSizing: 'border-box',
          display: 'flex',
          flexDirection: 'column',
          justifyContent: 'space-between',
        }}
      >
        {/* Subtle Paper Background Gradient */}
        <div
          style={{
            position: 'absolute',
            inset: 0,
            background: 'linear-gradient(180deg, #f8fafd 0%, #ffffff 35%, #ffffff 78%, #f1f7fc 100%)',
            zIndex: 0,
          }}
        />

        {/* Top-Right Geometric Ribbons (SVG) */}
        <svg
          width="190"
          height="150"
          viewBox="0 0 190 150"
          style={{ position: 'absolute', top: 0, right: 0, zIndex: 1 }}
        >
          <polygon points="75,0 120,0 60,92 18,92" fill="#0e86d4" opacity="0.88" />
          <polygon points="122,0 190,0 190,50 112,112 68,112" fill="#084c9e" />
          <polygon points="150,48 190,22 190,126 112,126" fill="#0a2e63" opacity="0.92" />
          <polygon points="125,0 155,0 92,92 70,92" fill="#38bdf8" opacity="0.65" />
        </svg>

        {/* Main Content */}
        <div style={{ position: 'relative', zIndex: 2, padding: '26px 46px 0 46px' }}>
          {/* Header Letterhead */}
          <div style={{ display: 'flex', alignItems: 'center', gap: '20px', paddingRight: '105px' }}>
            <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', flexShrink: 0 }}>
              {logoBlock('linear-gradient(135deg, #0a2e63, #0284c7)', 82)}
            </div>
            <div style={{ width: '2px', height: '86px', backgroundColor: '#0a2e63', opacity: 0.7 }} />
            <div style={{ fontFamily: fontSans, minWidth: 0 }}>
              <h1
                style={{
                  fontSize: data.companyName.length > 22 ? '28px' : '36px',
                  fontWeight: 900,
                  color: '#062b61',
                  margin: 0,
                  lineHeight: 1.08,
                  letterSpacing: isBn ? '0' : '0.8px',
                  textTransform: isBn ? 'none' : 'uppercase',
                }}
              >
                {data.companyName}
              </h1>
              {data.companyTagline && (
                <p
                  style={{
                    fontSize: '12.5px',
                    fontWeight: 700,
                    color: '#0b4a91',
                    margin: '4px 0 8px 0',
                    letterSpacing: isBn ? '0.4px' : '3px',
                  }}
                >
                  {data.companyTagline}
                </p>
              )}
              <div style={{ fontSize: '12px', color: '#1e293b', lineHeight: 1.5, fontFamily: fontSans }}>
                {data.companyAddress && (
                  <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                    <MapPin size={12} color="#063970" strokeWidth={2.5} />
                    <span>{data.companyAddress}</span>
                  </div>
                )}
                <div style={{ display: 'flex', alignItems: 'center', gap: '14px', flexWrap: 'wrap', marginTop: '2px' }}>
                  {data.companyPhone && (
                    <span style={{ display: 'flex', alignItems: 'center', gap: '5px' }}>
                      <Phone size={12} color="#063970" strokeWidth={2.5} />
                      <span>{data.companyPhone}</span>
                    </span>
                  )}
                  {data.companyEmail && (
                    <span style={{ display: 'flex', alignItems: 'center', gap: '5px' }}>
                      <Mail size={12} color="#063970" strokeWidth={2.5} />
                      <span>{data.companyEmail}</span>
                    </span>
                  )}
                </div>
              </div>
            </div>
          </div>

          {/* Crisp Blue Letterhead Rule */}
          <div style={{ height: '3px', backgroundColor: '#0284c7', marginTop: '16px', marginBottom: '18px' }} />

          {/* Ref & Date Row */}
          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              fontSize: '14px',
              fontWeight: 600,
              color: '#0f172a',
              fontFamily: fontBody,
              marginBottom: '22px',
            }}
          >
            <span>
              {isBn ? 'স্মারক নং:' : 'Ref:'} {data.refNo}
            </span>
            <span>
              {isBn ? 'তারিখ:' : 'Date:'} {formattedIssueDate}
            </span>
          </div>

          {/* Rounded Navy Pill Heading with Side Lines */}
          <div style={{ display: 'flex', alignItems: 'center', gap: '16px', marginBottom: '22px' }}>
            <div style={{ flex: 1, height: '2px', backgroundColor: '#0284c7' }} />
            <div
              style={{
                backgroundColor: '#072a5c',
                color: '#ffffff',
                padding: '9px 32px',
                borderRadius: '14px',
                fontSize: isBn ? '22px' : '24px',
                fontWeight: 800,
                letterSpacing: isBn ? '0.5px' : '2px',
                fontFamily: isBn ? fontSans : "Georgia, serif",
                boxShadow: '0 4px 10px rgba(7,42,92,0.18)',
                textAlign: 'center',
                whiteSpace: 'nowrap',
              }}
            >
              {data.heading}
            </div>
            <div style={{ flex: 1, height: '2px', backgroundColor: '#0284c7' }} />
          </div>

          {/* Salutation */}
          <div style={{ textAlign: 'center', marginBottom: '20px' }}>
            <span
              style={{
                display: 'inline-block',
                fontSize: isBn ? '18px' : '19px',
                fontWeight: 800,
                color: '#0f172a',
                fontFamily: isBn ? fontSans : "Georgia, serif",
                borderBottom: '2px solid #0f172a',
                paddingBottom: '2px',
                letterSpacing: isBn ? '0.3px' : '0.8px',
              }}
            >
              {data.salutation}
            </span>
          </div>

          {/* Body */}
          {commonBodyContent('#072a5c', '#0f172a', false)}

          {/* Tenure subtle info when completed */}
          {tenureText && (
            <p
              style={{
                fontSize: '13px',
                color: '#334155',
                fontFamily: fontSans,
                marginTop: '-6px',
                marginBottom: '18px',
                fontWeight: 600,
              }}
            >
              {isBn ? 'মোট কর্মকাল:' : 'Total Service Duration:'}{' '}
              <span style={{ color: '#072a5c' }}>{tenureText}</span>
              {' • '}
              {formatCertDate(data.fromDate, data.language)} –{' '}
              {data.isCurrentlyWorking
                ? (isBn ? 'বর্তমান' : 'Present')
                : formatCertDate(data.toDate, data.language)}
            </p>
          )}

          {/* Signature & Seal */}
          <div style={{ marginTop: '20px' }}>
            <SignatureSealBlock
              data={data}
              settings={settings}
              sealColor="#1432c8"
              accentColor="#062b61"
              mutedColor="#1e293b"
              borderColor="#0f172a"
              uid={uid}
            />
          </div>
        </div>

        {/* Bottom Curved Wave Banner */}
        <div style={{ position: 'relative', height: '122px', width: '100%', zIndex: 2 }}>
          <svg
            viewBox="0 0 794 122"
            preserveAspectRatio="none"
            style={{ width: '100%', height: '100%', display: 'block' }}
          >
            <path
              d="M0,44 C220,96 520,2 794,48 L794,122 L0,122 Z"
              fill="#0ea5e9"
              opacity="0.88"
            />
            <path
              d="M0,58 C230,104 510,16 794,64 L794,122 L0,122 Z"
              fill="#0284c7"
            />
            <path
              d="M0,74 C250,114 540,28 794,54 L794,122 L0,122 Z"
              fill="#062e6b"
            />
            <path
              d="M0,102 C310,124 580,82 794,96 L794,122 L0,122 Z"
              fill="#041b44"
            />
          </svg>
          {data.footerTagline && (
            <div
              style={{
                position: 'absolute',
                right: '36px',
                bottom: '22px',
                color: '#f8fafc',
                fontSize: '16.5px',
                fontStyle: 'italic',
                fontFamily: isBn ? fontSans : "Georgia, serif",
                letterSpacing: '0.4px',
                fontWeight: 500,
              }}
            >
              {data.footerTagline}
            </div>
          )}
        </div>
      </div>
    );
  }

  // TEMPLATE 2: Classic Gold Frame
  if (data.templateId === 'classic_gold') {
    return (
      <div
        style={{
          width: `${A4_WIDTH}px`,
          height: `${A4_HEIGHT}px`,
          backgroundColor: '#fffdf7',
          position: 'relative',
          padding: '28px',
          boxSizing: 'border-box',
        }}
      >
        <div
          style={{
            width: '100%',
            height: '100%',
            border: '4px solid #b4832c',
            padding: '8px',
            boxSizing: 'border-box',
            position: 'relative',
          }}
        >
          <div
            style={{
              width: '100%',
              height: '100%',
              border: '1.5px solid #d4af37',
              padding: '30px 44px',
              boxSizing: 'border-box',
              display: 'flex',
              flexDirection: 'column',
              justifyContent: 'space-between',
              position: 'relative',
            }}
          >
            {/* Corner ornaments */}
            {[
              { top: '-2px', left: '-2px', rot: 0 },
              { top: '-2px', right: '-2px', rot: 90 },
              { bottom: '-2px', right: '-2px', rot: 180 },
              { bottom: '-2px', left: '-2px', rot: 270 },
            ].map((pos, i) => (
              <svg
                key={i}
                width="36"
                height="36"
                viewBox="0 0 36 36"
                style={{
                  position: 'absolute',
                  top: pos.top,
                  left: pos.left,
                  right: pos.right,
                  bottom: pos.bottom,
                  transform: `rotate(${pos.rot}deg)`,
                }}
              >
                <path d="M2,2 L28,2 L28,8 L8,8 L8,28 L2,28 Z" fill="#b4832c" />
                <circle cx="15" cy="15" r="3" fill="#d4af37" />
              </svg>
            ))}

            <div>
              {/* Centered Prestige Header */}
              <div style={{ textAlign: 'center', marginBottom: '14px' }}>
                <div style={{ display: 'flex', justifyContent: 'center', marginBottom: '8px' }}>
                  {logoBlock('linear-gradient(135deg, #8c621c, #d4af37)', 68)}
                </div>
                <h1
                  style={{
                    fontSize: data.companyName.length > 22 ? '26px' : '32px',
                    fontWeight: 900,
                    color: '#1e293b',
                    margin: 0,
                    letterSpacing: isBn ? '0' : '1.4px',
                    fontFamily: isBn ? fontSans : "Georgia, serif",
                    textTransform: isBn ? 'none' : 'uppercase',
                  }}
                >
                  {data.companyName}
                </h1>
                {data.companyTagline && (
                  <p style={{ fontSize: '11.5px', fontWeight: 700, color: '#9c7130', margin: '3px 0 6px 0', letterSpacing: isBn ? '0.4px' : '2.8px' }}>
                    {data.companyTagline}
                  </p>
                )}
                <p style={{ fontSize: '11.5px', color: '#475569', margin: 0, fontFamily: fontSans }}>
                  {[data.companyAddress, data.companyPhone, data.companyEmail].filter(Boolean).join('  •  ')}
                </p>
              </div>

              {/* Decorative Gold Rule */}
              <div style={{ display: 'flex', alignItems: 'center', gap: '10px', marginBottom: '16px' }}>
                <div style={{ flex: 1, height: '1.5px', background: 'linear-gradient(to right, transparent, #b4832c)' }} />
                <span style={{ color: '#b4832c', fontSize: '14px' }}>◆</span>
                <div style={{ flex: 1, height: '1.5px', background: 'linear-gradient(to left, transparent, #b4832c)' }} />
              </div>

              <div
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  fontSize: '13.5px',
                  fontWeight: 600,
                  color: '#334155',
                  marginBottom: '18px',
                  fontFamily: fontBody,
                }}
              >
                <span>{isBn ? 'স্মারক নং:' : 'Ref:'} {data.refNo}</span>
                <span>{isBn ? 'তারিখ:' : 'Date:'} {formattedIssueDate}</span>
              </div>

              <div style={{ textAlign: 'center', marginBottom: '18px' }}>
                <h2
                  style={{
                    display: 'inline-block',
                    margin: 0,
                    padding: '6px 28px',
                    borderTop: '2px solid #b4832c',
                    borderBottom: '2px solid #b4832c',
                    fontSize: isBn ? '23px' : '26px',
                    fontWeight: 800,
                    color: '#7c5312',
                    letterSpacing: isBn ? '0.4px' : '2.2px',
                    fontFamily: isBn ? fontSans : "Georgia, serif",
                  }}
                >
                  {data.heading}
                </h2>
                <div style={{ marginTop: '12px' }}>
                  <span style={{ fontSize: '16.5px', fontWeight: 700, color: '#1e293b', textDecoration: 'underline', fontFamily: isBn ? fontSans : "Georgia, serif" }}>
                    {data.salutation}
                  </span>
                </div>
              </div>

              {commonBodyContent('#b4832c', '#1e293b', true)}
            </div>

            <div>
              <SignatureSealBlock
                data={data}
                settings={settings}
                sealColor="#9c7130"
                accentColor="#1e293b"
                mutedColor="#475569"
                borderColor="#b4832c"
                uid={uid}
              />
              {data.footerTagline && (
                <p
                  style={{
                    textAlign: 'center',
                    marginTop: '18px',
                    paddingTop: '10px',
                    borderTop: '1px solid #e5d2a3',
                    fontSize: '13px',
                    fontStyle: 'italic',
                    color: '#8c621c',
                    fontFamily: isBn ? fontSans : "Georgia, serif",
                  }}
                >
                  “{data.footerTagline}”
                </p>
              )}
            </div>
          </div>
        </div>
      </div>
    );
  }

  // TEMPLATE 3: Minimal Executive
  if (data.templateId === 'minimal_executive') {
    return (
      <div
        style={{
          width: `${A4_WIDTH}px`,
          height: `${A4_HEIGHT}px`,
          backgroundColor: '#ffffff',
          position: 'relative',
          display: 'flex',
          boxSizing: 'border-box',
          overflow: 'hidden',
        }}
      >
        {/* Crisp Left Spine */}
        <div
          style={{
            width: '18px',
            height: '100%',
            background: 'linear-gradient(180deg, #0f172a 0%, #1e40af 65%, #3b82f6 100%)',
            flexShrink: 0,
          }}
        />
        <div
          style={{
            flex: 1,
            padding: '44px 52px 36px 44px',
            display: 'flex',
            flexDirection: 'column',
            justifyContent: 'space-between',
          }}
        >
          <div>
            {/* Top Minimal Header */}
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', paddingBottom: '20px', borderBottom: '1.5px solid #e2e8f0', marginBottom: '22px' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '16px' }}>
                {logoBlock('#0f172a', 60)}
                <div style={{ fontFamily: fontSans }}>
                  <h1 style={{ fontSize: data.companyName.length > 22 ? '24px' : '28px', fontWeight: 900, color: '#0f172a', margin: 0, lineHeight: 1.1 }}>
                    {data.companyName}
                  </h1>
                  {data.companyTagline && (
                    <p style={{ fontSize: '11px', fontWeight: 700, color: '#2563eb', margin: '4px 0 0 0', letterSpacing: isBn ? '0.3px' : '2px' }}>
                      {data.companyTagline}
                    </p>
                  )}
                </div>
              </div>
              <div style={{ textAlign: 'right', fontSize: '11.5px', color: '#475569', lineHeight: 1.55, fontFamily: fontSans }}>
                {data.companyAddress && <p style={{ margin: 0 }}>{data.companyAddress}</p>}
                {data.companyPhone && <p style={{ margin: 0 }}>{data.companyPhone}</p>}
                {data.companyEmail && <p style={{ margin: 0 }}>{data.companyEmail}</p>}
              </div>
            </div>

            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '13px', color: '#64748b', fontFamily: fontSans, fontWeight: 600, marginBottom: '28px' }}>
              <span>{isBn ? 'স্মারক নং:' : 'REF NO:'} {data.refNo}</span>
              <span>{isBn ? 'তারিখ:' : 'DATE:'} {formattedIssueDate}</span>
            </div>

            <div style={{ marginBottom: '24px' }}>
              <h2
                style={{
                  fontSize: isBn ? '26px' : '30px',
                  fontWeight: 900,
                  color: '#0f172a',
                  margin: 0,
                  letterSpacing: isBn ? '0' : '1.2px',
                  fontFamily: fontSans,
                }}
              >
                {data.heading}
              </h2>
              <div style={{ width: '74px', height: '4px', backgroundColor: '#2563eb', marginTop: '8px', marginBottom: '16px', borderRadius: '2px' }} />
              <p style={{ fontSize: '15px', fontWeight: 700, color: '#334155', margin: 0, letterSpacing: '0.6px', fontFamily: fontSans }}>
                {data.salutation}
              </p>
            </div>

            {commonBodyContent('#2563eb', '#1e293b', false)}

            {tenureText && (
              <div
                style={{
                  display: 'inline-block',
                  padding: '6px 14px',
                  borderRadius: '8px',
                  backgroundColor: '#f1f5f9',
                  borderLeft: '3px solid #2563eb',
                  fontSize: '12.5px',
                  fontWeight: 700,
                  color: '#0f172a',
                  fontFamily: fontSans,
                  marginBottom: '14px',
                }}
              >
                {isBn ? 'কর্মকাল:' : 'Tenure:'} {formatCertDate(data.fromDate, data.language)} —{' '}
                {data.isCurrentlyWorking ? (isBn ? 'বর্তমান' : 'Present') : formatCertDate(data.toDate, data.language)} ({tenureText})
              </div>
            )}
          </div>

          <div>
            <SignatureSealBlock
              data={data}
              settings={settings}
              sealColor="#1d4ed8"
              accentColor="#0f172a"
              mutedColor="#475569"
              borderColor="#0f172a"
              uid={uid}
            />
            {data.footerTagline && (
              <div style={{ marginTop: '22px', paddingTop: '10px', borderTop: '1px solid #e2e8f0', display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '11.5px', color: '#64748b', fontFamily: fontSans }}>
                <span style={{ fontStyle: 'italic' }}>{data.footerTagline}</span>
                <span>{data.companyName}</span>
              </div>
            )}
          </div>
        </div>
      </div>
    );
  }

  // TEMPLATE 4: Royal Emerald
  if (data.templateId === 'royal_emerald') {
    return (
      <div
        style={{
          width: `${A4_WIDTH}px`,
          height: `${A4_HEIGHT}px`,
          backgroundColor: '#ffffff',
          position: 'relative',
          display: 'flex',
          flexDirection: 'column',
          justifyContent: 'space-between',
          overflow: 'hidden',
        }}
      >
        <div>
          {/* Deep Emerald Top Banner */}
          <div
            style={{
              background: 'linear-gradient(135deg, #064e3b 0%, #065f46 60%, #0f766e 100%)',
              color: '#ffffff',
              padding: '28px 48px',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              borderBottom: '5px solid #d4af37',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: '18px' }}>
              <div style={{ background: '#ffffff', borderRadius: '14px', padding: '6px', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                {logoBlock('#064e3b', 62)}
              </div>
              <div style={{ fontFamily: fontSans }}>
                <h1 style={{ fontSize: data.companyName.length > 22 ? '24px' : '30px', fontWeight: 900, margin: 0, lineHeight: 1.1, letterSpacing: isBn ? '0' : '0.6px' }}>
                  {data.companyName}
                </h1>
                {data.companyTagline && (
                  <p style={{ fontSize: '11.5px', fontWeight: 700, color: '#fde68a', margin: '4px 0 0 0', letterSpacing: isBn ? '0.4px' : '2.4px' }}>
                    {data.companyTagline}
                  </p>
                )}
              </div>
            </div>
            <div style={{ textAlign: 'right', fontSize: '11.5px', color: '#ecfdf5', lineHeight: 1.5, fontFamily: fontSans }}>
              {data.companyAddress && <p style={{ margin: 0 }}>{data.companyAddress}</p>}
              {data.companyPhone && <p style={{ margin: 0 }}>{data.companyPhone}</p>}
              {data.companyEmail && <p style={{ margin: 0 }}>{data.companyEmail}</p>}
            </div>
          </div>

          <div style={{ padding: '26px 48px 0 48px' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '13.5px', fontWeight: 600, color: '#334155', marginBottom: '22px', fontFamily: fontBody }}>
              <span>{isBn ? 'স্মারক নং:' : 'Ref:'} {data.refNo}</span>
              <span>{isBn ? 'তারিখ:' : 'Date:'} {formattedIssueDate}</span>
            </div>

            <div style={{ textAlign: 'center', marginBottom: '22px' }}>
              <span
                style={{
                  display: 'inline-block',
                  padding: '8px 34px',
                  borderRadius: '999px',
                  backgroundColor: '#ecfdf5',
                  border: '2px solid #065f46',
                  color: '#064e3b',
                  fontSize: isBn ? '22px' : '24px',
                  fontWeight: 900,
                  letterSpacing: isBn ? '0.4px' : '1.8px',
                  fontFamily: isBn ? fontSans : "Georgia, serif",
                }}
              >
                {data.heading}
              </span>
              <p style={{ marginTop: '14px', fontSize: '17px', fontWeight: 800, color: '#0f172a', textDecoration: 'underline', fontFamily: isBn ? fontSans : "Georgia, serif" }}>
                {data.salutation}
              </p>
            </div>

            {commonBodyContent('#065f46', '#0f172a', false)}

            {tenureText && (
              <p style={{ fontSize: '13px', fontWeight: 700, color: '#065f46', fontFamily: fontSans, marginTop: '-4px', marginBottom: '14px' }}>
                {isBn ? 'মোট অভিজ্ঞতা:' : 'Experience Duration:'} {tenureText}
              </p>
            )}
          </div>
        </div>

        <div>
          <div style={{ padding: '0 48px 22px 48px' }}>
            <SignatureSealBlock
              data={data}
              settings={settings}
              sealColor="#065f46"
              accentColor="#064e3b"
              mutedColor="#334155"
              borderColor="#065f46"
              uid={uid}
            />
          </div>
          <div
            style={{
              backgroundColor: '#064e3b',
              borderTop: '3px solid #d4af37',
              color: '#f0fdf4',
              padding: '16px 48px',
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              fontSize: '13px',
              fontFamily: isBn ? fontSans : "Georgia, serif",
            }}
          >
            <span style={{ fontStyle: 'italic' }}>{data.footerTagline}</span>
            <span style={{ fontWeight: 700, color: '#fde68a' }}>{data.companyName}</span>
          </div>
        </div>
      </div>
    );
  }

  // TEMPLATE 5: Heritage Burgundy (Warm ivory parchment + burgundy border)
  return (
    <div
      style={{
        width: `${A4_WIDTH}px`,
        height: `${A4_HEIGHT}px`,
        backgroundColor: '#fbf7f0',
        padding: '26px',
        boxSizing: 'border-box',
      }}
    >
      <div
        style={{
          width: '100%',
          height: '100%',
          border: '3px solid #6b1d2f',
          outline: '1.5px solid #9c7130',
          outlineOffset: '-8px',
          padding: '34px 46px',
          boxSizing: 'border-box',
          display: 'flex',
          flexDirection: 'column',
          justifyContent: 'space-between',
          backgroundColor: '#fdfaf4',
        }}
      >
        <div>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', borderBottom: '2px solid #6b1d2f', paddingBottom: '16px', marginBottom: '16px' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '16px' }}>
              {logoBlock('#6b1d2f', 66)}
              <div style={{ fontFamily: fontSans }}>
                <h1 style={{ fontSize: data.companyName.length > 22 ? '24px' : '30px', fontWeight: 900, color: '#6b1d2f', margin: 0, lineHeight: 1.08, fontFamily: isBn ? fontSans : "Georgia, serif" }}>
                  {data.companyName}
                </h1>
                {data.companyTagline && (
                  <p style={{ fontSize: '11px', fontWeight: 700, color: '#9c7130', margin: '4px 0 0 0', letterSpacing: isBn ? '0.4px' : '2.2px' }}>
                    {data.companyTagline}
                  </p>
                )}
              </div>
            </div>
            <div style={{ textAlign: 'right', fontSize: '11.5px', color: '#475569', lineHeight: 1.5, fontFamily: fontSans }}>
              {data.companyAddress && <p style={{ margin: 0 }}>{data.companyAddress}</p>}
              {data.companyPhone && <p style={{ margin: 0 }}>{data.companyPhone}</p>}
              {data.companyEmail && <p style={{ margin: 0 }}>{data.companyEmail}</p>}
            </div>
          </div>

          <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '13.5px', fontWeight: 600, color: '#4b5563', marginBottom: '20px', fontFamily: fontBody }}>
            <span>{isBn ? 'স্মারক নং:' : 'Ref:'} {data.refNo}</span>
            <span>{isBn ? 'তারিখ:' : 'Date:'} {formattedIssueDate}</span>
          </div>

          <div style={{ textAlign: 'center', marginBottom: '20px' }}>
            <h2
              style={{
                display: 'inline-block',
                margin: 0,
                padding: '7px 32px',
                backgroundColor: '#6b1d2f',
                color: '#fdfaf4',
                borderRadius: '6px',
                fontSize: isBn ? '21px' : '23px',
                fontWeight: 800,
                letterSpacing: isBn ? '0.4px' : '2px',
                fontFamily: isBn ? fontSans : "Georgia, serif",
              }}
            >
              {data.heading}
            </h2>
            <p style={{ marginTop: '12px', fontSize: '16.5px', fontWeight: 800, color: '#6b1d2f', textDecoration: 'underline', fontFamily: isBn ? fontSans : "Georgia, serif" }}>
              {data.salutation}
            </p>
          </div>

          {commonBodyContent('#6b1d2f', '#1f2937', true)}
        </div>

        <div>
          <SignatureSealBlock
            data={data}
            settings={settings}
            sealColor="#6b1d2f"
            accentColor="#6b1d2f"
            mutedColor="#374151"
            borderColor="#6b1d2f"
            uid={uid}
          />
          {data.footerTagline && (
            <p
              style={{
                marginTop: '16px',
                paddingTop: '10px',
                borderTop: '1px solid #d8c3a5',
                textAlign: 'center',
                fontSize: '12.5px',
                fontStyle: 'italic',
                color: '#6b1d2f',
                fontFamily: isBn ? fontSans : "Georgia, serif",
              }}
            >
              {data.footerTagline}
            </p>
          )}
        </div>
      </div>
    </div>
  );
};

export const ExperienceCertificateModal: React.FC<ExperienceCertificateModalProps> = ({
  isOpen,
  employee,
  settings,
  isReadOnly = false,
  onSaveCertificate,
  onUpdateSettingsSeal,
  onClose,
}) => {
  const [data, setData] = useState<ExperienceCertificateData>(() =>
    employee.experienceCertificate
      ? { ...employee.experienceCertificate }
      : createDefaultCertificateData(employee, settings, 'en')
  );
  const [editorTab, setEditorTab] = useState<'design' | 'info' | 'content'>('design');
  const [newResponsibility, setNewResponsibility] = useState('');
  const [savedToast, setSavedToast] = useState<string | null>(null);
  const [exporting, setExporting] = useState(false);
  const [sealUploadError, setSealUploadError] = useState('');
  const [previewScale, setPreviewScale] = useState(0.58);

  const certRef = useRef<HTMLDivElement | null>(null);
  const previewContainerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (isOpen) {
      if (employee.experienceCertificate) {
        setData({ ...employee.experienceCertificate });
      } else {
        setData(createDefaultCertificateData(employee, settings, 'en'));
      }
      setSavedToast(null);
      setSealUploadError('');
    }
  }, [isOpen, employee.id]);

  // Responsive preview scaling so full A4 fits beautifully on any screen
  useEffect(() => {
    if (!isOpen) return;
    const updateScale = () => {
      const box = previewContainerRef.current;
      if (!box) return;
      const availW = box.clientWidth - 28;
      const availH = box.clientHeight - 28;
      if (availW <= 0 || availH <= 0) return;
      const scaleW = availW / A4_WIDTH;
      const scaleH = availH / A4_HEIGHT;
      setPreviewScale(Math.max(0.28, Math.min(0.88, Math.min(scaleW, scaleH))));
    };
    updateScale();
    const timer = setTimeout(updateScale, 100);
    window.addEventListener('resize', updateScale);
    return () => {
      clearTimeout(timer);
      window.removeEventListener('resize', updateScale);
    };
  }, [isOpen]);

  if (!isOpen) return null;

  const showToast = (msg: string) => {
    setSavedToast(msg);
    setTimeout(() => setSavedToast(null), 2600);
  };

  const handleSwitchLanguage = (nextLang: Language) => {
    if (nextLang === data.language) return;
    const fresh = createDefaultCertificateData(employee, settings, nextLang, data.templateId);
    setData({
      ...fresh,
      fromDate: data.fromDate,
      toDate: data.toDate,
      isCurrentlyWorking: data.isCurrentlyWorking,
      fatherName: data.fatherName || fresh.fatherName,
      employeeName: data.employeeName || fresh.employeeName,
      designation: data.designation || fresh.designation,
      issueDate: data.issueDate,
      sealAndSignatureMode: data.sealAndSignatureMode,
      sealSource: data.sealSource,
      sealPosition: data.sealPosition,
      introParagraph: buildDefaultIntroParagraph({
        language: nextLang,
        employeeName: data.employeeName || employee.name,
        fatherName: data.fatherName || employee.fatherName || '',
        companyName: fresh.companyName,
        designation: data.designation || employee.designation,
        fromDate: data.fromDate,
        toDate: data.toDate,
        isCurrentlyWorking: data.isCurrentlyWorking,
      }),
    });
  };

  const handleResetDemoText = () => {
    const fresh = createDefaultCertificateData(employee, settings, data.language, data.templateId);
    setData({
      ...fresh,
      fromDate: data.fromDate,
      toDate: data.toDate,
      isCurrentlyWorking: data.isCurrentlyWorking,
      sealAndSignatureMode: data.sealAndSignatureMode,
      sealSource: data.sealSource,
      sealPosition: data.sealPosition,
      introParagraph: buildDefaultIntroParagraph({
        language: data.language,
        employeeName: data.employeeName || employee.name,
        fatherName: data.fatherName || employee.fatherName || '',
        companyName: data.companyName || fresh.companyName,
        designation: data.designation || employee.designation,
        fromDate: data.fromDate,
        toDate: data.toDate,
        isCurrentlyWorking: data.isCurrentlyWorking,
      }),
    });
    showToast('ডিফল্ট ডেমো লেখা পুনরায় সেট হয়েছে।');
  };

  const handleApplyIntroAutoUpdate = (overrides?: Partial<ExperienceCertificateData>) => {
    const next = { ...data, ...overrides };
    const autoIntro = buildDefaultIntroParagraph({
      language: next.language,
      employeeName: next.employeeName,
      fatherName: next.fatherName,
      companyName: next.companyName,
      designation: next.designation,
      fromDate: next.fromDate,
      toDate: next.toDate,
      isCurrentlyWorking: next.isCurrentlyWorking,
    });
    setData({ ...next, introParagraph: autoIntro });
  };

  const handleApplyRolePreset = (preset: RolePresetId) => {
    setData((prev) => ({
      ...prev,
      responsibilities: getResponsibilitiesPreset(preset, prev.language),
    }));
    showToast('পদবি অনুযায়ী দায়িত্বসমূহ যুক্ত হয়েছে।');
  };

  const handleAddResponsibility = () => {
    const trimmed = newResponsibility.trim();
    if (!trimmed) return;
    setData((prev) => ({
      ...prev,
      responsibilities: [...prev.responsibilities, trimmed],
    }));
    setNewResponsibility('');
  };

  const handleUpdateResponsibility = (idx: number, val: string) => {
    setData((prev) => {
      const next = [...prev.responsibilities];
      next[idx] = val;
      return { ...prev, responsibilities: next };
    });
  };

  const handleRemoveResponsibility = (idx: number) => {
    setData((prev) => ({
      ...prev,
      responsibilities: prev.responsibilities.filter((_, i) => i !== idx),
    }));
  };

  const handleUploadSealHere = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !onUpdateSettingsSeal) return;
    try {
      setSealUploadError('');
      const res = await validateAndProcessImage(file, 2 * 1024 * 1024, 400, 400);
      onUpdateSettingsSeal(res.dataUrl);
      setData((prev) => ({ ...prev, sealSource: 'uploaded' }));
      showToast('মালিকের সিল সফলভাবে সংরক্ষিত হয়েছে!');
    } catch (err: any) {
      setSealUploadError(err.message || 'সিল আপলোড ব্যর্থ হয়েছে');
    }
  };

  const handleSave = () => {
    if (isReadOnly) return;
    onSaveCertificate(employee.id, {
      ...data,
      updatedAt: new Date().toISOString(),
    });
    showToast('সার্টিফিকেটের তথ্য সংরক্ষিত হয়েছে!');
  };

  const handlePrintA4 = () => {
    const el = certRef.current;
    if (!el) return;
    try {
      const styles = Array.from(document.querySelectorAll('style, link[rel="stylesheet"]'))
        .map((node) => node.outerHTML)
        .join('\n');

      const printHtml = `<!DOCTYPE html>
<html>
<head>
<meta charset="utf-8" />
<title>Experience Certificate - ${data.employeeName || employee.name}</title>
${styles}
<style>
  @page { size: A4 portrait; margin: 0; }
  html, body {
    margin: 0 !important;
    padding: 0 !important;
    width: 210mm !important;
    height: 297mm !important;
    background: #ffffff !important;
    -webkit-print-color-adjust: exact !important;
    print-color-adjust: exact !important;
    overflow: hidden !important;
  }
  .cert-print-wrap {
    width: 210mm;
    height: 297mm;
    display: flex;
    align-items: flex-start;
    justify-content: flex-start;
    overflow: hidden;
  }
  .cert-print-scale {
    width: ${A4_WIDTH}px;
    height: ${A4_HEIGHT}px;
    transform-origin: top left;
    transform: scale(1);
  }
  @media print {
    html, body { width: 210mm !important; height: 297mm !important; }
    .cert-print-scale {
      width: 210mm !important;
      height: 297mm !important;
    }
    .cert-print-scale > div {
      transform-origin: top left;
      transform: scale(1);
    }
  }
</style>
</head>
<body>
  <div class="cert-print-wrap">
    <div class="cert-print-scale">
      ${el.outerHTML}
    </div>
  </div>
  <script>
    window.__certPrinted = false;
    window.onload = function() {
      setTimeout(function() {
        if (window.__certPrinted) return;
        window.__certPrinted = true;
        try {
          window.focus();
          window.print();
        } catch (e) {}
      }, 280);
    };
  </script>
</body>
</html>`;

      const old = document.getElementById('experience-cert-print-iframe');
      if (old) old.remove();

      const iframe = document.createElement('iframe');
      iframe.id = 'experience-cert-print-iframe';
      iframe.style.position = 'fixed';
      iframe.style.right = '0';
      iframe.style.bottom = '0';
      iframe.style.width = '0';
      iframe.style.height = '0';
      iframe.style.border = '0';
      document.body.appendChild(iframe);

      const doc = iframe.contentWindow?.document;
      if (!doc) {
        window.print();
        return;
      }
      doc.open();
      doc.write(printHtml);
      doc.close();

      setTimeout(() => {
        try {
          const win = iframe.contentWindow as (Window & { __certPrinted?: boolean }) | null;
          if (win && !win.__certPrinted) {
            win.__certPrinted = true;
            win.focus();
            win.print();
          }
        } catch {
          window.print();
        }
      }, 750);
    } catch {
      window.print();
    }
  };

  const handleDownloadPdf = async () => {
    const el = certRef.current;
    if (!el || exporting) return;
    try {
      setExporting(true);
      const dataUrl = await toPng(el, {
        pixelRatio: 2.5,
        backgroundColor: '#ffffff',
        skipFonts: true,
        width: A4_WIDTH,
        height: A4_HEIGHT,
      });
      const pdf = new jsPDF({
        orientation: 'portrait',
        unit: 'mm',
        format: 'a4',
      });
      pdf.addImage(dataUrl, 'PNG', 0, 0, 210, 297, undefined, 'FAST');
      const safeName = (data.employeeName || employee.name || 'Employee').replace(/[^\w\u0980-\u09FF-]+/g, '_');
      pdf.save(`Experience_Certificate_${safeName}.pdf`);
      showToast('PDF সফলভাবে ডাউনলোড হয়েছে!');
    } catch (err) {
      console.error('PDF export error:', err);
      showToast('PDF তৈরিতে সমস্যা হয়েছে — প্রিন্ট থেকে Save as PDF ব্যবহার করুন।');
    } finally {
      setExporting(false);
    }
  };

  const handleDownloadPng = async () => {
    const el = certRef.current;
    if (!el || exporting) return;
    try {
      setExporting(true);
      const dataUrl = await toPng(el, {
        pixelRatio: 2.5,
        backgroundColor: '#ffffff',
        skipFonts: true,
        width: A4_WIDTH,
        height: A4_HEIGHT,
      });
      const link = document.createElement('a');
      const safeName = (data.employeeName || employee.name || 'Employee').replace(/[^\w\u0980-\u09FF-]+/g, '_');
      link.download = `Experience_Certificate_${safeName}.png`;
      link.href = dataUrl;
      link.click();
      showToast('ছবি (PNG) সফলভাবে ডাউনলোড হয়েছে!');
    } catch (err) {
      console.error('PNG export error:', err);
      showToast('ছবি তৈরিতে সমস্যা হয়েছে।');
    } finally {
      setExporting(false);
    }
  };

  const tenurePreview = calculateTenureLabel(data.fromDate, data.toDate, data.language);
  const currentPreset = detectRolePreset(data.designation || employee.designation);

  return (
    <div className="no-print fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-xs flex items-center justify-center p-2 sm:p-3 overflow-y-auto">
      <div className="bg-white rounded-2xl w-full max-w-[1440px] h-[95vh] max-h-[95vh] flex flex-col shadow-2xl border border-slate-200 overflow-hidden my-auto">
        {/* Top Bar */}
        <div className="px-4 py-2.5 bg-slate-900 text-white flex flex-wrap items-center justify-between gap-2 shrink-0">
          <div className="flex items-center space-x-2.5 min-w-0">
            <div className="w-8 h-8 rounded-lg bg-sky-500/20 border border-sky-400/40 flex items-center justify-center text-sky-300 shrink-0">
              <Award className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h3 className="text-sm font-bold truncate">
                কর্মঅভিজ্ঞতার সার্টিফিকেট — {employee.name}
              </h3>
              <p className="text-[10.5px] text-slate-300 truncate">
                বাংলা ও ইংরেজি ৫টি প্রিমিয়াম ডিজাইন • সিল ও স্বাক্ষর একসাথে বা আলাদা ব্যবহার করুন
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {savedToast && (
              <span className="px-2.5 py-1 rounded-lg bg-emerald-500/20 border border-emerald-400/40 text-emerald-200 text-[11px] font-bold flex items-center space-x-1">
                <CheckCircle2 className="w-3.5 h-3.5" />
                <span>{savedToast}</span>
              </span>
            )}
            {!isReadOnly && (
              <button
                type="button"
                onClick={handleSave}
                className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-xs font-bold flex items-center space-x-1 cursor-pointer"
              >
                <Save className="w-3.5 h-3.5" />
                <span>সংরক্ষণ</span>
              </button>
            )}
            <button
              type="button"
              onClick={handlePrintA4}
              className="px-3 py-1.5 bg-sky-600 hover:bg-sky-700 text-white rounded-lg text-xs font-bold flex items-center space-x-1 cursor-pointer"
            >
              <Printer className="w-3.5 h-3.5" />
              <span>প্রিন্ট (A4)</span>
            </button>
            <button
              type="button"
              disabled={exporting}
              onClick={handleDownloadPdf}
              className="px-3 py-1.5 bg-indigo-600 hover:bg-indigo-700 disabled:opacity-60 text-white rounded-lg text-xs font-bold flex items-center space-x-1 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              <span>{exporting ? 'তৈরি হচ্ছে...' : 'PDF'}</span>
            </button>
            <button
              type="button"
              disabled={exporting}
              onClick={handleDownloadPng}
              className="px-2.5 py-1.5 bg-slate-700 hover:bg-slate-600 disabled:opacity-60 text-white rounded-lg text-xs font-bold flex items-center space-x-1 cursor-pointer"
              title="PNG ছবি হিসেবে ডাউনলোড"
            >
              <ImageIcon className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">PNG</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 text-slate-300 hover:text-white hover:bg-slate-700 rounded-lg cursor-pointer"
              title="বন্ধ করুন"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Body: Left Editor + Right Live A4 Preview */}
        <div className="flex-1 min-h-0 flex flex-col lg:flex-row overflow-hidden">
          {/* Left Editor Panel */}
          <div className="w-full lg:w-[440px] xl:w-[470px] border-r border-slate-200 flex flex-col bg-slate-50/70 shrink-0 max-h-[45vh] lg:max-h-none">
            {/* Editor Tabs */}
            <div className="grid grid-cols-3 gap-1 p-2 bg-white border-b border-slate-200 shrink-0">
              {[
                { id: 'design', label: 'ডিজাইন ও সিল', icon: Palette },
                { id: 'info', label: 'তথ্য ও তারিখ', icon: Calendar },
                { id: 'content', label: 'লিখা এডিট', icon: FileText },
              ].map((tab) => {
                const Icon = tab.icon;
                const active = editorTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setEditorTab(tab.id as any)}
                    className={`py-1.5 px-2 rounded-lg text-xs font-bold flex items-center justify-center space-x-1 transition cursor-pointer ${
                      active
                        ? 'bg-slate-900 text-white shadow-xs'
                        : 'text-slate-600 hover:bg-slate-100'
                    }`}
                  >
                    <Icon className="w-3.5 h-3.5" />
                    <span>{tab.label}</span>
                  </button>
                );
              })}
            </div>

            {/* Tab Content (scrollable only inside editor pane) */}
            <div className="flex-1 overflow-y-auto p-3 space-y-3 text-xs">
              {/* TAB 1: Design, Language & Seal/Signature */}
              {editorTab === 'design' && (
                <>
                  {/* Language Switch */}
                  <div className="bg-white p-3 rounded-xl border border-slate-200 space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="font-bold text-slate-800">সার্টিফিকেটের ভাষা</span>
                      <button
                        type="button"
                        onClick={handleResetDemoText}
                        className="text-[10.5px] font-bold text-sky-700 hover:underline flex items-center space-x-1 cursor-pointer"
                      >
                        <RotateCcw className="w-3 h-3" />
                        <span>ডেমো লেখা রিসেট</span>
                      </button>
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        onClick={() => handleSwitchLanguage('en')}
                        className={`py-2 px-3 rounded-lg border text-xs font-bold transition cursor-pointer ${
                          data.language === 'en'
                            ? 'bg-sky-700 text-white border-sky-700 shadow-xs'
                            : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                        }`}
                      >
                        English ডেমো
                      </button>
                      <button
                        type="button"
                        onClick={() => handleSwitchLanguage('bn')}
                        className={`py-2 px-3 rounded-lg border text-xs font-bold transition cursor-pointer ${
                          data.language === 'bn'
                            ? 'bg-emerald-700 text-white border-emerald-700 shadow-xs'
                            : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                        }`}
                      >
                        বাংলা ডেমো
                      </button>
                    </div>
                  </div>

                  {/* 5 Designs Picker */}
                  <div className="bg-white p-3 rounded-xl border border-slate-200 space-y-2">
                    <span className="block font-bold text-slate-800">ডিজাইন পছন্দ করুন (৫টি ডেমো)</span>
                    <div className="space-y-1.5">
                      {CERTIFICATE_TEMPLATES.map((tpl) => {
                        const selected = data.templateId === tpl.id;
                        return (
                          <button
                            key={tpl.id}
                            type="button"
                            onClick={() =>
                              setData((prev) => ({
                                ...prev,
                                templateId: tpl.id as ExperienceCertificateTemplateId,
                              }))
                            }
                            className={`w-full text-left p-2.5 rounded-xl border flex items-center space-x-2.5 transition cursor-pointer ${
                              selected
                                ? 'border-sky-600 bg-sky-50/70 ring-1 ring-sky-500'
                                : 'border-slate-200 hover:bg-slate-50'
                            }`}
                          >
                            <div
                              className={`w-9 h-9 rounded-lg bg-gradient-to-br ${tpl.badgeBg} shrink-0 shadow-xs border border-white/40`}
                            />
                            <div className="min-w-0 flex-1">
                              <p className="font-bold text-slate-900 truncate">{tpl.nameBn}</p>
                              <p className="text-[10.5px] text-slate-500 truncate">{tpl.descBn}</p>
                            </div>
                            {selected && (
                              <CheckCircle2 className="w-4 h-4 text-sky-600 shrink-0" />
                            )}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Owner Signature & Seal Controls */}
                  <div className="bg-white p-3 rounded-xl border border-slate-200 space-y-2.5">
                    <div className="flex items-center space-x-1.5">
                      <Stamp className="w-4 h-4 text-blue-700" />
                      <span className="font-bold text-slate-800">মালিকের স্বাক্ষর ও সিল ব্যবহার</span>
                    </div>

                    <div className="grid grid-cols-2 gap-1.5">
                      {(
                        [
                          { id: 'both', label: 'সিল + স্বাক্ষর একসাথে' },
                          { id: 'signature', label: 'শুধু স্বাক্ষর' },
                          { id: 'seal', label: 'শুধু সিল' },
                          { id: 'none', label: 'কোনোটাই না (খালি)' },
                        ] as { id: CertificateSealSignatureMode; label: string }[]
                      ).map((opt) => (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => setData((prev) => ({ ...prev, sealAndSignatureMode: opt.id }))}
                          className={`py-1.5 px-2 rounded-lg border text-[11px] font-bold transition cursor-pointer ${
                            data.sealAndSignatureMode === opt.id
                              ? 'bg-blue-700 text-white border-blue-700'
                              : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-blue-50'
                          }`}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>

                    {(data.sealAndSignatureMode === 'both' || data.sealAndSignatureMode === 'seal') && (
                      <div className="pt-2 border-t border-slate-100 space-y-2">
                        <div className="grid grid-cols-2 gap-1.5">
                          <button
                            type="button"
                            onClick={() => setData((prev) => ({ ...prev, sealSource: 'auto' }))}
                            className={`py-1.5 px-2 rounded-lg border text-[11px] font-bold cursor-pointer ${
                              data.sealSource === 'auto'
                                ? 'bg-slate-900 text-white border-slate-900'
                                : 'bg-white text-slate-700 border-slate-200'
                            }`}
                          >
                            অটো গোল সিল
                          </button>
                          <button
                            type="button"
                            onClick={() => setData((prev) => ({ ...prev, sealSource: 'uploaded' }))}
                            className={`py-1.5 px-2 rounded-lg border text-[11px] font-bold cursor-pointer ${
                              data.sealSource === 'uploaded'
                                ? 'bg-slate-900 text-white border-slate-900'
                                : 'bg-white text-slate-700 border-slate-200'
                            }`}
                          >
                            আপলোড করা সিল
                          </button>
                        </div>

                        {data.sealAndSignatureMode === 'both' && (
                          <div className="grid grid-cols-2 gap-1.5">
                            <button
                              type="button"
                              onClick={() => setData((prev) => ({ ...prev, sealPosition: 'beside' }))}
                              className={`py-1 px-2 rounded-lg border text-[10.5px] font-bold cursor-pointer ${
                                data.sealPosition === 'beside'
                                  ? 'bg-emerald-50 text-emerald-800 border-emerald-400'
                                  : 'bg-white text-slate-600 border-slate-200'
                              }`}
                            >
                              স্বাক্ষরের পাশে
                            </button>
                            <button
                              type="button"
                              onClick={() => setData((prev) => ({ ...prev, sealPosition: 'overlap' }))}
                              className={`py-1 px-2 rounded-lg border text-[10.5px] font-bold cursor-pointer ${
                                data.sealPosition === 'overlap'
                                  ? 'bg-emerald-50 text-emerald-800 border-emerald-400'
                                  : 'bg-white text-slate-600 border-slate-200'
                              }`}
                            >
                              স্বাক্ষরের উপরে
                            </button>
                          </div>
                        )}

                        {data.sealSource === 'auto' ? (
                          <div className="grid grid-cols-3 gap-1.5">
                            <div>
                              <label className="block text-[10px] font-semibold text-slate-500 mb-0.5">সিলের উপরের নাম</label>
                              <input
                                type="text"
                                value={data.autoSealTopText}
                                onChange={(e) => setData((p) => ({ ...p, autoSealTopText: e.target.value }))}
                                className="w-full border rounded-lg px-2 py-1 text-[11px]"
                              />
                            </div>
                            <div>
                              <label className="block text-[10px] font-semibold text-slate-500 mb-0.5">মাঝের সংক্ষিপ্ত</label>
                              <input
                                type="text"
                                value={data.autoSealCenterText}
                                onChange={(e) => setData((p) => ({ ...p, autoSealCenterText: e.target.value }))}
                                className="w-full border rounded-lg px-2 py-1 text-[11px] font-bold text-center"
                              />
                            </div>
                            <div>
                              <label className="block text-[10px] font-semibold text-slate-500 mb-0.5">নিচের ঠিকানা</label>
                              <input
                                type="text"
                                value={data.autoSealBottomText}
                                onChange={(e) => setData((p) => ({ ...p, autoSealBottomText: e.target.value }))}
                                className="w-full border rounded-lg px-2 py-1 text-[11px]"
                              />
                            </div>
                          </div>
                        ) : (
                          <div className="flex items-center justify-between gap-2 p-2 bg-blue-50/60 border border-blue-200 rounded-lg">
                            <span className="text-[11px] text-blue-900 font-semibold truncate">
                              {settings.ownerSealUrl ? 'সেটিংসে সংরক্ষিত সিল ব্যবহৃত হচ্ছে' : 'এখনো কোনো সিল আপলোড করা হয়নি'}
                            </span>
                            {onUpdateSettingsSeal && !isReadOnly && (
                              <label className="cursor-pointer px-2.5 py-1 bg-blue-700 hover:bg-blue-800 text-white rounded text-[10.5px] font-bold flex items-center space-x-1 shrink-0">
                                <Upload className="w-3 h-3" />
                                <span>{settings.ownerSealUrl ? 'পরিবর্তন' : 'আপলোড'}</span>
                                <input type="file" accept="image/*" onChange={handleUploadSealHere} className="hidden" />
                              </label>
                            )}
                          </div>
                        )}
                        {sealUploadError && (
                          <p className="text-[10.5px] text-rose-600 font-semibold">{sealUploadError}</p>
                        )}
                      </div>
                    )}

                    {(data.sealAndSignatureMode === 'both' || data.sealAndSignatureMode === 'signature') && !settings.ownerSignatureUrl && (
                      <p className="text-[10.5px] text-amber-700 bg-amber-50 border border-amber-200 p-2 rounded-lg flex items-start space-x-1.5">
                        <PenTool className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                        <span>মালিকের স্বাক্ষরের ছবি যুক্ত করতে "সেটিংস → ডিজিটাল স্বাক্ষর সেটআপ" থেকে আপলোড করুন।</span>
                      </p>
                    )}
                  </div>
                </>
              )}

              {/* TAB 2: Employee Info, Dates & Ref */}
              {editorTab === 'info' && (
                <>
                  <div className="bg-white p-3 rounded-xl border border-slate-200 space-y-2.5">
                    <span className="block font-bold text-slate-800">অভিজ্ঞতার সময়কাল (তারিখ)</span>
                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <label className="block text-[10.5px] font-semibold text-slate-600 mb-0.5">শুরুর তারিখ (From)</label>
                        <input
                          type="date"
                          value={data.fromDate}
                          onChange={(e) => handleApplyIntroAutoUpdate({ fromDate: e.target.value })}
                          className="w-full border rounded-lg px-2 py-1.5 text-xs"
                        />
                      </div>
                      <div>
                        <label className="block text-[10.5px] font-semibold text-slate-600 mb-0.5">শেষ তারিখ (To)</label>
                        <input
                          type="date"
                          disabled={data.isCurrentlyWorking}
                          value={data.toDate}
                          onChange={(e) => handleApplyIntroAutoUpdate({ toDate: e.target.value })}
                          className="w-full border rounded-lg px-2 py-1.5 text-xs disabled:bg-slate-100 disabled:text-slate-400"
                        />
                      </div>
                    </div>
                    <label className="flex items-center space-x-2 text-[11px] font-semibold text-slate-700 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={data.isCurrentlyWorking}
                        onChange={(e) => handleApplyIntroAutoUpdate({ isCurrentlyWorking: e.target.checked })}
                        className="rounded border-slate-300"
                      />
                      <span>বর্তমানে কর্মরত আছেন (Currently Working)</span>
                    </label>
                    {tenurePreview && (
                      <p className="text-[11px] bg-sky-50 border border-sky-200 text-sky-900 rounded-lg px-2.5 py-1.5 font-bold">
                        হিসাবকৃত মোট কর্মকাল: {tenurePreview}
                      </p>
                    )}
                  </div>

                  <div className="bg-white p-3 rounded-xl border border-slate-200 space-y-2">
                    <span className="block font-bold text-slate-800">সনদ ও কর্মচারীর তথ্য</span>
                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <label className="block text-[10.5px] font-semibold text-slate-600 mb-0.5">স্মারক / Ref No</label>
                        <input
                          type="text"
                          value={data.refNo}
                          onChange={(e) => setData((p) => ({ ...p, refNo: e.target.value }))}
                          className="w-full border rounded-lg px-2 py-1.5 text-xs font-mono"
                        />
                      </div>
                      <div>
                        <label className="block text-[10.5px] font-semibold text-slate-600 mb-0.5">ইস্যুর তারিখ</label>
                        <input
                          type="date"
                          value={data.issueDate}
                          onChange={(e) => setData((p) => ({ ...p, issueDate: e.target.value }))}
                          className="w-full border rounded-lg px-2 py-1.5 text-xs"
                        />
                      </div>
                    </div>

                    <div>
                      <label className="block text-[10.5px] font-semibold text-slate-600 mb-0.5">কর্মচারীর নাম</label>
                      <input
                        type="text"
                        value={data.employeeName}
                        onChange={(e) => handleApplyIntroAutoUpdate({ employeeName: e.target.value })}
                        className="w-full border rounded-lg px-2 py-1.5 text-xs font-semibold"
                      />
                    </div>
                    <div>
                      <label className="block text-[10.5px] font-semibold text-slate-600 mb-0.5">পিতার নাম (খালি রাখলে দাগ থাকবে)</label>
                      <input
                        type="text"
                        value={data.fatherName}
                        onChange={(e) => handleApplyIntroAutoUpdate({ fatherName: e.target.value })}
                        placeholder="পিতার নাম লিখুন..."
                        className="w-full border rounded-lg px-2 py-1.5 text-xs"
                      />
                    </div>
                    <div>
                      <label className="block text-[10.5px] font-semibold text-slate-600 mb-0.5">পদবি (Designation)</label>
                      <input
                        type="text"
                        value={data.designation}
                        onChange={(e) => handleApplyIntroAutoUpdate({ designation: e.target.value })}
                        className="w-full border rounded-lg px-2 py-1.5 text-xs"
                      />
                    </div>
                  </div>

                  <div className="bg-white p-3 rounded-xl border border-slate-200 space-y-2">
                    <span className="block font-bold text-slate-800">প্রতিষ্ঠান ও স্বাক্ষরকারী</span>
                    <div>
                      <label className="block text-[10.5px] font-semibold text-slate-600 mb-0.5">প্রতিষ্ঠানের নাম</label>
                      <input
                        type="text"
                        value={data.companyName}
                        onChange={(e) => handleApplyIntroAutoUpdate({ companyName: e.target.value })}
                        className="w-full border rounded-lg px-2 py-1.5 text-xs font-semibold"
                      />
                    </div>
                    <div>
                      <label className="block text-[10.5px] font-semibold text-slate-600 mb-0.5">স্লোগান / ট্যাগলাইন</label>
                      <input
                        type="text"
                        value={data.companyTagline}
                        onChange={(e) => setData((p) => ({ ...p, companyTagline: e.target.value }))}
                        className="w-full border rounded-lg px-2 py-1.5 text-xs"
                      />
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <label className="block text-[10.5px] font-semibold text-slate-600 mb-0.5">ফোন</label>
                        <input
                          type="text"
                          value={data.companyPhone}
                          onChange={(e) => setData((p) => ({ ...p, companyPhone: e.target.value }))}
                          className="w-full border rounded-lg px-2 py-1.5 text-xs"
                        />
                      </div>
                      <div>
                        <label className="block text-[10.5px] font-semibold text-slate-600 mb-0.5">ইমেইল</label>
                        <input
                          type="text"
                          value={data.companyEmail}
                          onChange={(e) => setData((p) => ({ ...p, companyEmail: e.target.value }))}
                          className="w-full border rounded-lg px-2 py-1.5 text-xs"
                        />
                      </div>
                    </div>
                    <div>
                      <label className="block text-[10.5px] font-semibold text-slate-600 mb-0.5">ঠিকানা</label>
                      <input
                        type="text"
                        value={data.companyAddress}
                        onChange={(e) => setData((p) => ({ ...p, companyAddress: e.target.value }))}
                        className="w-full border rounded-lg px-2 py-1.5 text-xs"
                      />
                    </div>
                    <div className="grid grid-cols-2 gap-2 pt-1 border-t border-slate-100">
                      <div>
                        <label className="block text-[10.5px] font-semibold text-slate-600 mb-0.5">মালিক / স্বাক্ষরকারীর নাম</label>
                        <input
                          type="text"
                          value={data.signatoryName}
                          onChange={(e) => setData((p) => ({ ...p, signatoryName: e.target.value }))}
                          className="w-full border rounded-lg px-2 py-1.5 text-xs font-semibold"
                        />
                      </div>
                      <div>
                        <label className="block text-[10.5px] font-semibold text-slate-600 mb-0.5">পদবি</label>
                        <input
                          type="text"
                          value={data.signatoryTitle}
                          onChange={(e) => setData((p) => ({ ...p, signatoryTitle: e.target.value }))}
                          className="w-full border rounded-lg px-2 py-1.5 text-xs"
                        />
                      </div>
                    </div>
                  </div>
                </>
              )}

              {/* TAB 3: Full Text Editor */}
              {editorTab === 'content' && (
                <>
                  <div className="bg-white p-3 rounded-xl border border-slate-200 space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="font-bold text-slate-800">মূল লেখা সম্পাদনা</span>
                      <button
                        type="button"
                        onClick={handleResetDemoText}
                        className="text-[10.5px] font-bold text-sky-700 hover:underline flex items-center space-x-1 cursor-pointer"
                      >
                        <RotateCcw className="w-3 h-3" />
                        <span>রিসেট</span>
                      </button>
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <label className="block text-[10.5px] font-semibold text-slate-600 mb-0.5">শিরোনাম</label>
                        <input
                          type="text"
                          value={data.heading}
                          onChange={(e) => setData((p) => ({ ...p, heading: e.target.value }))}
                          className="w-full border rounded-lg px-2 py-1.5 text-xs font-bold"
                        />
                      </div>
                      <div>
                        <label className="block text-[10.5px] font-semibold text-slate-600 mb-0.5">সম্বোধন</label>
                        <input
                          type="text"
                          value={data.salutation}
                          onChange={(e) => setData((p) => ({ ...p, salutation: e.target.value }))}
                          className="w-full border rounded-lg px-2 py-1.5 text-xs font-semibold"
                        />
                      </div>
                    </div>
                    <div>
                      <label className="block text-[10.5px] font-semibold text-slate-600 mb-0.5">সূচনা অনুচ্ছেদ (Intro)</label>
                      <textarea
                        rows={4}
                        value={data.introParagraph}
                        onChange={(e) => setData((p) => ({ ...p, introParagraph: e.target.value }))}
                        className="w-full border rounded-lg px-2 py-1.5 text-xs leading-relaxed"
                      />
                    </div>
                  </div>

                  {/* Responsibilities List + Presets */}
                  <div className="bg-white p-3 rounded-xl border border-slate-200 space-y-2">
                    <span className="block font-bold text-slate-800">দায়িত্বসমূহ (দ্রুত প্রিসেট)</span>
                    <div className="flex flex-wrap gap-1">
                      {(Object.keys(ROLE_PRESET_LABELS) as RolePresetId[]).map((pid) => (
                        <button
                          key={pid}
                          type="button"
                          onClick={() => handleApplyRolePreset(pid)}
                          className={`px-2 py-1 rounded-md border text-[10.5px] font-bold transition cursor-pointer ${
                            currentPreset === pid
                              ? 'bg-emerald-50 border-emerald-400 text-emerald-800'
                              : 'bg-slate-50 border-slate-200 text-slate-700 hover:bg-slate-100'
                          }`}
                        >
                          {data.language === 'bn' ? ROLE_PRESET_LABELS[pid].bn : ROLE_PRESET_LABELS[pid].en}
                        </button>
                      ))}
                    </div>

                    <div>
                      <label className="block text-[10.5px] font-semibold text-slate-600 mb-0.5">দায়িত্বের শিরোনাম</label>
                      <input
                        type="text"
                        value={data.responsibilitiesTitle}
                        onChange={(e) => setData((p) => ({ ...p, responsibilitiesTitle: e.target.value }))}
                        className="w-full border rounded-lg px-2 py-1 text-xs"
                      />
                    </div>

                    <div className="space-y-1.5">
                      {data.responsibilities.map((item, idx) => (
                        <div key={idx} className="flex items-start gap-1">
                          <input
                            type="text"
                            value={item}
                            onChange={(e) => handleUpdateResponsibility(idx, e.target.value)}
                            className="flex-1 border rounded-lg px-2 py-1 text-[11.5px]"
                          />
                          <button
                            type="button"
                            onClick={() => handleRemoveResponsibility(idx)}
                            className="p-1.5 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded cursor-pointer"
                            title="বাদ দিন"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      ))}
                    </div>

                    <div className="flex gap-1.5 pt-1">
                      <input
                        type="text"
                        value={newResponsibility}
                        onChange={(e) => setNewResponsibility(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            e.preventDefault();
                            handleAddResponsibility();
                          }
                        }}
                        placeholder="নতুন দায়িত্ব যোগ করুন..."
                        className="flex-1 border rounded-lg px-2 py-1 text-xs"
                      />
                      <button
                        type="button"
                        onClick={handleAddResponsibility}
                        className="px-2.5 py-1 bg-slate-900 text-white rounded-lg text-xs font-bold flex items-center cursor-pointer"
                      >
                        <Plus className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>

                  {/* Closing & Footer */}
                  <div className="bg-white p-3 rounded-xl border border-slate-200 space-y-2">
                    <span className="block font-bold text-slate-800">সমাপনী অনুচ্ছেদ ও ফুটার</span>
                    <div>
                      <label className="block text-[10.5px] font-semibold text-slate-600 mb-0.5">আচরণ ও দক্ষতা</label>
                      <textarea
                        rows={3}
                        value={data.closingParagraph1}
                        onChange={(e) => setData((p) => ({ ...p, closingParagraph1: e.target.value }))}
                        className="w-full border rounded-lg px-2 py-1 text-xs"
                      />
                    </div>
                    <div>
                      <label className="block text-[10.5px] font-semibold text-slate-600 mb-0.5">প্রদানের উদ্দেশ্য</label>
                      <textarea
                        rows={2}
                        value={data.closingParagraph2}
                        onChange={(e) => setData((p) => ({ ...p, closingParagraph2: e.target.value }))}
                        className="w-full border rounded-lg px-2 py-1 text-xs"
                      />
                    </div>
                    <div>
                      <label className="block text-[10.5px] font-semibold text-slate-600 mb-0.5">শুভকামনা</label>
                      <input
                        type="text"
                        value={data.wishLine}
                        onChange={(e) => setData((p) => ({ ...p, wishLine: e.target.value }))}
                        className="w-full border rounded-lg px-2 py-1 text-xs"
                      />
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <label className="block text-[10.5px] font-semibold text-slate-600 mb-0.5">বিনীত / Sincerely</label>
                        <input
                          type="text"
                          value={data.sincerelyLabel}
                          onChange={(e) => setData((p) => ({ ...p, sincerelyLabel: e.target.value }))}
                          className="w-full border rounded-lg px-2 py-1 text-xs"
                        />
                      </div>
                      <div>
                        <label className="block text-[10.5px] font-semibold text-slate-600 mb-0.5">ফুটার স্লোগান</label>
                        <input
                          type="text"
                          value={data.footerTagline}
                          onChange={(e) => setData((p) => ({ ...p, footerTagline: e.target.value }))}
                          className="w-full border rounded-lg px-2 py-1 text-xs"
                        />
                      </div>
                    </div>
                  </div>
                </>
              )}
            </div>
          </div>

          {/* Right Live A4 Preview Pane */}
          <div
            ref={previewContainerRef}
            className="flex-1 bg-slate-200/90 flex items-center justify-center overflow-auto p-3 relative"
          >
            <div
              style={{
                width: `${A4_WIDTH * previewScale}px`,
                height: `${A4_HEIGHT * previewScale}px`,
                position: 'relative',
                flexShrink: 0,
              }}
              className="shadow-2xl bg-white"
            >
              <div
                style={{
                  transform: `scale(${previewScale})`,
                  transformOrigin: 'top left',
                  width: `${A4_WIDTH}px`,
                  height: `${A4_HEIGHT}px`,
                }}
              >
                <div ref={certRef}>
                  <CertificateCanvas
                    data={data}
                    settings={settings}
                    uid={`live-${employee.id}`}
                  />
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
