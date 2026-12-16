"use client";

import { ArrowDown, ArrowUp, ChevronLeft, ChevronRight, ChevronsUpDown, Search } from "lucide-react";
import { useMemo, useState } from "react";
import { RatingsChart, type EntitySeries, type RoundInfo } from "@/components/ratings-chart";
import { Sparkline } from "@/components/sparkline";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { MIN_RACES, type ImprovementRow } from "@/lib/ratings/improvement";

export type SeasonRow = ImprovementRow & { team: string };

const PAGE_SIZE = 10;

/** Lower-case and strip accents so "perez" finds "Pérez". */
const fold = (s: string) => s.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase();

type SortKey = "change" | "start" | "end" | "name";

const sorters: Record<SortKey, (a: SeasonRow, b: SeasonRow) => number> = {
  change: (a, b) => a.change - b.change,
  start: (a, b) => a.start - b.start,
  end: (a, b) => a.end - b.end,
  name: (a, b) => a.name.localeCompare(b.name),
};

const signed = (r: number) => (r > 0 ? `+${r}` : r < 0 ? `−${Math.abs(r)}` : "0");

/** Rating change per driver in one season, as a sortable table above the season's chart. */
export function MostImproved({
  seasons,
  rowsBySeason,
  items,
  rounds,
}: {
  seasons: number[];
  rowsBySeason: Record<number, SeasonRow[]>;
  items: EntitySeries[];
  rounds: RoundInfo[];
}) {
  const newestFirst = useMemo(() => [...seasons].reverse(), [seasons]);
  const [season, setSeason] = useState(() => seasons[seasons.length - 1]);
  const [sort, setSort] = useState<{ key: SortKey; dir: 1 | -1 }>({ key: "change", dir: -1 });
  const [query, setQuery] = useState("");
  const [page, setPage] = useState(0);

  const rows = useMemo(() => rowsBySeason[season] ?? [], [rowsBySeason, season]);

  // Rank is by change and stays put while sorting or searching.
  const rank = useMemo(
    () => new Map([...rows].sort((a, b) => b.change - a.change).map((r, i) => [r.id, i + 1])),
    [rows],
  );

  const matches = useMemo(() => {
    const q = fold(query.trim());
    const found = q ? rows.filter((r) => fold(`${r.name} ${r.team}`).includes(q)) : rows;
    return [...found].sort((a, b) => sort.dir * sorters[sort.key](a, b));
  }, [rows, query, sort]);

  const pages = Math.max(1, Math.ceil(matches.length / PAGE_SIZE));
  const current = Math.min(page, pages - 1);
  const visible = matches.slice(current * PAGE_SIZE, (current + 1) * PAGE_SIZE);

  const head = (key: SortKey, label: string, align: "left" | "right" = "left") => {
    const active = sort.key === key;
    const Icon = !active ? ChevronsUpDown : sort.dir === 1 ? ArrowUp : ArrowDown;
    return (
      <TableHead
        className={align === "right" ? "text-right" : undefined}
        aria-sort={active ? (sort.dir === 1 ? "ascending" : "descending") : "none"}
      >
        <button
          type="button"
          onClick={() => {
            setPage(0);
            setSort((s) =>
              s.key === key ? { key, dir: (-s.dir) as 1 | -1 } : { key, dir: key === "name" ? 1 : -1 },
            );
          }}
          className="inline-flex items-center gap-1 hover:text-foreground"
        >
          {label}
          <Icon className={active ? "size-3.5" : "size-3.5 opacity-40"} />
        </button>
      </TableHead>
    );
  };

  return (
    <div className="space-y-6">
      <div className="space-y-3">
        <div className="flex flex-wrap items-center gap-2">
          <Select
            value={String(season)}
            onValueChange={(v) => {
              if (!v) return;
              setSeason(Number(v));
              setPage(0);
            }}
            items={newestFirst.map((y) => ({ value: String(y), label: String(y) }))}
          >
            <SelectTrigger className="w-28" aria-label="Season">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {newestFirst.map((y) => (
                <SelectItem key={y} value={String(y)}>
                  {y}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <div className="relative max-w-xs flex-1">
            <Search aria-hidden className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              type="search"
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                setPage(0);
              }}
              placeholder="Search drivers or teams"
              aria-label="Search drivers"
              className="pl-8"
            />
          </div>
        </div>
        <div className="overflow-x-auto">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="w-8 text-right">#</TableHead>
                {head("name", "Driver")}
                <TableHead>Team</TableHead>
                {head("start", "Start", "right")}
                {head("end", "End", "right")}
                {head("change", "Change", "right")}
                <TableHead className="text-right">Races</TableHead>
                <TableHead>Trajectory</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {visible.length === 0 && (
                <TableRow>
                  <TableCell colSpan={8} className="py-8 text-center text-muted-foreground">
                    {query.trim() ? `No drivers match “${query}”.` : `No drivers with ${MIN_RACES}+ races in ${season}.`}
                  </TableCell>
                </TableRow>
              )}
              {visible.map((r) => {
                const shown = Math.round(r.end) - Math.round(r.start);
                return (
                <TableRow key={r.id}>
                  <TableCell className="text-right text-muted-foreground tabular-nums">{rank.get(r.id)}</TableCell>
                  <TableCell className="font-medium whitespace-nowrap">
                    <span className="flex items-center gap-2">
                      <span aria-hidden className="h-0.5 w-3 shrink-0 rounded-full" style={{ background: r.color }} />
                      {r.name}
                      {r.rookie && <Badge variant="secondary">rookie</Badge>}
                    </span>
                  </TableCell>
                  <TableCell className="whitespace-nowrap text-muted-foreground">{r.team}</TableCell>
                  <TableCell className="text-right tabular-nums text-muted-foreground">{r.start.toFixed(0)}</TableCell>
                  <TableCell className="text-right tabular-nums">{r.end.toFixed(0)}</TableCell>
                  <TableCell
                    className={`text-right font-medium tabular-nums ${
                      shown > 0
                        ? "text-green-600 dark:text-green-400"
                        : shown < 0
                          ? "text-red-600 dark:text-red-400"
                          : "text-muted-foreground"
                    }`}
                  >
                    {signed(shown)}
                  </TableCell>
                  <TableCell className="text-right tabular-nums text-muted-foreground">{r.races}</TableCell>
                  <TableCell>
                    <Sparkline
                      values={r.trajectory}
                      color={r.color}
                      label={`${r.name}: ${r.start.toFixed(0)} to ${r.end.toFixed(0)}`}
                    />
                  </TableCell>
                </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </div>
        <div className="flex items-center justify-between gap-3 text-sm text-muted-foreground">
          <span>
            {matches.length === 0
              ? "0 drivers"
              : `${current * PAGE_SIZE + 1}–${current * PAGE_SIZE + visible.length} of ${matches.length} drivers`}
          </span>
          <div className="flex items-center gap-2">
            <Button variant="outline" size="sm" onClick={() => setPage(current - 1)} disabled={current === 0}>
              <ChevronLeft /> Previous
            </Button>
            <span className="tabular-nums">
              Page {current + 1} of {pages}
            </span>
            <Button variant="outline" size="sm" onClick={() => setPage(current + 1)} disabled={current >= pages - 1}>
              Next <ChevronRight />
            </Button>
          </div>
        </div>
      </div>
      <RatingsChart items={items} rounds={rounds} noun="driver" season={season} hideSeasonPicker />
    </div>
  );
}
