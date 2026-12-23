import { useEffect, useState } from "react";
import { Link, useLocation } from "react-router-dom";
import { Menu, X } from "lucide-react";
// Sports hidden from primary navigation while the site focuses on NFL, MLB and PGA.
// Their routes stay live (SEO, direct links). Remove a label here to show it again.
const HIDDEN_NAV_LABELS = new Set(["College Football", "NBA"]);

const allNavItems = [
  { to: "/", label: "Home" },
  { to: "/max-evee", label: "Max Evee" },
  { to: "/nfl", label: "NFL" },
  { to: "/mlb", label: "MLB" },
  { to: "/pga", label: "PGA" },
  { to: "/fantasy-football", label: "Fantasy" },
  { to: "/college-football", label: "College Football" },
  { to: "/nba", label: "NBA" },
  { to: "/research-studies", label: "Research Studies" },
  { to: "/support", label: "Support the Site" },
];

const navItems = allNavItems.filter((item) => !HIDDEN_NAV_LABELS.has(item.label));

function isActive(pathname: string, item: { to: string | null; label: string }) {
  if (item.label === "Home") return pathname === "/";
  if (item.label === "PGA") return pathname === "/pga" || pathname.startsWith("/pga/") || pathname === "/rbc-heritage-2026-picks";
  // Fantasy Football is its own product area, not an NFL sub-page, so the two
  // never highlight together.
  if (item.label === "NFL") return pathname === "/nfl" || pathname.startsWith("/nfl/");
  if (item.label === "Fantasy") return pathname === "/fantasy-football" || pathname.startsWith("/fantasy-football/");
  if (item.label === "College Football") {
    return pathname === "/college-football" || pathname.startsWith("/college-football/");
  }
  if (item.label === "NBA" || !item.to) return false;
  return pathname === item.to || pathname.startsWith(`${item.to}/`);
}

export default function SiteHeader() {
  const location = useLocation();
  const [mobileOpen, setMobileOpen] = useState(false);

  useEffect(() => { setMobileOpen(false); }, [location.pathname]);

  return (
    <header className="sticky top-0 z-[100] border-b border-[#eeeeee] bg-white">
      <div className="mx-auto flex min-h-[72px] max-w-[1440px] items-center justify-between px-4 sm:px-8">
        <Link to="/" className="site-logo-link">
          <img src="/images/jkb-icon-trimmed.png" alt="Joe Knows Ball icon" className="site-logo-img" />
          <span className="site-logo-text tracking-normal normal-case">Joe Knows Ball</span>
        </Link>

        <nav className="hidden items-center gap-5 lg:flex">
          {navItems.map((item) => {
            const active = isActive(location.pathname, item);
            if (!item.to) return <span key={`${item.label}-disabled`} className="text-[15px] font-medium text-[#333333]">{item.label}</span>;
            return (
              <Link key={`${item.label}-${item.to}`} to={item.to} className={`transition ${active ? "rounded-[20px] bg-[#f0f0f0] px-[14px] py-1 text-[15px] font-semibold text-[#111111]" : "px-0 py-0 text-[15px] font-medium text-[#333333] hover:text-[#000000]"}`}>
                {item.label}
              </Link>
            );
          })}
        </nav>

        <button type="button" onClick={() => setMobileOpen((value) => !value)} aria-label={mobileOpen ? "Close navigation" : "Open navigation"} className="inline-flex h-9 w-9 items-center justify-center rounded-full text-[#1a1a1a] transition hover:bg-[#f5f5f5] lg:hidden">
          {mobileOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
        </button>
      </div>

      {mobileOpen ? (
        <div className="border-t border-[#eeeeee] px-4 py-3 lg:hidden">
          <div className="rounded-2xl bg-white p-3 shadow-[0_12px_32px_rgba(17,17,17,0.05)]">
            <nav className="flex flex-col gap-2">
              {navItems.map((item) => {
                const active = isActive(location.pathname, item);
                if (!item.to) return <span key={`${item.label}-disabled-mobile`} className="rounded-2xl px-4 py-2.5 text-sm text-[#333333]">{item.label}</span>;
                return (
                  <Link key={`${item.label}-${item.to}`} to={item.to} className={`rounded-2xl px-4 py-2.5 text-sm transition ${active ? "bg-[#f0f0f0] font-semibold text-[#111111]" : "text-[#333333] hover:bg-[#f5f5f5] hover:text-[#000000]"}`}>
                    {item.label}
                  </Link>
                );
              })}
            </nav>
          </div>
        </div>
      ) : null}
    </header>
  );
}
