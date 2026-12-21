import type { ReactNode } from "react";
import { Navigate, useParams } from "react-router-dom";
import { ACTIVE_PGA_MODEL_TOURNAMENT, getPgaTournamentBySlug } from "@/lib/pga/tournaments";

/**
 * Most weeks have no hand-built model room. Send those visits to /pga, which
 * always ranks the next tournament, instead of showing an old event.
 */
export default function PgaModelRoute({ children }: { children: ReactNode }) {
  const { tournamentSlug } = useParams();
  const hasModelRoom = tournamentSlug
    ? Boolean(getPgaTournamentBySlug(tournamentSlug))
    : Boolean(ACTIVE_PGA_MODEL_TOURNAMENT);
  return hasModelRoom ? <>{children}</> : <Navigate to="/pga" replace />;
}
