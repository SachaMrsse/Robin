import { getT } from "@/lib/i18n/server";
import { Card } from "@/components/ui/card";
import type { DashboardStats } from "@/lib/stats/funnel";
import { formatPercent } from "@/lib/utils";

type Tone = "primary" | "success" | "danger" | "neutral";
const INK: Record<Tone, string> = {
  primary: "var(--primary)",
  success: "var(--success)",
  danger: "var(--danger)",
  neutral: "var(--neutral)",
};

const CELLS = 40;

/**
 * A share drawn as a row of pixels: each pixel is 2.5 %, the last one is printed
 * smaller when the share falls between two pixels. Pixels keep a fixed size at any width.
 */
export function DotMeter({ share, tone }: { share: number | null; tone: Tone }) {
  const filled = Math.max(0, Math.min(1, share ?? 0)) * CELLS;
  return (
    <div className="flex h-[5px] items-center justify-between" aria-hidden>
      {Array.from({ length: CELLS }, (_, i) => {
        const part = Math.max(0, Math.min(1, filled - i));
        const px = part > 0 ? Math.round(2 + 3 * Math.sqrt(part)) : 2;
        return (
          <span
            key={i}
            className="block shrink-0"
            style={{ width: px, height: px, background: part > 0 ? INK[tone] : "var(--border)" }}
          />
        );
      })}
    </div>
  );
}

/** One key figure: the count, and its share of a base (e.g. interviews out of sent). */
function StatCard({
  label,
  value,
  share,
  of,
  tone,
}: {
  label: string;
  value: number;
  share: number | null;
  of: string;
  tone: Tone;
}) {
  return (
    <Card className="p-4">
      <p className="text-xs text-muted-foreground">{label}</p>
      <div className="mt-2 flex items-baseline justify-between gap-2">
        <span className="font-display text-4xl leading-none tabular-nums">{value}</span>
        <span className="text-xs tabular-nums text-muted-foreground">{formatPercent(share)}</span>
      </div>
      <div className="mt-3">
        <DotMeter share={share} tone={tone} />
      </div>
      <p className="mt-2 text-[11px] text-muted-foreground">{of}</p>
    </Card>
  );
}

export async function StatRow({ stats }: { stats: DashboardStats }) {
  const t = await getT();
  const ofSent = (n: number) => (stats.sent ? n / stats.sent : null);
  const secondary = [
    { label: t("En attente"), value: stats.pending },
    { label: t("Spontanées"), value: stats.spontaneous },
    { label: t("Opportunités repérées"), value: stats.opportunities },
    { label: t("Taux de réponse"), value: formatPercent(stats.responseRate) },
  ];
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard
          label={t("Envoyées")}
          value={stats.sent}
          share={stats.total ? stats.sent / stats.total : null}
          of={t("sur {0} candidature{1}", [stats.total, stats.total > 1 ? "s" : ""])}
          tone="primary"
        />
        <StatCard
          label={t("Entretiens")}
          value={stats.interviews}
          share={ofSent(stats.interviews)}
          of={t("des envoyées")}
          tone="primary"
        />
        <StatCard
          label={t("Offres")}
          value={stats.offers}
          share={ofSent(stats.offers)}
          of={t("des envoyées")}
          tone="success"
        />
        <StatCard
          label={t("Refus")}
          value={stats.rejected}
          share={ofSent(stats.rejected)}
          of={t("des envoyées")}
          tone="danger"
        />
      </div>
      <dl className="flex flex-wrap gap-x-8 gap-y-2 px-1 text-sm">
        {secondary.map((s) => (
          <div key={s.label} className="flex items-baseline gap-2">
            <dt className="text-muted-foreground">{t(s.label)}</dt>
            <dd className="font-medium tabular-nums">{s.value}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}
