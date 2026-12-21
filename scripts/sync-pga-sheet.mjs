import { createSign } from "node:crypto";
import { readFileSync } from "node:fs";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  findLocalEventForSheetRow,
  selectEventsBeyondSheet,
  shouldKeepExistingStats,
} from "./lib/pga-sheet-carryover.mjs";

const REQUIRED_COLUMNS = [
  { key: "rank", label: "Rank" },
  { key: "player", label: "Player" },
  { key: "modelScore", label: "Model Score" },
  { key: "sgTotal", label: "SG Total" },
  { key: "sgOtt", label: "SG OTT" },
  { key: "sgApp", label: "SG APP" },
  { key: "sgAtg", label: "SG ATG" },
  { key: "sgPutt", label: "SG PUTT" },
];

const SECTION_CONFIG = [
  {
    title: "POWER RANKINGS",
    slug: "power-rankings",
    outputPath: "public/data/pga/power-rankings.json",
  },
  {
    title: "CURRENT TOURNAMENT MODEL",
    slug: "current-tournament",
    outputPath: "public/data/pga/current-tournament.json",
  },
  {
    title: "NEXT WEEK TOURNAMENT MODEL",
    slug: "next-tournament",
    outputPath: "public/data/pga/next-tournament.json",
  },
];

const TOKEN_URL = "https://oauth2.googleapis.com/token";
const SHEETS_SCOPE = "https://www.googleapis.com/auth/spreadsheets.readonly";
const SITE_OUTPUT_TAB_NAME = "SITE OUTPUT";
const SCHEDULE_TAB_NAME = "2026 Schedule DG";
const COURSE_WEIGHTS_TAB_NAME = "Course Weights";
const COURSE_STATS_TAB_NAME = "Course Stats DG";
const TREND_TABLE_TAB_NAME = "TrendTable";
const PLAYER_STATS_MASTER_TAB_NAME = "PGA Stats Master";

const COURSE_WEIGHT_FALLBACK_DEFAULTS = {
  sgTotal: 0.3,
  sgOTT: 0.15,
  sgApp: 0.2,
  sgAtG: 0.1,
  sgPutt: 0.15,
  drivingAccuracy: 0.03,
  bogeyAvoidance: 0.04,
  birdieBogeyRatio: 0.03,
};

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const repoRoot = path.resolve(__dirname, "..");

function normalizeCell(value) {
  return String(value ?? "")
    .replace(/\u00a0/g, " ")
    .trim()
    .replace(/\s+/g, " ")
    .toUpperCase();
}

