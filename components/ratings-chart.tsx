"use client";

import { EntityMultiSelect } from "./entity-multiselect";
import { useEffect, useMemo, useRef, useState } from "react";

export type RatingPoint = { round: number; rating: number };
export type EntitySeries = {
  id: string;
  name: string;
  /** Compact name for direct labels. */
  short: string;
  final: number;
  color: string;
  points: RatingPoint[];
};
export type RoundInfo = { round: number; raceName: string };

const HEIGHT = 420;
const MARGIN = { top: 16, right: 104, bottom: 48, left: 48 };

function niceStep(span: number): number {
  const target = span / 6;
  const pow = 10 ** Math.floor(Math.log10(target));
  const n = target / pow;
  return (n <= 1 ? 1 : n <= 2 ? 2 : n <= 5 ? 5 : 10) * pow;
}

function shortRace(name: string): string {
  return name.replace(/^Formula 1 /, "").replace(/ \d{4}$/, "");
}

function useWidth<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  const [width, setWidth] = useState(800);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(([entry]) => setWidth(entry.contentRect.width));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return [ref, width] as const;
}

export function RatingsChart({
  items,
  rounds,
  noun,
  defaultFocus = [],
}: {
  items: EntitySeries[];
  rounds: RoundInfo[];
  /** "driver" or "team", used in labels. */
  noun: string;
  /** Ids selected on load; empty shows everyone. */
  defaultFocus?: string[];
}) {
  // Entities in focus; empty means show everyone.
  const [selected, setSelected] = useState<Set<string>>(
    () => new Set(defaultFocus.filter((id) => items.some((d) => d.id === id))),
  );
  const [hover, setHover] = useState<{ index: number; driver: string | null } | null>(null);
  const [wrapRef, width] = useWidth<HTMLDivElement>();

  const focusing = selected.size > 0;
  const visible = useMemo(
    () => (focusing ? items.filter((d) => selected.has(d.id)) : items),
    [items, focusing, selected],
  );

  const roundIndex = useMemo(
    () => new Map(rounds.map((r, i) => [r.round, i])),
    [rounds],
  );

  // y scale fits what is on screen, padded and snapped to round numbers.
  const { yMin, yMax, ticks } = useMemo(() => {
    let lo = Infinity;
    let hi = -Infinity;
    for (const d of visible)
      for (const p of d.points) {
        lo = Math.min(lo, p.rating);
        hi = Math.max(hi, p.rating);
      }
    if (!Number.isFinite(lo)) return { yMin: 1480, yMax: 1520, ticks: [1480, 1500, 1520] };
    const step = niceStep(Math.max(hi - lo, 6));
    const yMin = Math.floor((lo - step * 0.1) / step) * step;
    const yMax = Math.ceil((hi + step * 0.1) / step) * step;
    const ticks: number[] = [];
    for (let v = yMin; v <= yMax + 1e-9; v += step) ticks.push(v);
    return { yMin, yMax, ticks };
  }, [visible]);

  const innerW = Math.max(width - MARGIN.left - MARGIN.right, 50);
  const innerH = HEIGHT - MARGIN.top - MARGIN.bottom;
  const x = (i: number) =>
    MARGIN.left + (rounds.length > 1 ? (i / (rounds.length - 1)) * innerW : innerW / 2);
  const y = (v: number) => MARGIN.top + (1 - (v - yMin) / (yMax - yMin)) * innerH;
  const tickEvery = width < 520 ? 4 : width < 760 ? 2 : 1;

  const path = (d: EntitySeries) =>
    d.points
      .map((p, k) => `${k ? "L" : "M"}${x(roundIndex.get(p.round) ?? 0).toFixed(1)},${y(p.rating).toFixed(1)}`)
      .join("");

  const ratingAt = (d: EntitySeries, round: number) =>
    d.points.find((p) => p.round === round)?.rating;

  function onMove(e: React.PointerEvent<SVGSVGElement>) {
    const box = e.currentTarget.getBoundingClientRect();
    const px = e.clientX - box.left;
    const py = e.clientY - box.top;
    const frac = (px - MARGIN.left) / innerW;
    const index = Math.min(rounds.length - 1, Math.max(0, Math.round(frac * (rounds.length - 1))));
    let best: string | null = null;
    let bestDist = Infinity;
    for (const d of visible) {
      const r = ratingAt(d, rounds[index].round);
      if (r === undefined) continue;
      const dist = Math.abs(y(r) - py);
      if (dist < bestDist) {
        bestDist = dist;
        best = d.id;
      }
    }
    setHover({ index, driver: best });
  }

  const hovered = hover ? rounds[hover.index] : null;
  const tipRows = hover
    ? (focusing ? visible : visible.filter((d) => d.id === hover.driver))
        .map((d) => ({ d, rating: ratingAt(d, rounds[hover.index].round) }))
        .filter((r): r is { d: EntitySeries; rating: number } => r.rating !== undefined)
        .sort((a, b) => b.rating - a.rating)
    : [];

  const strokeFor = (d: EntitySeries) => d.color;

  const labelPositions = useMemo(() => {
    const rows = visible
      .filter((d) => d.points.length > 0)
      .map((d) => ({ d, ly: y(d.points[d.points.length - 1].rating) }))
      .sort((p, q) => p.ly - q.ly);
    for (let i = 1; i < rows.length; i++) rows[i].ly = Math.max(rows[i].ly, rows[i - 1].ly + 13);
    return rows;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible, yMin, yMax]);

  // Draw order: others first, hovered/selected on top.
  const drawn = [...visible].sort(
    (a, b) => Number(a.id === hover?.driver) - Number(b.id === hover?.driver),
  );

  return (
    <div className="viz-root space-y-4">
      <EntityMultiSelect
        items={[...items].sort((x, y) => y.final - x.final)}
        noun={noun}
        value={[...selected]}
        onChange={(ids) => setSelected(new Set(ids))}
      />
      <p className="text-xs text-muted-foreground">
        {focusing
          ? `Showing ${selected.size} of ${items.length} ${noun}s. Choose “Show all” to see everyone.`
          : `Showing all ${items.length} ${noun}s. Hover to identify a line.`}
      </p>

      <div ref={wrapRef} className="relative">
        <svg
          width={width}
          height={HEIGHT}
          role="img"
          aria-label={`${noun} Elo rating after each race`}
          onPointerMove={onMove}
          onPointerLeave={() => setHover(null)}
          className="block touch-pan-y select-none"
        >
          {ticks.map((t) => (
            <g key={t}>
              <line
                x1={MARGIN.left}
                x2={MARGIN.left + innerW}
                y1={y(t)}
                y2={y(t)}
                className={t === 1500 ? "stroke-muted-foreground" : "stroke-border"}
                strokeWidth={1}
                strokeDasharray={t === 1500 ? "4 3" : undefined}
              />
              <text x={MARGIN.left - 8} y={y(t)} dy="0.32em" textAnchor="end" className="fill-muted-foreground text-[11px]">
                {t}
              </text>
            </g>
          ))}
          {rounds.map((r, i) =>
            i % tickEvery === 0 ? (
              <text key={r.round} x={x(i)} y={HEIGHT - 26} textAnchor="middle" className="fill-muted-foreground text-[11px]">
                {r.round}
              </text>
            ) : null,
          )}
          <text x={MARGIN.left + innerW / 2} y={HEIGHT - 6} textAnchor="middle" className="fill-muted-foreground text-[10px]">
            Round (2026 season)
          </text>

          {hover && (
            <line
              x1={x(hover.index)}
              x2={x(hover.index)}
              y1={MARGIN.top}
              y2={MARGIN.top + innerH}
              stroke="var(--viz-crosshair)"
              strokeWidth={1}
            />
          )}

          {drawn.map((d) => {
            const isHover = d.id === hover?.driver;
            const dim = !focusing && hover?.driver && !isHover;
            return (
              <path
                key={d.id}
                d={path(d)}
                fill="none"
                stroke={strokeFor(d)}
                strokeWidth={focusing || isHover ? 2.25 : 1.5}
                strokeLinejoin="round"
                strokeLinecap="round"
                opacity={dim ? 0.22 : 1}
              />
            );
          })}

          {/* direct labels at the line end whenever few enough lines show, nudged apart */}
          {visible.length <= 12 &&
            labelPositions.map(({ d, ly }) => (
              <text key={d.id} x={x(rounds.length - 1) + 8} y={ly} dy="0.32em" className="fill-foreground text-[11px]">
                {d.short}
              </text>
            ))}

          {hover &&
            tipRows.map(({ d, rating }) => (
              <circle
                key={d.id}
                cx={x(hover.index)}
                cy={y(rating)}
                r={4}
                fill={strokeFor(d)}
                stroke="var(--background)"
                strokeWidth={2}
              />
            ))}
        </svg>

        {hover && hovered && tipRows.length > 0 && (
          <div
            className="pointer-events-none absolute top-2 z-10 min-w-40 rounded-lg border border-border bg-popover px-3 py-2 text-xs shadow-md"
            style={
              x(hover.index) > width / 2
                ? { right: width - x(hover.index) + 12 }
                : { left: x(hover.index) + 12 }
            }
          >
            <div className="mb-1 text-muted-foreground">
              R{hovered.round} · {shortRace(hovered.raceName)}
            </div>
            {tipRows.map(({ d, rating }) => (
              <div key={d.id} className="flex items-center justify-between gap-4">
                <span className="flex items-center gap-1.5 text-muted-foreground">
                  <span
                    aria-hidden
                    className="h-0.5 w-3 rounded-full"
                    style={{ background: strokeFor(d) }}
                  />
                  {d.name}
                </span>
                <span className="font-semibold text-foreground tabular-nums">{rating.toFixed(0)}</span>
              </div>
            ))}
          </div>
        )}
      </div>

      <details className="text-xs text-muted-foreground">
        <summary className="cursor-pointer">View as table (final ratings)</summary>
        <table className="mt-2 w-full max-w-md text-left">
          <thead>
            <tr>
              <th className="py-1 font-medium capitalize">{noun}</th>
              <th className="py-1 font-medium">Races</th>
              <th className="py-1 text-right font-medium">Final Elo</th>
            </tr>
          </thead>
          <tbody>
            {[...visible]
              .sort((a, b) => b.final - a.final)
              .map((d) => (
                <tr key={d.id} className="border-t border-border">
                  <td className="py-1 text-foreground">{d.name}</td>
                  <td className="py-1">{d.points.length}</td>
                  <td className="py-1 text-right tabular-nums text-foreground">{d.final.toFixed(0)}</td>
                </tr>
              ))}
          </tbody>
        </table>
      </details>
    </div>
  );
}
