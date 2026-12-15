"use client";

import {
  CategoryScale,
  Chart as ChartJS,
  LinearScale,
  LineElement,
  PointElement,
  Tooltip,
  type ChartDataset,
  type ChartOptions,
  type Plugin,
} from "chart.js";
import { useEffect, useMemo, useState } from "react";
import { Line } from "react-chartjs-2";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { EntityMultiSelect } from "./entity-multiselect";

ChartJS.register(CategoryScale, LinearScale, LineElement, PointElement, Tooltip);

export type RatingPoint = { year: number; round: number; rating: number };
export type EntitySeries = {
  id: string;
  name: string;
  /** Compact name for direct labels. */
  short: string;
  final: number;
  color: string;
  points: RatingPoint[];
};
export type RoundInfo = { year: number; round: number; raceName: string };

type Theme = { text: string; muted: string; grid: string; popover: string; border: string; bg: string; font: string };
type Dataset = ChartDataset<"line", (number | null)[]> & { short: string; entityId: string };

const LABEL_LIMIT = 12;
const FALLBACK_THEME: Theme = {
  text: "#171717",
  muted: "#737373",
  grid: "#e5e5e5",
  popover: "#ffffff",
  border: "#e5e5e5",
  bg: "#ffffff",
  font: "sans-serif",
};

function shortRace(name: string): string {
  return name.replace(/^Formula 1 /, "").replace(/ \d{4}$/, "");
}

/** Canvas can't read CSS variables, so resolve the page's tokens (and follow light/dark). */
function useTheme(): Theme {
  const [theme, setTheme] = useState<Theme>(FALLBACK_THEME);
  useEffect(() => {
    const read = () => {
      const probe = document.createElement("span");
      document.body.appendChild(probe);
      const resolve = (v: string) => {
        probe.style.color = `var(${v})`;
        return getComputedStyle(probe).color;
      };
      setTheme({
        text: resolve("--foreground"),
        muted: resolve("--muted-foreground"),
        grid: resolve("--border"),
        popover: resolve("--popover"),
        border: resolve("--border"),
        bg: resolve("--background"),
        font: getComputedStyle(document.body).fontFamily,
      });
      probe.remove();
    };
    read();
    const mq = window.matchMedia("(prefers-color-scheme: dark)");
    mq.addEventListener("change", read);
    return () => mq.removeEventListener("change", read);
  }, []);
  return theme;
}

/** Dashed reference line at the 1500 starting rating, when it is in view. */
const baselinePlugin = (t: Theme): Plugin<"line"> => ({
  id: "baseline1500",
  beforeDatasetsDraw(chart) {
    const { ctx, chartArea, scales } = chart;
    const y = scales.y.getPixelForValue(1500);
    if (y < chartArea.top || y > chartArea.bottom) return;
    ctx.save();
    ctx.strokeStyle = t.muted;
    ctx.setLineDash([4, 3]);
    ctx.beginPath();
    ctx.moveTo(chartArea.left, y);
    ctx.lineTo(chartArea.right, y);
    ctx.stroke();
    ctx.restore();
  },
});

/** Vertical hairline at the hovered round. */
const crosshairPlugin = (t: Theme): Plugin<"line"> => ({
  id: "crosshair",
  beforeDatasetsDraw(chart) {
    const active = chart.tooltip?.getActiveElements() ?? [];
    if (!active.length) return;
    const { ctx, chartArea } = chart;
    const x = active[0].element.x;
    ctx.save();
    ctx.strokeStyle = t.muted;
    ctx.globalAlpha = 0.6;
    ctx.beginPath();
    ctx.moveTo(x, chartArea.top);
    ctx.lineTo(x, chartArea.bottom);
    ctx.stroke();
    ctx.restore();
  },
});

