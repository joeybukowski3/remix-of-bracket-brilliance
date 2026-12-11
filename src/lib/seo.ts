export type SeoPage =
  | "home"
  | "mlb"
  | "mlb-hr-props"
  | "mlb-strikeout-props"
  | "mlb-batter-vs-pitcher"
  | "mlb-props-hub"
  | "pga"
  | "pga-custom"
  | "pga-dfs"
  | "pga-best-bets"
  | "pga-model"
  | "nfl"
  | "nfl-power-ratings"
  | "nfl-dfs"
  | "fantasy-football"
  | "fantasy-draft-preview"
  | "fantasy-points-allowed"
  | "fantasy-weekly-rankings"
  | "nba"
  | "ncaa"
  | "college-football"
  | "world-cup";

type SeoMeta = {
  title: string;
  description: string;
  path: string;
  noindex?: boolean;
};

const SEO_META: Record<SeoPage, SeoMeta> = {
  home: {
    title: "Advanced Sports Analytics & Betting Research | Joe Knows Ball",
    description:
      "Advanced analytics so the average Joe knows ball: free NFL matchup breakdowns, MLB props, PGA models and power ratings to make educated betting decisions or dive deep into game research.",
    path: "/",
  },
  mlb: {
    title: "MLB Props, Matchups & Daily Analytics | Joe Knows Ball",
    description:
      "Daily MLB props, batter-vs-pitcher analysis, strikeout projections, home run models, and betting research from Joe Knows Ball.",
    path: "/mlb",
  },
  "mlb-hr-props": {
    title: "MLB HR Props Model — Home Run Prop Picks & Analytics",
    description:
      "Free MLB home run prop model ranking every batter by barrel rate, hard-hit %, park factor, and pitcher vulnerability. Daily HR prop picks with sportsbook odds.",
    path: "/mlb/hr-props",
  },
  "mlb-strikeout-props": {
    title: "MLB Strikeout Props Model — Pitcher K Prop Picks & Analytics",
    description:
      "Free MLB strikeout prop model ranking pitchers by K rate, whiff rate, K/9, and opponent strikeout tendency. Daily K prop picks with sportsbook odds and avg IP.",
    path: "/mlb/strikeout-props",
  },
  "mlb-batter-vs-pitcher": {
    title: "MLB Batter vs Pitcher Matchup Tool | Joe Knows Ball",
    description:
      "MLB batter vs pitcher matchup explorer using historical stats, handedness splits, and pitch-type data. Find today's best hitting matchups.",
    path: "/mlb/batter-vs-pitcher",
  },
  "mlb-props-hub": {
    title: "MLB Props Hub — HR, Strikeout & Batter vs Pitcher | Joe Knows Ball",
    description:
      "Central hub for all MLB daily prop models including home run props, strikeout props, and batter vs pitcher matchup analysis.",
    path: "/mlb/props",
  },
  pga: {
    title: "PGA Tour Power Rankings & Golf Tournament Models | Joe Knows Ball",
    description:
      "Custom-weighted PGA Tour player rankings updated weekly. Golf analytics, course-fit models, strokes gained breakdowns, DFS salary tools, and tournament model views.",
    path: "/pga",
  },
  "pga-custom": {
    title: "Custom PGA Golf Model Builder | Joe Knows Ball",
    description:
      "Build your own PGA Tour ranking model by adjusting strokes gained weights and course-specific stats. Personalized golf analytics and tournament ranking views.",
    path: "/pga/custom",
    // Interactive weight builder backed by browser-saved state.
    noindex: true,
  },
  "pga-dfs": {
    title: "PGA DFS Salary Upload & Price Context | Joe Knows Ball",
    description:
      "Upload DraftKings or FanDuel PGA salary files and compare DFS pricing against Joe Knows Ball golf model rankings for price-context research.",
    path: "/pga/dfs",
    // Salary-file upload tool; empty until a user uploads a file.
    noindex: true,
  },
  "pga-best-bets": {
    title: "PGA Tour Best Bets — Golf Tournament Picks & Model Signals",
    description:
      "PGA Tour betting-card research based on strokes gained models, course history, and matchup analytics. Review model ranks and odds context for this week's golf tournament.",
    path: "/pga/best-bets",
  },
  "pga-model": {
    title: "PGA Tour Model Rankings — Strokes Gained Analytics",
    description:
      "Deep-dive PGA Tour player rankings powered by strokes gained off-the-tee, approach, around-the-green, and putting with course-fit adjustments.",
    path: "/pga/model",
  },
  // The /nfl hub only. Registry entries describe one route each and are never
  // borrowed by other pages for their robots value: NFL pages are indexable
  // unless the individual page opts out.
  nfl: {
    title: "NFL Weekly Command Center | Joe Knows Ball",
    description: "Weekly NFL schedule and model intelligence from Joe Knows Ball.",
    path: "/nfl",
  },
  "nfl-power-ratings": {
    title: "2026 NFL Power Ratings | Joe Knows Ball",
    description:
      "Joe Knows Ball power ratings for all 32 NFL teams: overall, offense and defense ratings with EPA, success rate, yards per play and strength of schedule, for the 2026 season to date, the last 8 games or the 2025 season.",
    path: "/nfl/power-ratings",
  },
  "nfl-dfs": {
    title: "NFL DFS Contest Analyzer | Joe Knows Ball",
    description:
      "Upload a DraftKings NFL Classic salary CSV and compare DK pricing against Joe Knows Ball weekly Full PPR projections and research for slate-specific DFS value.",
    path: "/nfl/dfs",
    noindex: true,
  },
  "fantasy-football": {
    title: "2026 Rest-of-Season Fantasy Rankings | Joe Knows Ball",
    description:
      "Joe Knows Ball rest-of-season fantasy football rankings, season projections, position filters and PAR-based draft research.",
    path: "/fantasy-football",
  },
  "fantasy-draft-preview": {
    title: "2026 Fantasy Draft Preview — Sleeper Draft Board | Joe Knows Ball",
    description:
      "Compare the Sleeper 2026 draft board against Joe Knows Ball rest-of-season projections, PAR/G and Model Rank, with 12-team snake draft pick markers.",
    path: "/fantasy-football/draft-preview",
  },
  "fantasy-points-allowed": {
    title: "2025 Fantasy Points Allowed by Position | Joe Knows Ball",
    description:
      "Fantasy points allowed per game by every NFL defense in the 2025 season, split by QB, RB, WR, TE, K and DST, with the matchup ranks behind our playoff-week shading.",
    path: "/fantasy-football/points-allowed",
  },
  "fantasy-weekly-rankings": {
    title: "2026 Weekly Fantasy Rankings | Joe Knows Ball",
    description:
      "Canonical full-PPR weekly fantasy rankings for QB, RB, WR and TE, with opponent, matchup and data-confidence context.",
    path: "/fantasy-football/weekly-rankings",
  },
  nba: {
    title: "NBA Analytics & Betting Models | Joe Knows Ball",
    description:
      "NBA game breakdowns and advanced analytics. Basketball models coming soon.",
    path: "/nba",
    noindex: true,
  },
  ncaa: {
    title: "NCAA Football Analytics — Coming Soon | Joe Knows Ball",
    description:
      "NCAA Football power rankings, matchup analysis, betting models, and team insights are being developed.",
    path: "/ncaa",
    noindex: true,
  },
  "college-football": {
    title: "College Football Rankings & Matchups | Joe Knows Ball",
    description:
      "JoeKnowsBall Top 25, conference standings, FBS rankings, weekly schedule, and matchup comparisons for College Football.",
    path: "/college-football",
  },
  "world-cup": {
    title: "FIFA World Cup 2026 Power Rankings & Bracket Predictions | Joe Knows Ball",
    description:
      "FIFA World Cup 2026 group stage power rankings, knockout bracket predictions, and team analytics. Model picks Brazil to beat Spain in the final. Updated daily.",
    path: "/world-cup",
  },
};

export function getSeoMeta(page: SeoPage): SeoMeta {
  return SEO_META[page];
}
