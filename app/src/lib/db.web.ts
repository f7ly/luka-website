// On the web there is no phone database: the app keeps using the browser's storage.
type Db = {
  execSync(sql: string): void;
  runSync(sql: string, ...params: any[]): { lastInsertRowId: number; changes: number };
  getFirstSync<T>(sql: string, ...params: any[]): T | null;
  getAllSync<T>(sql: string, ...params: any[]): T[];
  withTransactionSync(fn: () => void): void;
};
export const sqliteReady = false;
export function database(): Db | null { return null; }
export function quietly(_fn: (d: Db) => void) { return false; }
