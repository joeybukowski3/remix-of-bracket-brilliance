import type { getPgaFieldPending } from "@/lib/pga/pgaFieldPending";

type Props = {
  pending: NonNullable<ReturnType<typeof getPgaFieldPending>>;
  children: string;
};

/** Shown until the next tournament's official field is published. */
export default function PgaFieldPendingNotice({ pending, children }: Props) {
  return (
    <section className="mb-3 rounded-xl border border-sky-200 bg-sky-50 px-4 py-3 text-sm text-sky-950 shadow-sm">
      <div className="font-semibold">Next tournament: {pending.nextEvent}, starting {pending.startLabel}</div>
      <p className="mt-1 leading-6">{children}</p>
    </section>
  );
}
