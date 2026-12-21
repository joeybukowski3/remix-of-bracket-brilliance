/**
 * Rules that stop the hand-maintained "PGA Stats Master" Google Sheet from
 * undoing newer data in the repo. Used by scripts/sync-pga-sheet.mjs.
 */

/**
 * The sheet only lists one season. Tournament names repeat every year, so a
 * local entry may only describe a sheet row from the same calendar year --
 * otherwise a 2026 row would pick up the 2027 event's end date and slug.
 */
export function findLocalEventForSheetRow(localSchedule, row, normalizeName) {
  const name = normalizeName(row.eventName);
  const year = String(row.startDate).slice(0, 4);
  return localSchedule.find((event) =>
    normalizeName(event.name) === name && String(event.startDate).slice(0, 4) === year,
  ) ?? null;
}

/** Local events that start after the last event the sheet knows about. */
export function selectEventsBeyondSheet(localSchedule, sheetRows) {
  const lastSheetDate = sheetRows.reduce((latest, row) => (row.startDate > latest ? row.startDate : latest), "");
  return localSchedule
    .filter((event) => event.startDate > lastSheetDate)
    .sort((left, right) => left.startDate.localeCompare(right.startDate));
}

/**
 * True when the stats already on disk came from the PGA Tour API more recently
 * than the sheet was exported. The sheet must not replace them.
 */
export function shouldKeepExistingStats(existingMeta, sheetExportDate) {
  if (existingMeta?.source !== "pga-tour-api-fallback" || !existingMeta.exportDate) return false;
  return !sheetExportDate || existingMeta.exportDate > sheetExportDate;
}
