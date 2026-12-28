// Q4: helpers defined in other portal chunks that the typed chunks call. Kept small; a chunk moves into typed-files.json
// together with the declarations it needs.
declare function numberLocale(): string;
declare function baseCur(): string;
declare const moneyFormats: Map<string, Intl.NumberFormat>;
declare const dateFormats: Map<string, Intl.DateTimeFormat>;
declare const authCache: { user?: { id?: string, platformRole?: string }, site?: { screenBlocks?: string } } | null | undefined;
declare function companyId(): string;
declare function countryCodeOf(country: unknown): string;
declare function esc(v: unknown): string;
declare function repairScrollLock(): void;