/** Names at each line's right end, nudged apart so they don't overlap. */
const endLabelsPlugin = (t: Theme): Plugin<"line"> => ({
  id: "endLabels",
  afterDatasetsDraw(chart) {
    const sets = chart.data.datasets as Dataset[];
    if (sets.length === 0 || sets.length > LABEL_LIMIT) return;
    const rows = sets
      .map((ds, i) => {
        const data = chart.getDatasetMeta(i).data;
        for (let k = data.length - 1; k >= 0; k--) {
          if (ds.data[k] !== null && ds.data[k] !== undefined) return { label: ds.short, y: data[k].y };
        }
        return null;
      })
      .filter((r): r is { label: string; y: number } => r !== null)
      .sort((a, b) => a.y - b.y);
    for (let i = 1; i < rows.length; i++) rows[i].y = Math.max(rows[i].y, rows[i - 1].y + 13);
    const { ctx, chartArea } = chart;
    ctx.save();
    ctx.fillStyle = t.text;
    ctx.font = `11px ${t.font}`;
    ctx.textBaseline = "middle";
    for (const r of rows) ctx.fillText(r.label, chartArea.right + 8, r.y);
    ctx.restore();
  },
});

export function RatingsChart({
  items,
  rounds,
  noun,
  defaultFocus = [],
  season: seasonProp,
  hideSeasonPicker = false,
}: {
  items: EntitySeries[];
  rounds: RoundInfo[];
  /** "driver" or "team", used in labels. */
  noun: string;
  /** Ids selected on load; empty shows everyone. */
  defaultFocus?: string[];
  /** When set, the chart shows this season instead of its own picker's. */
  season?: number;
  /** Hide the built-in season picker (for a parent that supplies `season`). */
  hideSeasonPicker?: boolean;
}) {
  // Entities in focus; empty means show everyone.
  const [selected, setSelected] = useState<Set<string>>(
    () => new Set(defaultFocus.filter((id) => items.some((d) => d.id === id))),
  );
  const [hoverId, setHoverId] = useState<string | null>(null);
  const theme = useTheme();

  const seasons = useMemo(() => [...new Set(rounds.map((r) => r.year))].sort((a, b) => a - b), [rounds]);
  const [seasonState, setSeason] = useState(() => seasons[seasons.length - 1]);
  const season = seasonProp ?? seasonState;

  // When the season changes (picker or parent), keep only entities who raced in it.
  const [prevSeason, setPrevSeason] = useState(season);
  if (prevSeason !== season) {
    setPrevSeason(season);
    const present = new Set(items.filter((d) => d.points.some((p) => p.year === season)).map((d) => d.id));
    setSelected((prev) => new Set([...prev].filter((id) => present.has(id))));
  }
  const seasonRounds = useMemo(() => rounds.filter((r) => r.year === season), [rounds, season]);

  // Only those who raced this season, with their rating at its end.
  const seasonItems = useMemo(
    () =>
      items.flatMap((d) => {
        const points = d.points.filter((p) => p.year === season);
        return points.length ? [{ ...d, points, final: points[points.length - 1].rating }] : [];
      }),
    [items, season],
  );

  const focusing = selected.size > 0;
  const visible = useMemo(
    () => (focusing ? seasonItems.filter((d) => selected.has(d.id)) : seasonItems),
    [seasonItems, focusing, selected],
  );

  const data = useMemo(() => {
    const roundNumbers = seasonRounds.map((r) => r.round);
    const datasets: Dataset[] = visible.map((d) => {
      const byRound = new Map(d.points.map((p) => [p.round, p.rating]));
      // With everyone showing, fade all but the line under the pointer.
      const dim = !focusing && hoverId !== null && hoverId !== d.id;
      return {
        label: d.name,
        short: d.short,
        entityId: d.id,
        data: roundNumbers.map((n) => byRound.get(n) ?? null),
        borderColor: dim ? `${d.color}38` : d.color,
        backgroundColor: d.color,
        borderWidth: focusing || hoverId === d.id ? 2.25 : 1.5,
        pointRadius: 0,
        pointHoverRadius: 4,
        pointHoverBackgroundColor: d.color,
        pointHoverBorderColor: theme.bg,
        pointHoverBorderWidth: 2,
        spanGaps: true,
        tension: 0,
        order: hoverId === d.id ? 0 : 1,
      };
    });
    return { labels: roundNumbers.map(String), datasets };
  }, [visible, seasonRounds, focusing, hoverId, theme.bg]);

  const options = useMemo<ChartOptions<"line">>(
    () => ({
      responsive: true,
      maintainAspectRatio: false,
      animation: false,
      layout: { padding: { right: 96, top: 8 } },
      // A focused set shares one tooltip per round; with everyone showing, identify the nearest line.
      interaction: focusing
        ? { mode: "index", intersect: false }
        : { mode: "nearest", intersect: false },
      onHover: (_event, elements) => {
        if (focusing) return setHoverId(null);
        const first = elements[0];
        setHoverId(first ? ((data.datasets[first.datasetIndex] as Dataset).entityId ?? null) : null);
      },
      scales: {
        x: {
          border: { display: false },
          grid: { display: false },
          ticks: { color: theme.muted, maxRotation: 0, autoSkip: true, font: { family: theme.font, size: 11 } },
          title: { display: true, text: `Round (${season} season)`, color: theme.muted, font: { family: theme.font, size: 10 } },
        },
        y: {
          grace: "6%",
          border: { display: false },
          grid: { color: theme.grid },
          ticks: { color: theme.muted, font: { family: theme.font, size: 11 }, callback: (v) => String(v) },
        },
      },
      plugins: {
        tooltip: {
          itemSort: (a, b) => (b.parsed.y ?? 0) - (a.parsed.y ?? 0),
          backgroundColor: theme.popover,
          titleColor: theme.muted,
          bodyColor: theme.text,
          borderColor: theme.border,
          borderWidth: 1,
          padding: 10,
          cornerRadius: 8,
          usePointStyle: true,
          titleFont: { family: theme.font, size: 12, weight: "normal" },
          bodyFont: { family: theme.font, size: 12 },
          callbacks: {
            title: (ctx) => {
              const r = seasonRounds[ctx[0]?.dataIndex ?? 0];
              return r ? `R${r.round} · ${shortRace(r.raceName)}` : "";
            },
            label: (ctx) => `${ctx.dataset.label}: ${(ctx.parsed.y ?? 0).toFixed(0)}`,
            labelColor: (ctx) => {
              const c = ctx.dataset.backgroundColor as string;
              return { borderColor: c, backgroundColor: c };
            },
            labelPointStyle: () => ({ pointStyle: "line", rotation: 0 }),
          },
        },
      },
    }),
    [focusing, data, seasonRounds, season, theme],
  );

  const plugins = useMemo(
    () => [baselinePlugin(theme), crosshairPlugin(theme), endLabelsPlugin(theme)],
    [theme],
  );

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        {seasons.length > 1 && !hideSeasonPicker && (
          <Select
            value={String(season)}
            onValueChange={(v) => {
              if (!v) return;
              setSeason(Number(v));
            }}
            items={[...seasons].reverse().map((y) => ({ value: String(y), label: String(y) }))}
          >
            <SelectTrigger className="w-28" aria-label="Season">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {[...seasons].reverse().map((y) => (
                <SelectItem key={y} value={String(y)}>
                  {y}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        )}
        <EntityMultiSelect
          items={[...seasonItems].sort((x, y) => y.final - x.final)}
          noun={noun}
          value={[...selected]}
          onChange={(ids) => setSelected(new Set(ids))}
        />
      </div>
      <p className="text-xs text-muted-foreground">
        {focusing && visible.length === 0
          ? `None of the selected ${noun}s raced in ${season}. Pick others or choose “Show all”.`
          : focusing
            ? `Showing ${visible.length} of ${seasonItems.length} ${noun}s in ${season}. Choose “Show all” to see everyone.`
            : `Showing all ${seasonItems.length} ${noun}s in ${season}. Hover to identify a line.`}
      </p>

      <div
        className="relative h-[420px]"
        role="img"
        aria-label={`${noun} Elo rating after each race`}
        onPointerLeave={() => setHoverId(null)}
      >
        <Line data={data} options={options} plugins={plugins} />
      </div>
    </div>
  );
}
