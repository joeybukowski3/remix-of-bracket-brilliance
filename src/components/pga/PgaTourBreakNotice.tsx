import type { getPgaTourBreak } from "@/lib/pga/pgaTourBreak";

type Props = {
  tourBreak: NonNullable<ReturnType<typeof getPgaTourBreak>>;
  children: string;
};

/** Shown between tournaments in place of the data-freshness warnings, which expect a field that is not published yet. */
export default function PgaTourBreakNotice({ tourBreak, children }: Props) {
  return (
    <section className="mb-3 rounded-xl border border-sky-200 bg-sky-50 px-4 py-3 text-sm text-sky-950 shadow-sm">
      <div className="font-semibold">The PGA Tour is between tournaments</div>
      <p className="mt-1 leading-6">
        Next up is {tourBreak.nextEvent}, starting {tourBreak.startLabel}. {children}
      </p>
    </section>
  );
}
