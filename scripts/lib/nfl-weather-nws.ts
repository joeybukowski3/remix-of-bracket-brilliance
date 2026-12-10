/**
 * NFL preview engine, Layer 1 -- kickoff weather from the National Weather
 * Service (api.weather.gov: free, no key, US public domain).
 *
 * Roof type comes from a fixed stadium table, not from games.json `isDome`:
 * nflverse's roof flag for retractable stadiums reflects the roof position of
 * a past game (open/closed), so it flips between true/false/null for the same
 * venue. Fixed domes never get a forecast ("indoor"). Retractable roofs get the
 * outdoor forecast with a note that the roof decision is made on game day.
 *
 * Coordinates are the home team's (teams.json), so neutral-site games
 * (international and other non-home venues) are reported as unavailable rather
 * than forecast for the wrong city. NWS hourly forecasts cover about 156 hours;
 * a kickoff beyond that horizon is unavailable, never extrapolated.
 */
import type { PreviewRoof, PreviewWeather } from "../../src/lib/nfl/previewContext";

export const NWS_USER_AGENT = "JoeKnowsBall NFL previews (https://joeknowsball.com)";

const FIXED_DOMES = new Set(["Ford Field", "U.S. Bank Stadium", "Allegiant Stadium", "Caesars Superdome", "SoFi Stadium"]);
const RETRACTABLE = new Set([
  "Lucas Oil Stadium",
  "Reliant Stadium",
  "NRG Stadium",
  "AT&T Stadium",
  "State Farm Stadium",
  "Mercedes-Benz Stadium",
]);
const OPEN_AIR = new Set([
  "Lumen Field",
  "Acrisure Stadium",
  "Bank of America Stadium",
  "EverBank Stadium",
  "Nissan Stadium",
  "Paycor Stadium",
  "Lincoln Financial Field",
  "MetLife Stadium",
  "GEHA Field at Arrowhead Stadium",
  "Highmark Stadium",
  "Raymond James Stadium",
  "Soldier Field",
  "M&T Bank Stadium",
  "Gillette Stadium",
  "Empower Field at Mile High",
  "Levi's Stadium",
  "Lambeau Field",
  "Huntington Bank Field",
  "Hard Rock Stadium",
  "Northwest Stadium",
]);

export function roofForStadium(stadium: string | null | undefined): PreviewRoof {
  if (!stadium) return "unknown";
  if (FIXED_DOMES.has(stadium)) return "dome";
  if (RETRACTABLE.has(stadium)) return "retractable";
  if (OPEN_AIR.has(stadium)) return "open";
  return "unknown";
}

export type NwsHourlyPeriod = {
  startTime: string;
  endTime: string;
  temperature: number | null;
  temperatureUnit?: string;
  windSpeed?: string | null;
  windDirection?: string | null;
  probabilityOfPrecipitation?: { value: number | null } | null;
  shortForecast?: string | null;
};

export type NwsGustLayer = { uom?: string; values: { validTime: string; value: number | null }[] } | null;

/** "10 mph" -> 10, "10 to 15 mph" -> 15 (the upper bound), anything else -> null. */
export function parseWindMph(text: string | null | undefined): number | null {
  if (!text) return null;
  const nums = [...text.matchAll(/(\d+(?:\.\d+)?)/g)].map((m) => Number(m[1]));
  if (nums.length === 0 || !/mph/i.test(text)) return null;
  return Math.max(...nums);
}

/** ISO-8601 duration like PT1H / PT3H / P1DT2H -> milliseconds (hours/days/minutes only). */
function durationMs(iso: string): number | null {
  const m = /^P(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?)?$/.exec(iso);
  if (!m) return null;
  const [, d, h, min] = m;
  return ((Number(d ?? 0) * 24 + Number(h ?? 0)) * 60 + Number(min ?? 0)) * 60 * 1000;
}

/** Gust (mph) from NWS gridpoint `windGust` (km/h) for the interval containing kickoff. */
export function gustAtKickoff(layer: NwsGustLayer, kickoffUtc: string): number | null {
  if (!layer || !Array.isArray(layer.values)) return null;
  const k = Date.parse(kickoffUtc);
  for (const v of layer.values) {
    const [start, dur] = v.validTime.split("/");
    const s = Date.parse(start);
    const len = dur ? durationMs(dur) : null;
    if (!Number.isFinite(s) || len == null) continue;
    if (s <= k && k < s + len) {
      if (v.value == null) return null;
      const kmh = layer.uom && /m_s-1/.test(layer.uom) ? v.value * 3.6 : v.value;
      return Math.round(kmh * 0.621371);
    }
  }
  return null;
}

