"use client";

import { useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import type { Interval, TeammatePair } from "@/lib/teammates/teammates";

export type TeamH2H = { id: string; name: string; color?: string; pairs: TeammatePair[] };

const surname = (name: string) => name.split(" ").slice(-1)[0];
const pct = (x: number) => `${Math.round(x * 100)}%`;

/** Who the interval favours: the share excludes 50% on one side, or it is too close to call. */
function verdict(share: Interval | null, a: string, b: string): { label: string; clear: boolean } {
  if (!share) return { label: "No decisive results", clear: false };
  if (share.lo > 0.5) return { label: `${a} ahead`, clear: true };
  if (share.hi < 0.5) return { label: `${b} ahead`, clear: true };
  return { label: "Too close to call", clear: false };
}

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

function Row({
  title,
  a,
  b,
  draws,
  aColor,
  bColor,
  aName,
  bName,
  share,
  note,
}: {
  title: string;
  a: number;
  b: number;
  draws: number;
  aColor: string;
  bColor: string;
  aName: string;
  bName: string;
  share: Interval | null;
  note?: string;
}) {
  const v = verdict(share, aName, bName);
  return (
    <div className="space-y-1.5">
      <div className="flex items-baseline justify-between gap-2 text-sm">
        <span className="font-medium">{title}</span>
        <Badge variant={v.clear ? "default" : "secondary"}>{v.label}</Badge>
      </div>
      <SplitBar a={a} draws={draws} b={b} aColor={aColor} bColor={bColor} />
      <div className="flex justify-between text-xs tabular-nums">
        <span>
          {aName} <strong>{a}</strong>
        </span>
        {draws > 0 && <span className="text-muted-foreground">level {draws}</span>}
        <span>
          <strong>{b}</strong> {bName}
        </span>
      </div>
      <p className="text-xs text-muted-foreground">
        {share
          ? `${aName} ahead in ${pct(share.p)} of decided sessions (95% range ${pct(share.lo)} to ${pct(share.hi)}).`
          : "No decided sessions."}
        {note ? ` ${note}` : ""}
      </p>
    </div>
  );
}

export function TeammateH2H({ teams }: { teams: TeamH2H[] }) {
  const [teamId, setTeamId] = useState(teams[0]?.id ?? "");
  const team = teams.find((t) => t.id === teamId) ?? teams[0];
  if (!team) return null;

  return (
    <div className="space-y-4">
      <Select
        value={teamId}
        onValueChange={(v) => v && setTeamId(v)}
        items={teams.map((t) => ({ value: t.id, label: t.name }))}
      >
        <SelectTrigger className="w-64" aria-label="Team">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {teams.map((t) => (
            <SelectItem key={t.id} value={t.id}>
              <span aria-hidden className="h-2 w-2 rounded-full" style={{ background: t.color ?? "var(--muted-foreground)" }} />
              {t.name}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>

      <div className="grid gap-4 md:grid-cols-2">
        {team.pairs.map((p) => {
          const an = surname(p.a.name);
          const bn = surname(p.b.name);
          const gap = p.qualy.gapPct;
          return (
            <Card key={`${p.a.id}-${p.b.id}`}>
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <span aria-hidden className="h-0.5 w-4 rounded-full" style={{ background: p.a.color }} />
                  {an}
                  <span className="text-muted-foreground">vs</span>
                  <span aria-hidden className="h-0.5 w-4 rounded-full" style={{ background: p.b.color }} />
                  {bn}
                </CardTitle>
                <p className="text-xs text-muted-foreground">
                  {p.rounds} {p.rounds === 1 ? "race" : "races"} together
                  {p.rounds < 5 ? " (too few to say much)" : ""}
                </p>
              </CardHeader>
              <CardContent className="space-y-5">
                <Row
                  title="Race finish"
                  {...p.race}
                  aColor={p.a.color}
                  bColor={p.b.color}
                  aName={an}
                  bName={bn}
                />
                <Row
                  title="Qualifying"
                  {...p.qualy}
                  aColor={p.a.color}
                  bColor={p.b.color}
                  aName={an}
                  bName={bn}
                  note={
                    gap === null
                      ? undefined
                      : `${gap < 0 ? an : bn} faster by ${Math.abs(gap).toFixed(2)}% of a lap on average.`
                  }
                />
                <div className="space-y-1.5">
                  <div className="text-sm font-medium">Points</div>
                  <SplitBar a={p.points.a} draws={0} b={p.points.b} aColor={p.a.color} bColor={p.b.color} />
                  <div className="flex justify-between text-xs tabular-nums">
                    <span>
                      {an} <strong>{p.points.a}</strong>
                    </span>
                    <span>
                      <strong>{p.points.b}</strong> {bn}
                    </span>
                  </div>
                </div>
              </CardContent>
            </Card>
          );
        })}
      </div>
    </div>
  );
}
