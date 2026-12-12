export interface DuplicateMatchItem {
  id: string;
  date?: string;
  name: string;
  detail?: string;
  amountText?: string;
}

export const normalizeMatchText = (val?: string | null): string => {
  if (!val) return '';
  return val.trim().replace(/\s+/g, ' ').toLowerCase();
};

export const isSameNormalized = (a?: string | null, b?: string | null): boolean => {
  const na = normalizeMatchText(a);
  const nb = normalizeMatchText(b);
  if (!na || !nb) return false;
  return na === nb;
};
