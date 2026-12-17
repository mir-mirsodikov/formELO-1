"use client";

import { useMemo, useState } from "react";
import {
  Combobox,
  ComboboxContent,
  ComboboxEmpty,
  ComboboxInput,
  ComboboxItem,
  ComboboxList,
} from "@/components/ui/combobox";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import {
  listDrivers,
  pairHistory,
  teammatesOf,
  type DriverEntry,
  type YearsData,
} from "@/lib/teammates/history";
import { sideColors } from "@/lib/teammates/bar-colors";

const surname = (name: string) => name.trim().split(/\s+/).pop() ?? name;
const span = (x: { firstYear: number; lastYear: number }) =>
  x.firstYear === x.lastYear ? String(x.firstYear) : `${x.firstYear}–${x.lastYear}`;

/** A split bar: A's count, draws, B's count, with a surface gap between segments. */
function SplitBar({ a, draws, b, aColor, bColor }: { a: number; draws: number; b: number; aColor: string; bColor: string }) {
  const total = a + draws + b;
  if (total === 0) return <div className="h-2 rounded-full bg-muted" />;
  const seg = (n: number, color: string) =>
    n > 0 ? <div style={{ flex: n, background: color }} className="rounded-full" /> : null;
  return (
    <div className="flex h-2 gap-0.5" role="img" aria-label={`${a} to ${b}, ${draws} level`}>
      {seg(a, aColor)}
      {seg(draws, "var(--muted-foreground)")}
      {seg(b, bColor)}
    </div>
  );
}

/** One career metric: A's count, the bar, B's count, and draws under the bar. */
function Metric({
  title,
  a,
  b,
  draws,
  aColor,
  bColor,
}: {
  title: string;
  a: number;
  b: number;
  draws: number;
  aColor: string;
  bColor: string;
}) {
  return (
    <div className="space-y-1">
      <div className="text-sm font-medium">{title}</div>
      <div className="flex items-center gap-3 text-sm tabular-nums">
        <strong className="w-10 shrink-0 text-right">{a}</strong>
        <div className="min-w-0 flex-1">
          <SplitBar a={a} draws={draws} b={b} aColor={aColor} bColor={bColor} />
        </div>
        <strong className="w-10 shrink-0">{b}</strong>
      </div>
      {draws > 0 && <p className="text-center text-xs text-muted-foreground tabular-nums">level {draws}</p>}
    </div>
  );
}