export function periodAtKickoff(periods: NwsHourlyPeriod[], kickoffUtc: string): NwsHourlyPeriod | null {
  const k = Date.parse(kickoffUtc);
  return periods.find((p) => Date.parse(p.startTime) <= k && k < Date.parse(p.endTime)) ?? null;
}

export type FetchLike = (url: string, init?: { headers?: Record<string, string> }) => Promise<{ ok: boolean; status: number; json(): Promise<unknown> }>;

export async function fetchKickoffWeather(input: {
  stadium: string | null;
  neutralSite: boolean;
  isDomeFlag: boolean | null;
  latitude: number | null;
  longitude: number | null;
  kickoffUtc: string;
  now: Date;
  fetchImpl: FetchLike;
}): Promise<PreviewWeather> {
  let roof = roofForStadium(input.stadium);
  if (roof === "unknown" && input.isDomeFlag === true && !input.neutralSite) roof = "dome";
  if (roof === "dome") {
    return { status: "indoor", roof: "dome", note: `${input.stadium ?? "This stadium"} has a fixed roof; weather does not apply.` };
  }
  const retrievedAt = input.now.toISOString();
  if (input.neutralSite) {
    return { status: "unavailable", roof, reason: "Neutral-site venue; no verified coordinates for a forecast.", retrievedAt: null };
  }
  if (input.latitude == null || input.longitude == null) {
    return { status: "unavailable", roof, reason: "No stadium coordinates.", retrievedAt: null };
  }
  const headers = { "User-Agent": NWS_USER_AGENT, Accept: "application/geo+json" };
  try {
    const pointsUrl = `https://api.weather.gov/points/${input.latitude.toFixed(4)},${input.longitude.toFixed(4)}`;
    const pointsRes = await input.fetchImpl(pointsUrl, { headers });
    if (!pointsRes.ok) return { status: "unavailable", roof, reason: `NWS points lookup failed (${pointsRes.status}).`, retrievedAt };
    const points = (await pointsRes.json()) as { properties?: { forecastHourly?: string; forecastGridData?: string } };
    const hourlyUrl = points.properties?.forecastHourly;
    if (!hourlyUrl) return { status: "unavailable", roof, reason: "NWS returned no hourly forecast for this location.", retrievedAt };
    const hourlyRes = await input.fetchImpl(hourlyUrl, { headers });
    if (!hourlyRes.ok) return { status: "unavailable", roof, reason: `NWS hourly forecast failed (${hourlyRes.status}).`, retrievedAt };
    const hourly = (await hourlyRes.json()) as { properties?: { updateTime?: string; periods?: NwsHourlyPeriod[] } };
    const period = periodAtKickoff(hourly.properties?.periods ?? [], input.kickoffUtc);
    if (!period) {
      return { status: "unavailable", roof, reason: "Kickoff is beyond the NWS hourly forecast horizon (about 6.5 days).", retrievedAt };
    }
    let gustMph: number | null = null;
    const gridUrl = points.properties?.forecastGridData;
    if (gridUrl) {
      const gridRes = await input.fetchImpl(gridUrl, { headers });
      if (gridRes.ok) {
        const grid = (await gridRes.json()) as { properties?: { windGust?: NwsGustLayer } };
        gustMph = gustAtKickoff(grid.properties?.windGust ?? null, input.kickoffUtc);
      }
    }
    const tempF =
      period.temperature == null ? null : period.temperatureUnit === "C" ? Math.round(period.temperature * 1.8 + 32) : period.temperature;
    return {
      status: "forecast",
      roof,
      temperatureF: tempF,
      windMph: parseWindMph(period.windSpeed),
      windDirection: period.windDirection ?? null,
      gustMph,
      precipChancePct: period.probabilityOfPrecipitation?.value ?? null,
      shortForecast: period.shortForecast ?? null,
      forecastUpdatedAt: hourly.properties?.updateTime ?? null,
      retrievedAt,
      sourceUrl: hourlyUrl,
      note:
        roof === "retractable"
          ? "Retractable roof: the roof decision is made on game day, so outdoor conditions may not apply. Forecasts several days out are preliminary."
          : "Forecasts several days out are preliminary.",
    };
  } catch (error) {
    return { status: "unavailable", roof, reason: `NWS request failed: ${(error as Error).message}`, retrievedAt };
  }
}
