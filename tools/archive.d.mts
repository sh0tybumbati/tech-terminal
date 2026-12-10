export const ORDER: string[];
export const OPTIONAL: Set<string>;
export const SEEDED: string[];
type Rows = Record<string, any>[];
export interface Archive { dir: string; manifest: { made?: string; counts?: Record<string, number>; photos?: { copied: number; skipped: number; bytes: number } }; tables: Record<string, Rows>; photoFiles: string[] }
export function openArchive(path: string, passphrase: string): Archive;
export function checkArchive(a: { manifest: Archive['manifest']; tables: Record<string, Rows>; photoFiles?: string[] }): { problems: string[]; warnings: string[] };
export function restoreTables(tables: Record<string, Rows>): { name: string; rows: Rows }[];
export function restoreSql(tables: Record<string, Rows>): string;
