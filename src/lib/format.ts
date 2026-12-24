import i18n from '../i18n';

/** Exact amount. Paise appear only when there are any, so whole amounts stay short. */
export function formatPaiseToRupees(paise: number): string {
  const whole = Math.round(paise);
  const digits = whole % 100 === 0 ? 0 : 2;
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: digits,
    minimumFractionDigits: digits,
  }).format(whole / 100);
}

/**
 * Format price range from paise
 */
export function formatPriceRange(lowPaise: number, highPaise: number, unit = 'kg'): string {
  const low = Math.round(lowPaise / 100);
  const high = Math.round(highPaise / 100);
  if (low === high) {
    return `₹${low}/${unit}`;
  }
  return `₹${low} – ₹${high}/${unit}`;
}

/**
 * Format kg weight
 */
export function formatKg(kg: number): string {
  const rounded = Math.round(kg * 10) / 10;
  return `${rounded.toLocaleString('en-IN')} kg`;
}

/** Server times without a zone are UTC; a browser alone would read them as local time. */
export function parseTimestamp(value: string): Date {
  return new Date(/T\d/.test(value) && !/(?:Z|[+-]\d\d:\d\d)$/.test(value) ? `${value}Z` : value);
}

/** Time of day in India */
export function formatTimeOnly(isoOrTimeString: string): string {
  if (!isoOrTimeString) return '';
  if (isoOrTimeString.length === 5 && isoOrTimeString.includes(':')) {
    // Already "06:30"
    return isoOrTimeString;
  }
  try {
    return parseTimestamp(isoOrTimeString).toLocaleTimeString('en-IN', {
      timeZone: 'Asia/Kolkata',
      hour: '2-digit',
      minute: '2-digit',
      hour12: true,
    });
  } catch {
    return isoOrTimeString;
  }
}

/**
 * Format date in Indian style (DD MMM YYYY)
 */
export function formatDate(isoString: string): string {
  if (!isoString) return '';
  try {
    // Put together here because Kannada dates would otherwise start with the month
    const part = (options: Intl.DateTimeFormatOptions) =>
      parseTimestamp(isoString).toLocaleDateString(i18n.language === 'kn' ? 'kn-IN' : 'en-IN', { timeZone: 'Asia/Kolkata', ...options });
    return `${part({ day: 'numeric' })} ${part({ month: 'short' })} ${part({ year: 'numeric' })}`;
  } catch {
    return isoString;
  }
}

/** The date in India as YYYY-MM-DD: today, or a number of days from today. */
export function getIstDateString(offsetDays = 0): string {
  return new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Kolkata' })
    .format(new Date(Date.now() + offsetDays * 86_400_000));
}
