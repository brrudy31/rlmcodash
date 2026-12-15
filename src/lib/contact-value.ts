const PLACEHOLDER_EMAIL = /@placeholder\.local$/i;
const EMPTY_PHONE = /^(n\/a|na|none|null|-)$/i;

/** A real email, or null when the field is blank or a generated placeholder. */
export function cleanEmail(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const email = value.trim().toLowerCase();
  if (!email || PLACEHOLDER_EMAIL.test(email)) return null;
  return email;
}

export function isValidEmail(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}

/** A real phone, or null for blanks and the old "N/A" stand-in. */
export function cleanPhone(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const phone = value.trim();
  if (!phone || EMPTY_PHONE.test(phone)) return null;
  return phone;
}