/** Pick a driver and one of their teammates; show the career total and each season together. */
export function TeammateH2H({ years, defaultDriverId }: { years: YearsData; defaultDriverId?: string }) {
  const drivers = useMemo(() => listDrivers(years), [years]);
  const [driverId, setDriverId] = useState(
    () => drivers.find((d) => d.id === defaultDriverId)?.id ?? drivers[0]?.id ?? "",
  );
  const driver = drivers.find((d) => d.id === driverId) ?? null;
  const mates = useMemo(() => (driverId ? teammatesOf(years, driverId) : []), [years, driverId]);
  const [mateId, setMateId] = useState(() => mates[0]?.id ?? "");
  const mate = mates.find((m) => m.id === mateId) ?? mates[0] ?? null;
  const history = useMemo(
    () => (driver && mate ? pairHistory(years, driver.id, mate.id) : null),
    [years, driver, mate],
  );

  const chooseDriver = (next: DriverEntry | null) => {
    if (!next) return;
    setDriverId(next.id);
    const nextMates = teammatesOf(years, next.id);
    if (!nextMates.some((m) => m.id === mateId)) setMateId(nextMates[0]?.id ?? "");
  };

  const an = driver ? surname(driver.name) : "";
  const bn = mate ? surname(mate.name) : "";
  // Teammates usually share a team colour; keep the two sides of each bar apart.
  const colors = sideColors(driver?.color ?? "", mate?.color ?? "");

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center gap-2">
        <Combobox
          items={drivers}
          value={driver}
          onValueChange={chooseDriver}
          itemToStringLabel={(d: DriverEntry) => d.name}
          itemToStringValue={(d: DriverEntry) => d.id}
          isItemEqualToValue={(x: DriverEntry, y: DriverEntry) => x.id === y.id}
        >
          <ComboboxInput placeholder="Search drivers" aria-label="Driver" className="w-full max-w-64" />
          <ComboboxContent>
            <ComboboxEmpty>No drivers found.</ComboboxEmpty>
            <ComboboxList>
              {(d: DriverEntry) => (
                <ComboboxItem key={d.id} value={d}>
                  <span aria-hidden className="h-0.5 w-3 shrink-0 rounded-full" style={{ background: d.color }} />
                  <span className="flex-1">{d.name}</span>
                  <span className="text-xs text-muted-foreground tabular-nums">{span(d)}</span>
                </ComboboxItem>
              )}
            </ComboboxList>
          </ComboboxContent>
        </Combobox>
        {mates.length > 0 && (
          <Select
            value={mate?.id ?? null}
            onValueChange={(v) => v && setMateId(v)}
            items={mates.map((m) => ({ value: m.id, label: `${m.name} · ${span(m)}` }))}
          >
            <SelectTrigger className="w-full max-w-64" aria-label="Teammate">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {mates.map((m) => (
                <SelectItem key={m.id} value={m.id}>
                  <span aria-hidden className="h-0.5 w-3 shrink-0 rounded-full" style={{ background: m.color }} />
                  {m.name} · {span(m)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        )}
      </div>

      {!driver || !mate || !history ? (
        <p className="text-sm text-muted-foreground">
          {driver ? `${driver.name} has no teammates in the data.` : "No drivers with teammates in the data."}
        </p>
      ) : (
        <>
          <div className="space-y-4">
            <div className="space-y-1">
              <h3 className="flex flex-wrap items-center gap-2 text-lg font-semibold">
                <span aria-hidden className="h-0.5 w-4 rounded-full" style={{ background: colors.a }} />
                {an}
                <span className="text-muted-foreground">vs</span>
                <span aria-hidden className="h-0.5 w-4 rounded-full" style={{ background: colors.b }} />
                {bn}
              </h3>
              <p className="text-xs text-muted-foreground">
                {history.career.rounds} {history.career.rounds === 1 ? "race" : "races"} together
                {history.career.rounds < 5 ? " (too few to say much)" : ""}
              </p>
            </div>
            <div className="space-y-4">
              <Metric title="Race finish" {...history.career.race} aColor={colors.a} bColor={colors.b} />
              <div className="space-y-1">
                <Metric
                  title="Qualifying"
                  a={history.career.qualy.a}
                  b={history.career.qualy.b}
                  draws={history.career.qualy.draws}
                  aColor={colors.a}
                  bColor={colors.b}
                />
                {history.career.qualy.gapPct !== null && (
                  <p className="text-xs text-muted-foreground">
                    {history.career.qualy.gapPct < 0 ? an : bn} faster by{" "}
                    {Math.abs(history.career.qualy.gapPct).toFixed(2)}% of a lap on average.
                  </p>
                )}
              </div>
              <Metric title="Points" {...history.career.points} draws={0} aColor={colors.a} bColor={colors.b} />
            </div>
          </div>

          <div className="overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Year</TableHead>
                  <TableHead>Team</TableHead>
                  <TableHead className="text-right">Races</TableHead>
                  <TableHead className="text-right">Race</TableHead>
                  <TableHead className="text-right">Qualy</TableHead>
                  <TableHead className="text-right">Points</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {history.seasons.map(({ year, teamName, pair }) => (
                  <TableRow key={`${year}-${teamName}`}>
                    <TableCell className="tabular-nums">{year}</TableCell>
                    <TableCell className="whitespace-nowrap text-muted-foreground">{teamName}</TableCell>
                    <TableCell className="text-right tabular-nums">{pair.rounds}</TableCell>
                    <TableCell className="text-right whitespace-nowrap tabular-nums">
                      {pair.race.a}–{pair.race.b}
                    </TableCell>
                    <TableCell className="text-right whitespace-nowrap tabular-nums">
                      {pair.qualy.a}–{pair.qualy.b}
                    </TableCell>
                    <TableCell className="text-right whitespace-nowrap tabular-nums">
                      {pair.points.a}–{pair.points.b}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        </>
      )}
    </div>
  );
}
