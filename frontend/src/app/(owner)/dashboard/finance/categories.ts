/** Must match the backend's EXPENSE_CATEGORIES (expenses.dto.ts). Labels are keys of i18n/tx.ts. */
export const EXPENSE_CATEGORIES = [
  { code: 'MAINTENANCE', label: 'Repairs and parts' },
  { code: 'SALARY', label: 'Salaries' },
  { code: 'RENT', label: 'Rent' },
  { code: 'MARKETING', label: 'Advertising' },
  { code: 'UTILITIES', label: 'Water, power, internet' },
  { code: 'TAX', label: 'Tax' },
  { code: 'OTHER', label: 'Other' },
] as const;

export const CATEGORY_LABEL: Record<string, string> = Object.fromEntries(EXPENSE_CATEGORIES.map((c) => [c.code, c.label]));
