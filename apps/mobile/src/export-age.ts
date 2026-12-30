/** An exported PDF, PNG, JPG or MP4 expires a day after it was made: its name ends in the UTC time it was made (export.ts `stamp`). */
export function expiredExport(name: string, now = Date.now()): boolean {
  const m = /-(\d{4})(\d\d)(\d\d)(\d\d)(\d\d)(\d\d)\.(?:pdf|png|jpg|mp4)$/.exec(name);
  return !!m && now - Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +m[6]) > 24 * 3600_000;
}
