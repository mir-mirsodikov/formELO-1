import type { Metadata } from "next";
import Link from "next/link";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { Math } from "@/components/math";

export const metadata: Metadata = {
  title: "Methodology · FormELO 1",
  description: "How the FormELO 1 ratings and teammate comparisons are calculated, and where they fall short.",
};

type Score = { logLoss: number; brier: number; n: number };
type Backtest = {
  chosen: { kDriver: number; kTeam: number; scale: number };
  singleParams: { kDriver: number; kTeam: number; scale: number };
  scores: { split: Score; single: Score; coinFlip: Score };
};

async function loadBacktest() {
  "use cache";
  const raw = await readFile(path.join(process.cwd(), "data/derived/backtest.json"), "utf8");
  return JSON.parse(raw) as Backtest;
}

const H2 = "text-2xl font-semibold tracking-tight";
const P = "text-sm leading-relaxed text-muted-foreground";

export default async function Methodology() {
  const { chosen, scores } = await loadBacktest();
  const f3 = (n: number) => n.toFixed(3);
  const pairs = scores.split.n.toLocaleString("en-US");

  return (
    <main className="mx-auto w-full max-w-3xl flex-1 space-y-12 px-4 py-10 sm:px-6">
      <header className="space-y-2">
        <Link href="/" className="text-sm text-muted-foreground underline underline-offset-4">
          ← Ratings
        </Link>
        <h1 className="text-4xl font-semibold tracking-tight">Methodology</h1>
        <p className="text-muted-foreground">
          How the numbers are made, how well they predict results, and where they should not be
          trusted.
        </p>
      </header>

      <section className="space-y-3">
        <h2 className={H2}>The short version</h2>
        <ul className={`${P} list-disc space-y-2 pl-5`}>
          <li>
            Every driver and team starts at 1500. Beating someone you were expected to lose to
            raises your rating a lot; beating someone you were expected to beat barely moves it.
          </li>
          <li>
            A race is scored as many head-to-heads: each driver against every other driver. Who
            finished ahead of whom is all the model sees.
          </li>
          <li>
            Each result is split in two. What both teammates share moves the <em>team</em> rating.
            What separates them moves the <em>driver</em> ratings.
          </li>
          <li>
            Ratings are estimates. Driver ratings are only reliable <em>within</em> a team, and the
            fit below is measured on the same data used to tune the model.
          </li>
        </ul>
      </section>

      <section className="space-y-3">
        <h2 className={H2}>1. Elo in two lines</h2>
        <p className={P}>
          Elo gives each player a rating <Math tex="R" />. The chance that <Math tex="A" /> beats{" "}
          <Math tex="B" /> depends only on the gap between them:
        </p>
        <Math block tex="E_{AB} = \frac{1}{1 + 10^{\,(R_B - R_A)/s}}" />
        <p className={P}>
          Equal ratings give 50%. The scale <Math tex="s" /> sets how fast the odds tilt as the gap
          grows; here <Math tex={`s = ${chosen.scale}`} />, so a 200-point lead means about a 91%
          chance. After the result, with score <Math tex="S" /> (1 win, 0.5 draw, 0 loss):
        </p>
        <Math block tex="R_A \leftarrow R_A + K\,(S_A - E_{AB})" />
        <p className={P}>
          <Math tex="S - E" /> is the surprise. <Math tex="K" /> is how far one result can move a
          rating: larger reacts faster and is noisier.
        </p>
      </section>

      <section className="space-y-3">
        <h2 className={H2}>2. From two players to a race</h2>
        <p className={P}>
          A race has about twenty entrants. Every pair is a match: if driver <Math tex="i" />{" "}
          finished ahead of <Math tex="j" />, then <Math tex="S_{ij}=1" />. Driver{" "}
          <Math tex="i" />
          &rsquo;s average surprise over the <Math tex="N" /> entrants is
        </p>
        <Math block tex="r_i = \frac{1}{N-1}\sum_{j\neq i}\left(S_{ij} - E_{ij}\right)" />
        <p className={P}>
          Dividing by <Math tex="N-1" /> stops a 20-car race moving ratings 19 times as far as a
          single match. Surprises cancel across the field (<Math tex="\sum_i r_i = 0" />), and a
          test checks that.
        </p>
        <h3 className="text-base font-medium">How results are ordered</h3>
        <ul className={`${P} list-disc space-y-1 pl-5`}>
          <li>Classified finishers are ordered by finishing position.</li>
          <li>Lapped finishers come after all classified ones, fewer laps down first.</li>
          <li>
            Any retirement counts as a loss to every finisher and a draw with other retirements,
            whatever the cause. A car failure costs the driver and the team rating alike.
          </li>
          <li>Drivers who did not start are left out of that race.</li>
          <li>Sprint races are not used.</li>
        </ul>
      </section>

      <section className="space-y-3">
        <h2 className={H2}>3. Separating driver from car</h2>
        <p className={P}>
          A driver&rsquo;s expected performance is their own rating plus their car&rsquo;s, and
          that sum goes into the formula above:
        </p>
        <Math block tex="P_i = D_i + T_{T(i)}" />
        <p className={P}>
          Then <Math tex="r_i" /> is split. The team&rsquo;s share is the average surprise of its
          drivers, <Math tex="\bar r_T" />. The driver&rsquo;s share is what is left:
        </p>
        <Math
          block
          tex={`T_T \\leftarrow T_T + K_{\\text{team}}\\,\\bar r_T \\qquad D_i \\leftarrow D_i + K_{\\text{driver}}\\,(r_i - \\bar r_{T(i)})`}
        />
        <p className={P}>
          Beating a teammate in the same car raises your driver rating. Both cars beating
          expectations raises the team rating. The two use separate K-factors, since cars develop
          through a season while drivers are steadier. Chosen values:{" "}
          <Math tex={`K_{\\text{driver}}=${chosen.kDriver},\\; K_{\\text{team}}=${chosen.kTeam}`} />.
        </p>
        <p className={P}>
          Ratings carry over between seasons unchanged. There is no reset for new regulations.
        </p>
      </section>

      <section className="space-y-3">
        <h2 className={H2}>4. How well does it predict?</h2>
        <p className={P}>
          Before each race, the ratings predict every pairwise result. Predictions are scored with
          log-loss, where lower is better:
        </p>
        <Math
          block
          tex="\text{LogLoss} = -\frac{1}{M}\sum_{(i,j)}\Big[S_{ij}\ln E_{ij} + (1-S_{ij})\ln(1-E_{ij})\Big]"
        />
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b text-left">
                <th className="py-2 pr-4 font-medium">Model</th>
                <th className="py-2 pr-4 font-medium">Log-loss</th>
                <th className="py-2 font-medium">Brier</th>
              </tr>
            </thead>
            <tbody className="tabular-nums">
              <tr className="border-b">
                <td className="py-2 pr-4">Driver + team (used here)</td>
                <td className="py-2 pr-4">{f3(scores.split.logLoss)}</td>
                <td className="py-2">{f3(scores.split.brier)}</td>
              </tr>
              <tr className="border-b">
                <td className="py-2 pr-4">Driver rating only</td>
                <td className="py-2 pr-4">{f3(scores.single.logLoss)}</td>
                <td className="py-2">{f3(scores.single.brier)}</td>
              </tr>
              <tr>
                <td className="py-2 pr-4">Coin flip (always 50%)</td>
                <td className="py-2 pr-4">{f3(scores.coinFlip.logLoss)}</td>
                <td className="py-2">{f3(scores.coinFlip.brier)}</td>
              </tr>
            </tbody>
          </table>
        </div>
        <p className={P}>
          Scored over {pairs} driver pairings. Splitting out the team beats a single driver rating,
          and both are far better than guessing.
        </p>
        <p className={P}>
          <strong className="text-foreground">Caveat:</strong> the K-factors and scale were picked
          by searching a small grid on this same data, so the scores are in-sample and flatter the
          model. The search covered K of 5 to 40 and a scale of 200 to 800.
        </p>
      </section>

      <section className="space-y-3">
        <h2 className={H2}>5. Teammate head-to-head</h2>
        <p className={P}>
          For each pair of teammates, a race counts for whoever finished ahead, using the same
          ordering as above. A 7&ndash;4 record is weak evidence, so each share carries a 95% Wilson
          interval:
        </p>
        <Math
          block
          tex="\frac{\hat p + \frac{z^2}{2n} \pm z\sqrt{\frac{\hat p(1-\hat p)}{n} + \frac{z^2}{4n^2}}}{1 + \frac{z^2}{n}},\quad z = 1.96"
        />
        <p className={P}>
          If the interval contains 50%, the split is called too close to separate. Qualifying is
          compared the same way, plus the median lap-time gap as a percentage of lap time, so
          tracks of different lengths compare fairly.
        </p>
      </section>

      <section className="space-y-3">
        <h2 className={H2}>Where it falls short</h2>
        <ul className={`${P} list-disc space-y-2 pl-5`}>
          <li>
            <strong className="text-foreground">Driver versus car is not cleanly separable.</strong>{" "}
            Within a team, driver ratings are only pinned down relative to each other. They link
            across teams only when drivers change team. Two elite drivers in one car look evenly
            matched.
          </li>
          <li>
            <strong className="text-foreground">Retirements are all losses.</strong> The data has
            no usable retirement reasons, so a crash caused by someone else and an engine failure
            cost the same.
          </li>
          <li>
            <strong className="text-foreground">No uncertainty bands yet.</strong> Ratings are
            point estimates. Early-career ratings are noisy even though nothing on the chart says
            so.
          </li>
          <li>
            <strong className="text-foreground">Early seasons depend on the start.</strong>{" "}
            Everyone enters at 1500 in the first season loaded, so the first years are a warm-up
            rather than a result.
          </li>
          <li>
            <strong className="text-foreground">Team renames break lineage.</strong> A renamed
            team can enter as a new team at 1500.
          </li>
        </ul>
      </section>
    </main>
  );
}