function normalizeEventKey(value) {
  return String(value ?? "")
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/\u00a0/g, " ")
    .replace(/\[.*?\]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

function decodeHtmlEntities(value) {
  return String(value ?? "")
    .replace(/&amp;/gi, "&")
    .replace(/&nbsp;/gi, " ")
    .replace(/&#39;/g, "'")
    .replace(/&quot;/gi, "\"");
}

function normalizeLooseKey(value) {
  return decodeHtmlEntities(value)
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/\u00a0/g, " ")
    .replace(/\[.*?\]/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

function roundWeight(value) {
  return Number.parseFloat(value.toFixed(6));
}

function parseNumberCell(value) {
  if (value == null || value === "") return null;
  const numeric = Number.parseFloat(String(value).trim());
  return Number.isFinite(numeric) ? numeric : null;
}

function parsePercentCell(value, asFraction = false) {
  if (value == null || value === "") return null;
  const numeric = Number.parseFloat(String(value).replace(/%/g, "").trim());
  if (!Number.isFinite(numeric)) return null;
  return asFraction ? numeric / 100 : numeric;
}

function convertLastFirstName(value) {
  const text = String(value ?? "").trim();
  if (!text.includes(",")) return text || null;
  const [last, first] = text.split(",", 2);
  const combined = `${String(first ?? "").trim()} ${String(last ?? "").trim()}`.trim();
  return combined || null;
}

function isBlankRow(row) {
  return row.every((cell) => String(cell ?? "").trim() === "");
}

function base64UrlEncode(value) {
  const buffer = Buffer.isBuffer(value) ? value : Buffer.from(String(value));
  return buffer.toString("base64url");
}

function signJwt(unsignedToken, privateKey) {
  const signer = createSign("RSA-SHA256");
  signer.update(unsignedToken);
  signer.end();
  return signer.sign(privateKey, "base64url");
}

async function getAccessToken(serviceAccount) {
  const issuedAt = Math.floor(Date.now() / 1000);
  const header = { alg: "RS256", typ: "JWT" };
  const payload = {
    iss: serviceAccount.client_email,
    scope: SHEETS_SCOPE,
    aud: TOKEN_URL,
    exp: issuedAt + 3600,
    iat: issuedAt,
  };

  const unsignedToken = `${base64UrlEncode(JSON.stringify(header))}.${base64UrlEncode(JSON.stringify(payload))}`;
  const assertion = `${unsignedToken}.${signJwt(unsignedToken, serviceAccount.private_key)}`;

  const response = await fetch(TOKEN_URL, {
    method: "POST",
    headers: {
      "Content-Type": "application/x-www-form-urlencoded",
    },
    body: new URLSearchParams({
      grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
      assertion,
    }),
  });

  if (!response.ok) {
    const detail = await response.text();
    throw new Error(`Google OAuth token request failed (${response.status}): ${detail}`);
  }

  const data = await response.json();
  if (!data.access_token) {
    throw new Error("Google OAuth token response did not include an access token.");
  }

  return data.access_token;
}

async function fetchSheetRowsViaApi(sheetId, tabName, accessToken) {
  const range = encodeURIComponent(tabName);
  const url = `https://sheets.googleapis.com/v4/spreadsheets/${sheetId}/values/${range}?majorDimension=ROWS`;
  const response = await fetch(url, {
    headers: {
      Authorization: `Bearer ${accessToken}`,
    },
  });

  if (!response.ok) {
    const detail = await response.text();
    throw new Error(`Google Sheets request failed (${response.status}): ${detail}`);
  }

  const data = await response.json();
  return Array.isArray(data.values) ? data.values : [];
}

async function fetchSheetRowsViaPublicCsv(sheetId, tabName) {
  const url = `https://docs.google.com/spreadsheets/d/${sheetId}/gviz/tq?tqx=out:csv&sheet=${encodeURIComponent(tabName)}`;
  const response = await fetch(url);

  if (!response.ok) {
    const detail = await response.text();
    throw new Error(`Public Google Sheets CSV request failed (${response.status}): ${detail}`);
  }

  const csvText = await response.text();
  return parseCsv(csvText);
}

function parseCsv(text) {
  const rows = [];
  let currentRow = [];
  let currentCell = "";
  let inQuotes = false;

  for (let index = 0; index < text.length; index += 1) {
    const char = text[index];
    const nextChar = text[index + 1];

    if (char === "\"") {
      if (inQuotes && nextChar === "\"") {
        currentCell += "\"";
        index += 1;
      } else {
        inQuotes = !inQuotes;
      }
      continue;
    }

    if (char === "," && !inQuotes) {
      currentRow.push(currentCell);
      currentCell = "";
      continue;
    }

    if ((char === "\n" || char === "\r") && !inQuotes) {
      if (char === "\r" && nextChar === "\n") {
        index += 1;
      }
      currentRow.push(currentCell);
      rows.push(currentRow);
      currentRow = [];
      currentCell = "";
      continue;
    }

    currentCell += char;
  }

  if (currentCell.length > 0 || currentRow.length > 0) {
    currentRow.push(currentCell);
    rows.push(currentRow);
  }

  return rows;
}

async function loadSheetRows(sheetId, tabName, serviceAccount) {
  if (serviceAccount) {
    const accessToken = await getAccessToken(serviceAccount);
    return fetchSheetRowsViaApi(sheetId, tabName, accessToken);
  }

  return fetchSheetRowsViaPublicCsv(sheetId, tabName);
}

function parseTrendRows(rows) {
  if (rows.length < 2) return [];

  return rows
    .slice(1)
    .map((row) => {
      if (!row || row[0] == null) return null;
      const playerName = row[10] ? String(row[10]).trim() : convertLastFirstName(row[0]);
      const trendRank = parseNumberCell(row[2]);
      if (!playerName || trendRank == null) return null;
      return { "Player Name": playerName, TrendRank: trendRank };
    })
    .filter((row) => row != null);
}

function buildTrendIndex(rows) {
  const index = new Map();
  rows.forEach((row) => {
    const key = normalizeLooseKey(row["Player Name"]);
    if (key && !index.has(key)) {
      index.set(key, row.TrendRank);
    }
  });
  return index;
}

function buildHeaderIndexMap(headerRow) {
  const normalizedHeader = headerRow.map((cell) => normalizeCell(cell));
  const indexMap = {};

  for (const column of REQUIRED_COLUMNS) {
    const index = normalizedHeader.findIndex((cell) => cell === normalizeCell(column.label));
    if (index === -1) {
      throw new Error(`Missing required column "${column.label}" in SITE OUTPUT.`);
    }
    indexMap[column.key] = index;
  }

  return indexMap;
}

function parseRank(value, fallbackRank) {
  const numeric = Number.parseInt(String(value ?? "").trim(), 10);
  return Number.isFinite(numeric) ? numeric : fallbackRank;
}

function findSectionStartIndexes(rows) {
  const startIndexBySlug = new Map();

  rows.forEach((row, index) => {
    const firstNonEmptyCell = row.find((cell) => String(cell ?? "").trim() !== "");
    const normalized = normalizeCell(firstNonEmptyCell);
    const section = SECTION_CONFIG.find((entry) => normalizeCell(entry.title) === normalized);
    if (section) {
      startIndexBySlug.set(section.slug, index);
    }
  });

  return startIndexBySlug;
}

function parseSectionFromExplicitHeaders(rows, section, sectionStartIndex, sectionEndIndex) {
  const slice = rows.slice(sectionStartIndex, sectionEndIndex);
  if (slice.length === 0) {
    throw new Error(`Section "${section.title}" is empty.`);
  }

  const headerRowIndex = slice.findIndex((row) => {
    const normalized = row.map((cell) => normalizeCell(cell));
    return REQUIRED_COLUMNS.every((column) => normalized.includes(normalizeCell(column.label)));
  });

  if (headerRowIndex === -1) {
    throw new Error(`Could not find the column header row for "${section.title}".`);
  }

  const headerRow = slice[headerRowIndex];
  const indexMap = buildHeaderIndexMap(headerRow);
  const dataRows = slice.slice(headerRowIndex + 1).filter((row) => !isBlankRow(row));

  const rowsOut = dataRows
    .map((row, rowIndex) => {
      const player = String(row[indexMap.player] ?? "").trim();
      const modelScore = String(row[indexMap.modelScore] ?? "").trim();

      if (!player && !modelScore) {
        return null;
      }

      return {
        rank: parseRank(row[indexMap.rank], rowIndex + 1),
        player,
        modelScore,
        sgTotal: String(row[indexMap.sgTotal] ?? "").trim(),
        sgOtt: String(row[indexMap.sgOtt] ?? "").trim(),
        sgApp: String(row[indexMap.sgApp] ?? "").trim(),
        sgAtg: String(row[indexMap.sgAtg] ?? "").trim(),
        sgPutt: String(row[indexMap.sgPutt] ?? "").trim(),
      };
    })
    .filter(Boolean);

  // Return raw rows only — tournament identity is determined separately via
  // the schedule and independently validated against the sheet's embedded date.
  return rowsOut;
}

function extractRepeatedTables(rows) {
  const tables = [];

  for (let index = 0; index < rows.length; index += 1) {
    const row = rows[index];
    const firstNonEmptyCell = row.find((cell) => String(cell ?? "").trim() !== "");
    if (normalizeCell(firstNonEmptyCell) !== "PLAYER") continue;

    const tableRows = [];
    for (let dataIndex = index + 1; dataIndex < rows.length; dataIndex += 1) {
      const dataRow = rows[dataIndex];
      const nextFirstNonEmpty = dataRow.find((cell) => String(cell ?? "").trim() !== "");
      const normalizedNext = normalizeCell(nextFirstNonEmpty);

      if (normalizedNext === "PLAYER") {
        index = dataIndex - 1;
        break;
      }

      if (isBlankRow(dataRow)) {
        continue;
      }

      const rankValue = String(dataRow[0] ?? "").trim();
      const playerValue = String(dataRow[1] ?? "").trim();
      const modelScoreValue = String(dataRow[2] ?? "").trim();

      if (!rankValue && !playerValue && !modelScoreValue) {
        continue;
      }

      const rank = Number.parseInt(rankValue, 10);
      if (!Number.isFinite(rank) || !playerValue) {
        continue;
      }

      tableRows.push({
        rank,
        player: playerValue,
        modelScore: modelScoreValue,
        sgTotal: String(dataRow[3] ?? "").trim(),
        sgOtt: String(dataRow[4] ?? "").trim(),
        sgApp: String(dataRow[5] ?? "").trim(),
        sgAtg: String(dataRow[6] ?? "").trim(),
        sgPutt: String(dataRow[7] ?? "").trim(),
      });
    }

    if (tableRows.length > 0) {
      tables.push(tableRows);
    }
  }

  return tables;
}

function parseReferenceDate(rows) {
  const datePattern = /\b(\d{1,2})\/(\d{1,2})\/(\d{4})\b/;

  for (const row of rows.slice(0, 8)) {
    for (const cell of row) {
      const match = String(cell ?? "").match(datePattern);
      if (!match) continue;

      const month = match[1].padStart(2, "0");
      const day = match[2].padStart(2, "0");
      const year = match[3];
      return `${year}-${month}-${day}`;
    }
  }

  return new Date().toISOString().slice(0, 10);
}

function mapRepeatedTablesToSections(rows) {
  const tables = extractRepeatedTables(rows);
  if (tables.length < 3) {
    throw new Error(`Expected 3 repeated player tables in SITE OUTPUT, found ${tables.length}.`);
  }

  // Return a map of section slug → raw player rows (no tournament identity attached)
  return Object.fromEntries(
    SECTION_CONFIG.map((section, index) => [section.slug, tables[index] ?? []])
  );
}

/**
 * Parse the SITE OUTPUT sheet rows into raw player rows keyed by section slug.
 * Tournament identity is NOT applied here — it is determined separately from
 * the schedule and validated against the sheet's own embedded date.
 *
 * Returns: { "power-rankings": [...], "current-tournament": [...], "next-tournament": [...] }
 */
function parseSiteOutputRows(rows) {
  const sectionStartIndexes = findSectionStartIndexes(rows);

  if (sectionStartIndexes.size === SECTION_CONFIG.length) {
    return Object.fromEntries(
      SECTION_CONFIG.map((section, index) => {
        const sectionStartIndex = sectionStartIndexes.get(section.slug);
        const nextSection = SECTION_CONFIG[index + 1];
        const sectionEndIndex = nextSection ? sectionStartIndexes.get(nextSection.slug) : rows.length;

        if (typeof sectionStartIndex !== "number" || typeof sectionEndIndex !== "number") {
          throw new Error(`Could not determine bounds for "${section.title}".`);
        }

        return [section.slug, parseSectionFromExplicitHeaders(rows, section, sectionStartIndex, sectionEndIndex)];
      })
    );
  }

  return mapRepeatedTablesToSections(rows);
}

function toSlug(value) {
  return normalizeEventKey(value).replace(/\s+/g, "-");
}

function readLocalSchedule() {
  const localSchedulePath = path.resolve(repoRoot, "src/data/pga/schedule.json");
  return JSON.parse(readFileSync(localSchedulePath, "utf8"));
}

function readExistingStatsMeta() {
  try {
    return JSON.parse(readFileSync(path.resolve(repoRoot, "public/data/pga/player-stats-meta.json"), "utf8"));
  } catch {
    return null;
  }
}

function parseScheduleRows(rows) {
  if (rows.length < 2) {
    throw new Error(`The "${SCHEDULE_TAB_NAME}" tab returned no schedule rows.`);
  }

  const headers = rows[0].map((cell) => String(cell ?? "").trim());
  const headerIndex = Object.fromEntries(headers.map((header, index) => [header, index]));
  const localSchedule = readLocalSchedule();

  const scheduleRows = rows
    .slice(1)
    .map((row) => ({
      startDate: String(row[headerIndex.start_date] ?? "").trim(),
      season: Number.parseInt(String(row[headerIndex.season] ?? "0"), 10),
      tour: String(row[headerIndex.tour] ?? "").trim(),
      eventName: String(row[headerIndex.event_name] ?? "").trim().replace(/\u00a0/g, " "),
      country: String(row[headerIndex.country] ?? "").trim(),
      course: String(row[headerIndex.course] ?? "").trim(),
      status: String(row[headerIndex.status] ?? "").trim(),
      winner: String(row[headerIndex.winner] ?? "").trim(),
    }))
    .filter((row) => row.startDate && row.eventName)
    .filter((row) => row.tour.includes("pga") || row.tour === "major")
    .sort((left, right) => left.startDate.localeCompare(right.startDate));

  const sheetEvents = scheduleRows.map((row) => {
    const localEntry = findLocalEventForSheetRow(localSchedule, row, normalizeEventKey);
    const eventType = localEntry?.eventType ?? deriveEventType(row);

    return {
      id: localEntry?.id ?? toSlug(row.eventName),
      slug: localEntry?.slug ?? toSlug(row.eventName),
      name: localEntry?.name ?? row.eventName,
      shortName: localEntry?.shortName ?? row.eventName,
      courseName: localEntry?.courseName ?? row.course,
      location: localEntry?.location ?? row.country,
      startDate: row.startDate,
      endDate: localEntry?.endDate ?? row.startDate,
      dateLabel: formatScheduleDateLabel(row.startDate, localEntry?.endDate ?? row.startDate),
      eventType,
      category: mapEventTypeToCategory(eventType),
      status: row.status,
      winner: row.winner,
      dataFile: localEntry?.dataFile ?? "",
      sourceTour: row.tour,
      sourceCountry: row.country,
    };
  });

  // Keep next season's events the sheet does not list yet, so the site can
  // roll over in January without anyone editing the sheet first.
  const today = getTodayDate();
  const laterEvents = selectEventsBeyondSheet(localSchedule, scheduleRows).map((event) => ({
    id: event.id,
    slug: event.slug,
    name: event.name,
    shortName: event.shortName,
    courseName: event.courseName,
    location: event.location,
    startDate: event.startDate,
    endDate: event.endDate,
    dateLabel: formatScheduleDateLabel(event.startDate, event.endDate),
    eventType: event.eventType,
    category: mapEventTypeToCategory(event.eventType),
    status: event.endDate < today ? "complete" : event.startDate <= today ? "active" : "upcoming",
    winner: "",
    dataFile: event.dataFile ?? "",
    sourceTour: "pga",
    sourceCountry: "",
  }));

  return [...sheetEvents, ...laterEvents];
}

function deriveEventType(row) {
  if (row.tour === "major") return "Major Championship";
  if (normalizeEventKey(row.eventName).includes("cadillac championship")) return "WGC";
  return "PGA TOUR Event";
}

function mapEventTypeToCategory(eventType) {
  if (eventType === "Major Championship") return "major";
  if (eventType === "WGC") return "wgc";
  if (eventType === "Signature Event") return "signature";
  return "standard";
}

function formatScheduleDateLabel(startDate, endDate) {
  const start = new Date(`${startDate}T00:00:00Z`);
  const end = new Date(`${endDate}T00:00:00Z`);

  const startMonth = start.toLocaleString("en-US", { month: "short", timeZone: "UTC" });
  const endMonth = end.toLocaleString("en-US", { month: "short", timeZone: "UTC" });
  const startDay = start.getUTCDate();
  const endDay = end.getUTCDate();

  if (startMonth === endMonth) {
    return `${startMonth} ${startDay}-${endDay}`;
  }

  return `${startMonth} ${startDay} - ${endMonth} ${endDay}`;
}

/**
 * Extract the date embedded in the Google Sheet's SITE OUTPUT header rows.
 * This date reflects when the sheet was last updated/published, not today.
 * Returns null when no date is found.
 */
function extractSheetReferenceDate(rows) {
  const datePattern = /\b(\d{1,2})\/(\d{1,2})\/(\d{4})\b/;
  for (const row of rows.slice(0, 8)) {
    for (const cell of row) {
      const match = String(cell ?? "").match(datePattern);
      if (!match) continue;
      const month = match[1].padStart(2, "0");
      const day = match[2].padStart(2, "0");
      const year = match[3];
      return `${year}-${month}-${day}`;
    }
  }
  return null;
}

/**
 * Determine what tournament the Google Sheet's rows represent, independently
 * of the schedule-derived expected tournament.
 *
 * Returns:
 *   { sheetDate, sheetTournamentEntry } where sheetTournamentEntry is the
 *   schedule entry whose window contains sheetDate, or null when not found.
 *
 * This value is derived solely from the sheet's own embedded date, not from
 * today's date. It answers: "Which tournament was in progress on the date
 * the sheet was last edited?"
 */
function getSheetTournamentIdentity(siteOutputRows, scheduleRows) {
  const sheetDate = extractSheetReferenceDate(siteOutputRows);
  if (!sheetDate) {
    return { sheetDate: null, sheetTournamentEntry: null };
  }

  // Find the schedule entry whose tournament window contains sheetDate.
  // A tournament's "window" is startDate through endDate (inclusive).
  // Fall back to the nearest upcoming entry whose startDate <= sheetDate + 7 days
  // to handle sheets updated the week before or during a tournament.
  const normalize = (s) => s.toLowerCase().replace(/\s+/g, " ").trim();

  // First try: tournament that started before/on sheetDate and ends after it
  let entry = scheduleRows.find(
    (e) => e.startDate <= sheetDate && (e.endDate ?? e.startDate) >= sheetDate
  );

  // Second try: most recent tournament that started before sheetDate
  if (!entry) {
    const pastOrCurrent = scheduleRows.filter((e) => e.startDate <= sheetDate);
    entry = pastOrCurrent.at(-1) ?? null;
  }

  return { sheetDate, sheetTournamentEntry: entry ?? null };
}

/**
 * Validate that the sheet's independently-derived tournament identity matches
 * the schedule-expected tournament.
 *
 * Throws when:
 *  - The sheet has no embedded date (cannot verify freshness)
 *  - The sheet date is older than maxAgeDays from today
 *  - The sheet's tournament entry does not match the expected entry
 *  - The sheet's tournament name/course differs from the expected event
 *
 * Returns the sheetDate when valid so callers can embed it as sourceReferenceDate.
 */
function validateSheetIdentity(sheetDate, sheetTournamentEntry, expectedEntry, maxAgeDays = 14) {
  const normalize = (s) => (s ?? "").toLowerCase().replace(/\s+/g, " ").trim();

  if (!sheetDate) {
    throw new Error(
      `Cannot validate sheet freshness: no date found in SITE OUTPUT header.\n` +
        `Expected tournament: "${expectedEntry.name}" (${expectedEntry.startDate}).\n` +
        `Refusing to publish rows without a verifiable sheet date.`
    );
  }

  // Freshness check: reject sheets older than maxAgeDays from today
  const today = getTodayDate();
  const sheetDateMs = new Date(sheetDate + "T00:00:00Z").getTime();
  const todayMs = new Date(today + "T00:00:00Z").getTime();
  const ageInDays = (todayMs - sheetDateMs) / (1000 * 60 * 60 * 24);
  if (ageInDays > maxAgeDays) {
    throw new Error(
      `Sheet is too stale to publish as "${expectedEntry.name}".\n` +
        `  Sheet date: ${sheetDate} (${Math.round(ageInDays)} days ago)\n` +
        `  Maximum allowed age: ${maxAgeDays} days\n` +
        `  Expected tournament: "${expectedEntry.name}" (starts ${expectedEntry.startDate})\n` +
        `Refusing to relabel stale rows with the current tournament's name.`
    );
  }

  // Identity check: the sheet's identified tournament must match the expected one
  if (!sheetTournamentEntry) {
    throw new Error(
      `Cannot map sheet date "${sheetDate}" to any schedule entry.\n` +
        `Expected tournament: "${expectedEntry.name}" (${expectedEntry.startDate}).\n` +
        `Refusing to publish rows without a verifiable source tournament.`
    );
  }

  if (normalize(sheetTournamentEntry.name) !== normalize(expectedEntry.name)) {
    throw new Error(
      `Sheet tournament identity does not match expected tournament.\n` +
        `  Sheet date: ${sheetDate} → sheet tournament: "${sheetTournamentEntry.name}"\n` +
        `  Expected tournament (from today's schedule): "${expectedEntry.name}"\n` +
        `The sheet rows belong to a different tournament. Refusing to relabel them.`
    );
  }

  return sheetDate;
}

/**
 * Build a tournament model payload with full source metadata.
 * When sourceValidated is true, rows are included.
 * When sourceValidated is false, rows are empty and modelAvailable is false.
 */
function buildTournamentPayload({
  section,
  title,
  scheduleEntry,
  rows,
  sourceValidated,
  sourceTournamentName,
  sourceReferenceDate,
  modelNote,
}) {
  return {
    section,
    title,
    tournamentName: scheduleEntry?.name ?? "",
    courseName: scheduleEntry?.courseName ?? "",
    tournamentId: scheduleEntry?.id ?? null,
    startDate: scheduleEntry?.startDate ?? null,
    endDate: scheduleEntry?.endDate ?? null,
    generatedAt: new Date().toISOString(),
    modelAvailable: sourceValidated && rows.length > 0,
    modelSource: "google-sheet",
    sourceTournamentName: sourceValidated ? sourceTournamentName : null,
    sourceReferenceDate: sourceValidated ? sourceReferenceDate : null,
    sourceValidated,
    modelNote: modelNote ?? null,
    rows: sourceValidated ? rows : [],
  };
}

/**
 * Validate a fully-constructed tournament model file before writing.
 *
 * Guards against the specific regression pattern:
 *   Before: modelAvailable=false, rows=0
 *   After:  modelAvailable missing/true, rows>0, sourceValidated missing
 *
 * Also rejects:
 *  - modelAvailable=true with no sourceValidated=true
 *  - non-empty rows with sourceValidated=false
 *  - missing tournamentId/startDate/endDate
 *  - tournamentName mismatch vs schedule
 *  - cross-check with current-field.json when available
 */
function validateTournamentPayload(payload, scheduleContext, currentFieldPath) {
  const { currentUpcoming, nextWeek } = scheduleContext;
  const normalize = (s) => (s ?? "").toLowerCase().replace(/\s+/g, " ").trim();

  const expectedBySlug = {
    "power-rankings": currentUpcoming,
    "current-tournament": currentUpcoming,
    "next-tournament": nextWeek,
  };
  const expectedEntry = expectedBySlug[payload.section];

  // Required structural fields
  if (!payload.tournamentId) {
    throw new Error(`${payload.section}.json is missing tournamentId.`);
  }
  if (!payload.startDate || !payload.endDate) {
    throw new Error(`${payload.section}.json is missing startDate or endDate.`);
  }

  // tournamentName must match the schedule entry
  if (!expectedEntry) {
    throw new Error(`No schedule entry found for section "${payload.section}".`);
  }
  if (!payload.tournamentName || normalize(payload.tournamentName) !== normalize(expectedEntry.name)) {
    throw new Error(
      `${payload.section}.json tournamentName "${payload.tournamentName}" does not match schedule entry "${expectedEntry.name}".`
    );
  }

  // Rows must be empty when sourceValidated is not true
  const hasRows = Array.isArray(payload.rows) && payload.rows.length > 0;
  if (hasRows && !payload.sourceValidated) {
    throw new Error(
      `${payload.section}.json has ${payload.rows.length} rows but sourceValidated is not true.\n` +
        `Rows cannot be published without independent source validation.\n` +
        `This prevents stale rows from being relabeled with the current tournament's name.`
    );
  }

  // modelAvailable must be consistent with rows and sourceValidated
  if (payload.modelAvailable === true && (!payload.sourceValidated || !hasRows)) {
    throw new Error(
      `${payload.section}.json has modelAvailable=true but sourceValidated=${payload.sourceValidated} and rows=${payload.rows?.length ?? 0}. Inconsistent.`
    );
  }
  if (hasRows && payload.modelAvailable !== true) {
    throw new Error(
      `${payload.section}.json has ${payload.rows.length} rows but modelAvailable is not true.`
    );
  }

  // Cross-check current-tournament against current-field.json
  if (payload.section === "current-tournament" && currentFieldPath) {
    try {
      const fieldData = JSON.parse(readFileSync(currentFieldPath, "utf8"));
      const fieldTournament = fieldData.tournament ?? "";
      if (fieldTournament && normalize(fieldTournament) !== normalize(payload.tournamentName)) {
        throw new Error(
          `current-tournament.json tournamentName "${payload.tournamentName}" does not match current-field.json tournament "${fieldTournament}".`
        );
      }
    } catch (fieldError) {
      if (fieldError.code === "ENOENT") {
        console.warn(`Warning: current-field.json not found; skipping field cross-check.`);
      } else {
        throw fieldError;
      }
    }
  }
}
function buildScheduleContext(scheduleRows, referenceDate) {
  // Find the current/upcoming tournament: the first scheduled entry whose
  // startDate is on or after today. "Upcoming" includes a tournament that
  // starts today or in the future; completed tournaments are excluded.
  const currentUpcoming = scheduleRows.find((entry) => entry.startDate >= referenceDate) ?? scheduleRows.at(-1) ?? null;
  const nextWeek = currentUpcoming
    ? scheduleRows.find((entry) => entry.startDate > currentUpcoming.startDate) ?? null
    : null;

  return {
    currentUpcoming,
    nextWeek,
  };
}

/**
 * Return today's date in YYYY-MM-DD format using the system clock.
 * We deliberately ignore any date embedded in the Google Sheet because that
 * date reflects the last time someone updated the sheet — it can be weeks or
 * months stale, causing buildScheduleContext to identify the wrong tournament.
 */
function getTodayDate() {
  return new Date().toISOString().slice(0, 10);
}

function parseCourseStatsRows(rows) {
  if (rows.length < 2) {
    return [];
  }

  const headers = rows[0].map((cell) => String(cell ?? "").trim());
  const headerIndex = Object.fromEntries(headers.map((header, index) => [header, index]));

  return rows
    .slice(1)
    .map((row) => ({
      course: decodeHtmlEntities(String(row[headerIndex.course] ?? "").trim()),
      puttSg: parseNumberCell(row[headerIndex.putt_sg]),
      argSg: parseNumberCell(row[headerIndex.arg_sg]),
      appSg: parseNumberCell(row[headerIndex.app_sg]),
      ottSg: parseNumberCell(row[headerIndex.ott_sg]),
      drivingAccuracy: parseNumberCell(row[headerIndex.adj_driving_accuracy]),
    }))
    .filter((row) => row.course);
}

function parseCourseWeightRows(rows) {
  if (rows.length < 2) {
    return [];
  }

  const headers = rows[0].map((cell) => String(cell ?? "").trim());
  const headerIndex = Object.fromEntries(headers.map((header, index) => [header, index]));

  return rows
    .slice(1)
    .map((row) => ({
      label: String(row[headerIndex["Tournament Name"]] ?? "").trim(),
      notes: String(row[headerIndex.Notes] ?? "").trim(),
      weights: {
        sgTotal: parseNumberCell(row[headerIndex["SG Total"]]),
        sgOTT: parseNumberCell(row[headerIndex["SG Off Tee"]]),
        sgApp: parseNumberCell(row[headerIndex["SG Approach"]]),
        sgAtG: parseNumberCell(row[headerIndex["SG Around Green"]]),
        sgPutt: parseNumberCell(row[headerIndex["SG Putting"]]),
        drivingAccuracy: parseNumberCell(row[headerIndex["Driving Accuracy"]]),
        bogeyAvoidance: parseNumberCell(row[headerIndex["Bogey Avoidance"]]),
        birdieBogeyRatio: parseNumberCell(row[headerIndex["Birdie/Bogey Ratio"]]),
      },
    }))
    .filter((row) => row.label);
}

function getDefaultCourseWeights(courseWeightRows) {
  const defaultRow = courseWeightRows.find((row) => normalizeEventKey(row.label) === "default");

  return {
    sgTotal: defaultRow?.weights.sgTotal ?? COURSE_WEIGHT_FALLBACK_DEFAULTS.sgTotal,
    sgOTT: defaultRow?.weights.sgOTT ?? COURSE_WEIGHT_FALLBACK_DEFAULTS.sgOTT,
    sgApp: defaultRow?.weights.sgApp ?? COURSE_WEIGHT_FALLBACK_DEFAULTS.sgApp,
    sgAtG: defaultRow?.weights.sgAtG ?? COURSE_WEIGHT_FALLBACK_DEFAULTS.sgAtG,
    sgPutt: defaultRow?.weights.sgPutt ?? COURSE_WEIGHT_FALLBACK_DEFAULTS.sgPutt,
    drivingAccuracy: defaultRow?.weights.drivingAccuracy ?? COURSE_WEIGHT_FALLBACK_DEFAULTS.drivingAccuracy,
    bogeyAvoidance: defaultRow?.weights.bogeyAvoidance ?? COURSE_WEIGHT_FALLBACK_DEFAULTS.bogeyAvoidance,
    birdieBogeyRatio: defaultRow?.weights.birdieBogeyRatio ?? COURSE_WEIGHT_FALLBACK_DEFAULTS.birdieBogeyRatio,
  };
}

function scoreCourseMatch(targetKey, candidateKey) {
  if (!targetKey || !candidateKey) return 0;
  if (targetKey === candidateKey) return 100;
  if (targetKey.includes(candidateKey) || candidateKey.includes(targetKey)) return 80;

  const targetTokens = new Set(targetKey.split(" ").filter(Boolean));
  const candidateTokens = new Set(candidateKey.split(" ").filter(Boolean));
  let overlap = 0;

  targetTokens.forEach((token) => {
    if (candidateTokens.has(token)) overlap += 1;
  });

  if (overlap === 0) return 0;
  return overlap / Math.max(targetTokens.size, candidateTokens.size);
}

function findBestCourseStatsRow(courseName, courseStatsRows) {
  const targetKey = normalizeLooseKey(courseName);
  let bestRow = null;
  let bestScore = 0;

  for (const row of courseStatsRows) {
    const score = scoreCourseMatch(targetKey, normalizeLooseKey(row.course));
    if (score > bestScore) {
      bestScore = score;
      bestRow = row;
    }
  }

  return bestScore >= 0.4 ? bestRow : null;
}

function normalizeToRange(value, min, max, nextMin, nextMax) {
  if (!Number.isFinite(value) || !Number.isFinite(min) || !Number.isFinite(max)) {
    return nextMin;
  }

  if (max === min) {
    return (nextMin + nextMax) / 2;
  }

  const ratio = (value - min) / (max - min);
  return nextMin + ratio * (nextMax - nextMin);
}

function normalizeVector(vector) {
  const total = Object.values(vector).reduce((sum, value) => sum + value, 0);
  if (total <= 0) return vector;

  return Object.fromEntries(
    Object.entries(vector).map(([key, value]) => [key, value / total]),
  );
}

function calculateDerivedCourseWeights(courseName, courseStatsRows, defaultWeights) {
  const matchedCourse = findBestCourseStatsRow(courseName, courseStatsRows);
  if (!matchedCourse) {
    return Object.fromEntries(
      Object.entries(defaultWeights).map(([key, value]) => [key, roundWeight(value)]),
    );
  }

  const rawComponents = {
    sgOTT: Math.abs(matchedCourse.ottSg ?? 0),
    sgApp: Math.abs(matchedCourse.appSg ?? 0),
    sgAtG: Math.abs(matchedCourse.argSg ?? 0),
    sgPutt: Math.abs(matchedCourse.puttSg ?? 0),
  };

  const normalizedComponents = normalizeVector(rawComponents);
  const rawSgBlock = normalizeVector({
    sgTotal: (normalizedComponents.sgOTT + normalizedComponents.sgApp + normalizedComponents.sgAtG + normalizedComponents.sgPutt) / 4,
    sgOTT: normalizedComponents.sgOTT,
    sgApp: normalizedComponents.sgApp,
    sgAtG: normalizedComponents.sgAtG,
    sgPutt: normalizedComponents.sgPutt,
  });

  const defaultSgBlock = normalizeVector({
    sgTotal: defaultWeights.sgTotal,
    sgOTT: defaultWeights.sgOTT,
    sgApp: defaultWeights.sgApp,
    sgAtG: defaultWeights.sgAtG,
    sgPutt: defaultWeights.sgPutt,
  });

  const blendedSgBlock = normalizeVector({
    sgTotal: rawSgBlock.sgTotal * 0.6 + defaultSgBlock.sgTotal * 0.4,
    sgOTT: rawSgBlock.sgOTT * 0.6 + defaultSgBlock.sgOTT * 0.4,
    sgApp: rawSgBlock.sgApp * 0.6 + defaultSgBlock.sgApp * 0.4,
    sgAtG: rawSgBlock.sgAtG * 0.6 + defaultSgBlock.sgAtG * 0.4,
    sgPutt: rawSgBlock.sgPutt * 0.6 + defaultSgBlock.sgPutt * 0.4,
  });

  const drivingAccuracyValues = courseStatsRows
    .map((row) => row.drivingAccuracy)
    .filter((value) => typeof value === "number" && Number.isFinite(value));
  const minAccuracy = Math.min(...drivingAccuracyValues);
  const maxAccuracy = Math.max(...drivingAccuracyValues);
  const drivingAccuracy = normalizeToRange(matchedCourse.drivingAccuracy ?? minAccuracy, minAccuracy, maxAccuracy, 0.02, 0.06);

  const bogeyAvoidance = 0.03;
  const birdieBogeyRatio = 0.03;
  const sgBudget = 1 - drivingAccuracy - bogeyAvoidance - birdieBogeyRatio;

  return {
    sgTotal: roundWeight(blendedSgBlock.sgTotal * sgBudget),
    sgOTT: roundWeight(blendedSgBlock.sgOTT * sgBudget),
    sgApp: roundWeight(blendedSgBlock.sgApp * sgBudget),
    sgAtG: roundWeight(blendedSgBlock.sgAtG * sgBudget),
    sgPutt: roundWeight(blendedSgBlock.sgPutt * sgBudget),
    drivingAccuracy: roundWeight(drivingAccuracy),
    bogeyAvoidance: roundWeight(bogeyAvoidance),
    birdieBogeyRatio: roundWeight(birdieBogeyRatio),
  };
}

function buildCourseWeightsFeed(scheduleRows, courseStatsRows, courseWeightRowsRaw) {
  const parsedCourseWeightRows = parseCourseWeightRows(courseWeightRowsRaw);
  const defaultWeights = getDefaultCourseWeights(parsedCourseWeightRows);
  const customWeightRows = parsedCourseWeightRows.filter((row) => normalizeEventKey(row.label) !== "default");
  const tournamentRows = scheduleRows.map((row) => {
    const explicitWeightRow = customWeightRows.find((entry) => {
      const labelKey = normalizeLooseKey(entry.label);
      return labelKey === normalizeLooseKey(row.name) || labelKey === normalizeLooseKey(row.courseName);
    });

    const derivedWeights = calculateDerivedCourseWeights(row.courseName, courseStatsRows, defaultWeights);
    const explicitWeights = explicitWeightRow?.weights;
    const weights = explicitWeights && Object.values(explicitWeights).every((value) => typeof value === "number" && Number.isFinite(value))
      ? explicitWeights
      : derivedWeights;

    return {
      tournament: row.name,
      course: row.courseName,
      weights: {
        sgTotal: roundWeight(weights.sgTotal),
        sgOTT: roundWeight(weights.sgOTT),
        sgApp: roundWeight(weights.sgApp),
        sgAtG: roundWeight(weights.sgAtG),
        sgPutt: roundWeight(weights.sgPutt),
        drivingAccuracy: roundWeight(weights.drivingAccuracy),
        bogeyAvoidance: roundWeight(weights.bogeyAvoidance),
        birdieBogeyRatio: roundWeight(weights.birdieBogeyRatio),
      },
    };
  });

  return [
    {
      tournament: "DEFAULT",
      course: "",
      weights: {
        sgTotal: roundWeight(defaultWeights.sgTotal),
        sgOTT: roundWeight(defaultWeights.sgOTT),
        sgApp: roundWeight(defaultWeights.sgApp),
        sgAtG: roundWeight(defaultWeights.sgAtG),
        sgPutt: roundWeight(defaultWeights.sgPutt),
        drivingAccuracy: roundWeight(defaultWeights.drivingAccuracy),
        bogeyAvoidance: roundWeight(defaultWeights.bogeyAvoidance),
        birdieBogeyRatio: roundWeight(defaultWeights.birdieBogeyRatio),
      },
    },
    ...tournamentRows,
  ];
}

function extractStatsExportDate(rows) {
  // Row 0 looks like: "PGA Tour Stats Export — 2026-04-14 08:38 — Season 2026"
  const titleCell = String(rows?.[0]?.[0] ?? "");
  const match = titleCell.match(/(\d{4}-\d{2}-\d{2})/);
  return match ? match[1] : null;
}

function parsePlayerStatsRows(rows, trendIndex) {
  if (rows.length < 3) {
    return { rows: [], exportDate: null };
  }

  const exportDate = extractStatsExportDate(rows);

  const headerRow = rows[1].map((cell) => String(cell ?? "").trim());
  const headerIndex = Object.fromEntries(headerRow.map((header, index) => [header, index]));

  const parsedRows = rows
    .slice(2)
    .map((row) => ({
      player: String(row[headerIndex["Player Name"]] ?? "").trim(),
      trendRank: trendIndex.get(normalizeLooseKey(String(row[headerIndex["Player Name"]] ?? "").trim())) ?? null,
      sgTotal: parseNumberCell(row[headerIndex["SG: Total"]]),
      sgOTT: parseNumberCell(row[headerIndex["SG: Off the Tee"]]),
      sgApp: parseNumberCell(row[headerIndex["SG: Approach the Green"]]),
      sgAtG: parseNumberCell(row[headerIndex["SG: Around the Green"]]),
      sgPutt: parseNumberCell(row[headerIndex["SG: Putting"]]),
      drivingAccuracy: parsePercentCell(row[headerIndex["Driving Accuracy %"]]),
      bogeyAvoidance: parsePercentCell(row[headerIndex["Bogey Avoidance"]], true),
      birdieBogeyRatio: parseNumberCell(row[headerIndex["Birdie to Bogey Ratio"]]),
    }))
    .filter((row) => row.player)
    .filter((row) =>
      [
        row.sgTotal,
        row.sgOTT,
        row.sgApp,
        row.sgAtG,
        row.sgPutt,
        row.drivingAccuracy,
        row.bogeyAvoidance,
        row.birdieBogeyRatio,
      ].every((value) => typeof value === "number" && Number.isFinite(value)),
    )
    .map((row) => ({
      player: row.player,
      trendRank: row.trendRank,
      sgTotal: roundWeight(row.sgTotal),
      sgOTT: roundWeight(row.sgOTT),
      sgApp: roundWeight(row.sgApp),
      sgAtG: roundWeight(row.sgAtG),
      sgPutt: roundWeight(row.sgPutt),
      drivingAccuracy: roundWeight(row.drivingAccuracy),
      bogeyAvoidance: roundWeight(row.bogeyAvoidance),
      birdieBogeyRatio: roundWeight(row.birdieBogeyRatio),
    }));

  return { rows: parsedRows, exportDate };
}

async function writeJsonFile(relativePath, payload) {
  const targetPath = path.resolve(repoRoot, relativePath);
  await mkdir(path.dirname(targetPath), { recursive: true });
  await writeFile(targetPath, `${JSON.stringify(payload, null, 2)}\n`, "utf8");
}

async function main() {
  const rawServiceAccount = process.env.GOOGLE_SERVICE_ACCOUNT_KEY;
  const sheetId = process.env.GOOGLE_SHEET_ID;

  if (!sheetId) {
    throw new Error("Missing GOOGLE_SHEET_ID environment variable.");
  }

  const serviceAccount = rawServiceAccount ? JSON.parse(rawServiceAccount) : null;
  const [
    siteOutputRowsPrimary,
    scheduleRowsPrimary,
    courseWeightsRowsPrimary,
    courseStatsRowsPrimary,
    trendRowsPrimary,
    playerStatsRowsPrimary,
  ] = await Promise.all([
    loadSheetRows(sheetId, SITE_OUTPUT_TAB_NAME, serviceAccount),
    loadSheetRows(sheetId, SCHEDULE_TAB_NAME, serviceAccount),
    loadSheetRows(sheetId, COURSE_WEIGHTS_TAB_NAME, serviceAccount),
    loadSheetRows(sheetId, COURSE_STATS_TAB_NAME, serviceAccount),
    loadSheetRows(sheetId, TREND_TABLE_TAB_NAME, serviceAccount).catch(() => {
      console.warn(`Warning: "${TREND_TABLE_TAB_NAME}" tab not found — trendRank will be null for all players.`);
      return [];
    }),
    loadSheetRows(sheetId, PLAYER_STATS_MASTER_TAB_NAME, serviceAccount),
  ]);

  if (siteOutputRowsPrimary.length === 0) {
    throw new Error(`The "${SITE_OUTPUT_TAB_NAME}" tab returned no rows.`);
  }

  let siteOutputRows = siteOutputRowsPrimary;
  let scheduleRowsRaw = scheduleRowsPrimary;
  let courseWeightsRowsRaw = courseWeightsRowsPrimary;
  let courseStatsRowsRaw = courseStatsRowsPrimary;
  let trendRowsRaw = trendRowsPrimary;
  let playerStatsRowsRaw = playerStatsRowsPrimary;
  // Use today's real system date for selecting the expected tournament from the schedule.
  // The sheet's embedded date is extracted separately for SOURCE identity validation.
  const referenceDate = getTodayDate();
  let scheduleRows = parseScheduleRows(scheduleRowsRaw);
  let scheduleContext = buildScheduleContext(scheduleRows, referenceDate);
  let rawRowsBySection;

  try {
    rawRowsBySection = parseSiteOutputRows(siteOutputRows);
  } catch (primaryError) {
    if (!serviceAccount) {
      throw primaryError;
    }

    siteOutputRows = await fetchSheetRowsViaPublicCsv(sheetId, SITE_OUTPUT_TAB_NAME);
    scheduleRowsRaw = await fetchSheetRowsViaPublicCsv(sheetId, SCHEDULE_TAB_NAME);
    courseWeightsRowsRaw = await fetchSheetRowsViaPublicCsv(sheetId, COURSE_WEIGHTS_TAB_NAME);
    courseStatsRowsRaw = await fetchSheetRowsViaPublicCsv(sheetId, COURSE_STATS_TAB_NAME);
    trendRowsRaw = await fetchSheetRowsViaPublicCsv(sheetId, TREND_TABLE_TAB_NAME).catch(() => []);
    playerStatsRowsRaw = await fetchSheetRowsViaPublicCsv(sheetId, PLAYER_STATS_MASTER_TAB_NAME);
    scheduleRows = parseScheduleRows(scheduleRowsRaw);
    scheduleContext = buildScheduleContext(scheduleRows, referenceDate);
    rawRowsBySection = parseSiteOutputRows(siteOutputRows);
  }

  // Independently determine the sheet's tournament identity from its embedded date.
  // This is the critical independent check: derived solely from the sheet, NOT from today's schedule.
  const { sheetDate, sheetTournamentEntry } = getSheetTournamentIdentity(siteOutputRows, scheduleRows);
  console.log(`Sheet embedded date: ${sheetDate ?? "not found"}`);
  console.log(`Sheet tournament identity: ${sheetTournamentEntry?.name ?? "unknown"}`);
  console.log(`Expected current tournament (today=${referenceDate}): ${scheduleContext.currentUpcoming?.name ?? "none"}`);

  const courseStatsRows = parseCourseStatsRows(courseStatsRowsRaw);
  const courseWeightsFeed = buildCourseWeightsFeed(scheduleRows, courseStatsRows, courseWeightsRowsRaw);
  const trendRows = parseTrendRows(trendRowsRaw);
  const trendIndex = buildTrendIndex(trendRows);
  const playerStatsResult = parsePlayerStatsRows(playerStatsRowsRaw, trendIndex);
  const playerStatsFeed = playerStatsResult.rows;
  const playerStatsExportDate = playerStatsResult.exportDate;

  const currentFieldPath = path.resolve(repoRoot, "public/data/pga/current-field.json");

  // Build payloads with independent source validation.
  // Sheet rows are only included when the sheet's own embedded tournament identity
  // independently matches the schedule-derived expected tournament.
  const parsedSections = SECTION_CONFIG.map((section) => {
    const rawRows = rawRowsBySection[section.slug] ?? [];
    const expectedEntry =
      section.slug === "next-tournament"
        ? scheduleContext.nextWeek
        : scheduleContext.currentUpcoming;

    if (!expectedEntry) {
      return buildTournamentPayload({
        section: section.slug,
        title: section.title,
        scheduleEntry: null,
        rows: [],
        sourceValidated: false,
        sourceTournamentName: null,
        sourceReferenceDate: null,
        modelNote: `No scheduled ${section.slug === "next-tournament" ? "following" : "upcoming"} tournament found.`,
      });
    }

    let sourceValidated = false;
    let validatedSheetDate = null;
    let validationNote = null;

    try {
      validatedSheetDate = validateSheetIdentity(sheetDate, sheetTournamentEntry, expectedEntry);
      sourceValidated = true;
    } catch (identityError) {
      validationNote = identityError.message;
      console.warn(`\n[SHEET IDENTITY MISMATCH] ${section.slug}: ${identityError.message}\n`);
    }

    return buildTournamentPayload({
      section: section.slug,
      title: section.title,
      scheduleEntry: expectedEntry,
      rows: sourceValidated ? rawRows : [],
      sourceValidated,
      sourceTournamentName: sourceValidated ? (sheetTournamentEntry?.name ?? null) : null,
      sourceReferenceDate: validatedSheetDate,
      modelNote: validationNote,
    });
  });

  // Second guard: validate each payload for internal consistency before writing.
  const sectionWritePromises = SECTION_CONFIG.map((section) => {
    const payload = parsedSections.find((entry) => entry.section === section.slug);
    if (!payload) {
      throw new Error(`Missing payload for ${section.slug}.`);
    }

    try {
      validateTournamentPayload(payload, scheduleContext, currentFieldPath);
    } catch (validationError) {
      console.error(`\n[PAYLOAD VALIDATION FAILED] Skipping write of ${section.outputPath}:`);
      console.error(`  ${validationError.message}\n`);
      return Promise.resolve();
    }

    console.log(`Writing ${section.outputPath}: tournamentName="${payload.tournamentName}" rows=${payload.rows.length} sourceValidated=${payload.sourceValidated}`);
    return writeJsonFile(section.outputPath, payload);
  });

  const keepExistingStats = shouldKeepExistingStats(readExistingStatsMeta(), playerStatsExportDate);
  if (keepExistingStats) {
    console.log(`Keeping newer PGA Tour API player stats (sheet export is ${playerStatsExportDate ?? "undated"}).`);
  }

  await Promise.all([
    ...sectionWritePromises,
    writeJsonFile("public/data/pga/schedule.json", scheduleRows),
    writeJsonFile("public/data/pga/course-weights.json", courseWeightsFeed),
    ...(keepExistingStats ? [] : [
      writeJsonFile("public/data/pga/player-stats-raw.json", playerStatsFeed),
      writeJsonFile("public/data/pga/player-stats-meta.json", {
        exportDate: playerStatsExportDate,
        syncedAt: new Date().toISOString(),
        playerCount: playerStatsFeed.length,
        source: "google-sheet",
      }),
    ]),
  ]);

  for (const section of parsedSections) {
    console.log(`Wrote ${section.rows.length} rows to ${section.section}`);
  }
  console.log(`Wrote ${scheduleRows.length} schedule rows to public/data/pga/schedule.json`);
  console.log(`Wrote ${courseWeightsFeed.length} course weight rows to public/data/pga/course-weights.json`);
  console.log(`Wrote ${playerStatsFeed.length} player stat rows to public/data/pga/player-stats-raw.json`);
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
