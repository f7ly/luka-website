/** A count as it's shown: 934, 2,230, 46.3K, 1.2M. */
export const full = (n: number) => (n < 1e4 ? Math.max(0, n || 0).toLocaleString('en-US') : n < 1e6 ? (n / 1e3).toFixed(1).replace(/\.0$/, '') + 'K' : (n / 1e6).toFixed(1).replace(/\.0$/, '') + 'M');
