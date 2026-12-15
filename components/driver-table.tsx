"use client";

import { ArrowDown, ArrowUp, ChevronLeft, ChevronRight, ChevronsUpDown, Search } from "lucide-react";
import { useMemo, useState } from "react";
import { Sparkline } from "@/components/sparkline";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";

export type DriverRow = {
  id: string;
  name: string;
  team: string;
  color: string;
  races: number;
  /** Rating a driver debuts at; the baseline for Change and the sparkline. */
  start: number;
  /** Rating after their last race on record. */
  final: number;
  /** Highest rating they reached, and the race it came after. */
  peak: number;
  peakRace: string;
  /** First and last season they raced; for active drivers the last is the latest season. */
  firstYear: number;
  lastYear: number;
  /** Raced in the latest season, so still driving. */
  active: boolean;
  /** One value per round on record, null where the driver did not race. */
  trajectory: (number | null)[];
};

const PAGE_SIZE = 10;

/** Lower-case and strip accents so "perez" finds "Pérez". */
const fold = (s: string) => s.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase();

type SortKey = "name" | "team" | "peak" | "races";

const sorters: Record<SortKey, (a: DriverRow, b: DriverRow) => number> = {
  name: (a, b) => a.name.localeCompare(b.name),
  team: (a, b) => a.team.localeCompare(b.team) || a.name.localeCompare(b.name),
  peak: (a, b) => a.peak - b.peak,
  races: (a, b) => a.races - b.races,
};

/** Every driver, whatever the chart above has selected. Search, click a heading to sort, 10 per page. */
export function DriverTable({ rows }: { rows: DriverRow[] }) {
  const [sort, setSort] = useState<{ key: SortKey; dir: 1 | -1 }>({ key: "peak", dir: -1 });

  const [query, setQuery] = useState("");
  const [page, setPage] = useState(0);

  // Rank is by peak rating and stays put while sorting or searching.
  const rank = useMemo(
    () => new Map([...rows].sort((a, b) => b.peak - a.peak).map((r, i) => [r.id, i + 1])),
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
              s.key === key
                ? { key, dir: (-s.dir) as 1 | -1 }
                : { key, dir: key === "name" || key === "team" ? 1 : -1 },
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
    <div className="space-y-3">
      <div className="relative max-w-xs">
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
      <div className="overflow-x-auto">
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead className="w-8 text-right">#</TableHead>
            {head("name", "Driver")}
            {head("team", "Team")}
            {head("peak", "Peak ELO", "right")}
            <TableHead>Peak after</TableHead>
            <TableHead>Years</TableHead>
            {head("races", "Races", "right")}
            <TableHead>Trajectory</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {visible.length === 0 && (
            <TableRow>
              <TableCell colSpan={8} className="py-8 text-center text-muted-foreground">
                No drivers match “{query}”.
              </TableCell>
            </TableRow>
          )}
          {visible.map((r) => {
            return (
              <TableRow key={r.id}>
                <TableCell className="text-right text-muted-foreground tabular-nums">{rank.get(r.id)}</TableCell>
                <TableCell className="font-medium whitespace-nowrap">
                  <span className="flex items-center gap-2">
                    <span aria-hidden className="h-0.5 w-3 shrink-0 rounded-full" style={{ background: r.color }} />
                    <span
                      data-active={r.active}
                      className={r.active ? "rounded bg-yellow-200 px-1.5 py-0.5 dark:bg-yellow-400/25" : undefined}
                    >
                      {r.name}
                    </span>
                  </span>
                </TableCell>
                <TableCell className="whitespace-nowrap text-muted-foreground">{r.team}</TableCell>
                <TableCell className="text-right font-medium tabular-nums">{r.peak.toFixed(0)}</TableCell>
                <TableCell className="whitespace-nowrap text-muted-foreground">{r.peakRace}</TableCell>
                <TableCell className="whitespace-nowrap text-muted-foreground tabular-nums">
                  {r.firstYear === r.lastYear ? r.firstYear : `${r.firstYear}–${r.lastYear}`}
                </TableCell>
                <TableCell className="text-right tabular-nums text-muted-foreground">{r.races}</TableCell>
                <TableCell>
                  <Sparkline
                    values={r.trajectory}
                    color={r.color}
                    label={`${r.name}: ${r.start.toFixed(0)} to ${r.final.toFixed(0)}`}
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
  );
}
