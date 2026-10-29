import type { ExpenseCategory } from "@/models";

export type { ExpenseCategory, ExpenseRow, ExpenseSplitRow, NewExpenseRow, NewExpenseSplitRow } from "@/models";

export const EXPENSE_CATEGORIES: readonly ExpenseCategory[] = [
  "food",
  "accommodation",
  "transport",
  "activities",
  "shopping",
  "other",
];

export const MAX_EXPENSE_DESCRIPTION_LENGTH = 200;
// 1,000,000.00 in minor units — generous for a trip expense, still bounded.
export const MAX_EXPENSE_AMOUNT_MINOR_UNITS = 100_000_000;
export const EXPENSE_PAGE_SIZE = 20;

// Real circulating ISO 4217 currencies — precious metals (XAU/XAG/...), IMF
// special drawing rights (XDR), non-circulating indexed units (USN, CHE, ...),
// and the "no currency" / testing codes (XXX, XTS) are intentionally excluded
// since they're not something a trip expense would ever be denominated in.
export const SUPPORTED_CURRENCIES: readonly string[] = [
  "AED", "AFN", "ALL", "AMD", "ANG", "AOA", "ARS", "AUD", "AWG", "AZN",
  "BAM", "BBD", "BDT", "BGN", "BHD", "BIF", "BMD", "BND", "BOB", "BRL", "BSD", "BTN", "BWP", "BYN", "BZD",
  "CAD", "CDF", "CHF", "CLP", "CNY", "COP", "CRC", "CUP", "CVE", "CZK",
  "DJF", "DKK", "DOP", "DZD",
  "EGP", "ERN", "ETB", "EUR",
  "FJD", "FKP",
  "GBP", "GEL", "GHS", "GIP", "GMD", "GNF", "GTQ", "GYD",
  "HKD", "HNL", "HTG", "HUF",
  "IDR", "ILS", "INR", "IQD", "IRR", "ISK",
  "JMD", "JOD", "JPY",
  "KES", "KGS", "KHR", "KMF", "KPW", "KRW", "KWD", "KYD", "KZT",
  "LAK", "LBP", "LKR", "LRD", "LSL", "LYD",
  "MAD", "MDL", "MGA", "MKD", "MMK", "MNT", "MOP", "MRU", "MUR", "MVR", "MWK", "MXN", "MYR", "MZN",
  "NAD", "NGN", "NIO", "NOK", "NPR", "NZD",
  "OMR",
  "PAB", "PEN", "PGK", "PHP", "PKR", "PLN", "PYG",
  "QAR",
  "RON", "RSD", "RUB", "RWF",
  "SAR", "SBD", "SCR", "SDG", "SEK", "SGD", "SHP", "SLE", "SOS", "SRD", "SSP", "STN", "SVC", "SYP", "SZL",
  "THB", "TJS", "TMT", "TND", "TOP", "TRY", "TTD", "TWD", "TZS",
  "UAH", "UGX", "USD", "UYU", "UZS",
  "VES", "VND", "VUV",
  "WST",
  "XAF", "XCD", "XOF", "XPF",
  "YER",
  "ZAR", "ZMW", "ZWL",
];

export interface ExpenseParticipant {
  userId: string;
  name: string | null;
  email: string;
}

export interface ExpenseSplitShare extends ExpenseParticipant {
  shareAmount: number;
}
