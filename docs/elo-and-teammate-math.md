# The Math Behind the F1 Ratings

Notes on how to calculate driver and team ELO ratings, the teammate comparison
and a few extra statistics. Math is written in LaTeX: inline as `$...$` and on
its own line as `$$...$$`.

---

## 1. Plain ELO (two players)

Each player $A$ has a rating $R_A$. The **expected score** of $A$ against $B$ is

$$
E_A = \frac{1}{1 + 10^{\,(R_B - R_A)/400}}
$$

$E_A$ is between 0 and 1. Equal ratings give $E_A = 0.5$. A rating gap of 400
points means the stronger player is expected to score about $0.91$.

After the match, $A$'s actual score is $S_A$: $1$ for a win, $0$ for a loss
(and $0.5$ for a draw). The rating update is

$$
R_A \leftarrow R_A + K\,(S_A - E_A)
$$

- $K$ is the **K-factor**: how far one result can move a rating. A larger $K$
  reacts faster and is noisier.
- $S_A - E_A$ is the **surprise**. A win you were expected to get barely
  moves you. A win you were not expected to get moves you a lot.
- The $400$ is just a scale. Choose it by backtesting (section 4).

### Worked example

$R_A = 1600$, $R_B = 1500$, $K = 20$.

$$
E_A = \frac{1}{1 + 10^{-100/400}} = \frac{1}{1 + 0.562} \approx 0.640
$$

- If $A$ wins: $\Delta R_A = 20\,(1 - 0.640) = +7.2$
- If $A$ loses: $\Delta R_A = 20\,(0 - 0.640) = -12.8$

$B$ moves by the opposite amount in each case, so total rating is conserved.

---

## 2. From a two-player match to a race

A race has $N$ entrants, not two. Treat every pair as a match: if driver $i$
finished ahead of driver $j$, then $S_{ij} = 1$ and $S_{ji} = 0$.

The expected score for each pair uses the same formula:

$$
E_{ij} = \frac{1}{1 + 10^{\,(R_j - R_i)/400}}
$$

Driver $i$'s **average surprise** over the race is

$$
r_i = \frac{1}{N-1} \sum_{j \neq i} \left( S_{ij} - E_{ij} \right)
$$

The $\frac{1}{N-1}$ factor stops a 20-car race from moving ratings 19 times as
far as a head-to-head. The update is then

$$
R_i \leftarrow R_i + K\, r_i
$$

Because $S_{ij} + S_{ji} = 1$ and $E_{ij} + E_{ji} = 1$, the surprises
cancel across the field:

$$
\sum_i r_i = 0
$$

Use this as a unit test: after every race, the rating changes must sum to zero.

### Worked example (three drivers)

Ratings: $A = 1600$, $B = 1500$, $C = 1400$. Finishing order: $B$, $C$, $A$
($A$ finishes last, a big upset). Take $K = 20$.

Expected scores:

| Pair | $E$ |
|------|-----|
| $E_{AB}$ | $0.640$ |
| $E_{AC}$ | $0.760$ |
| $E_{BC}$ | $0.640$ |

Surprises, with $N - 1 = 2$:

$$
r_A = \frac{(0 - 0.640) + (0 - 0.760)}{2} = -0.700
$$

$$
r_B = \frac{(1 - 0.360) + (1 - 0.640)}{2} = +0.500
$$

$$
r_C = \frac{(1 - 0.240) + (0 - 0.360)}{2} = +0.200
$$

Check: $-0.700 + 0.500 + 0.200 = 0$.

Rating changes: $\Delta R_A = -14$, $\Delta R_B = +10$, $\Delta R_C = +4$.

---

## 3. Separating driver from car

Rate each entrant as a **driver component plus a team component**. For driver
$i$ in team $T(i)$:

$$
P_i = D_i + T_{T(i)}
$$

Here $D_i$ is the driver rating and $T_{T(i)}$ is the team (car) rating. Use
$P_i$ in place of $R_i$ in the expected-score formula:

$$
E_{ij} = \frac{1}{1 + 10^{\,(P_j - P_i)/400}}
$$

Compute each driver's surprise $r_i$ as in section 2, then split it into a
part shared with the teammate and a part unique to the driver.

**Shared part (credit the car).** Average of the surprises of team $T$'s
drivers $\mathcal{D}(T)$:

$$
\bar r_T = \frac{1}{|\mathcal{D}(T)|} \sum_{i \in \mathcal{D}(T)} r_i
$$

**Unique part (credit the driver).**

$$
d_i = r_i - \bar r_{T(i)}
$$

**Updates**, with separate K-factors:

$$
T_T \leftarrow T_T + K_{\text{team}}\; \bar r_T
\qquad\qquad
D_i \leftarrow D_i + K_{\text{driver}}\; d_i
$$

Why this works: both teammates drive the same car, so $\bar r_T$ captures what
they share and $d_i$ captures how each did relative to the other. The split
means a driver who beats a teammate in the same car gains rating, and a team
whose both cars beat expectations gains rating.

Separate K-factors let you say how quickly you think each changes. Cars develop
through a season. Drivers are steadier.

**A limit to be honest about.** Within a single team, driver ratings are only
pinned down *relative to each other*. They connect across teams only when
drivers switch teams. In a one-season model that connection is weak, so the
split between driver and car is uncertain. State this on the methodology page.

---

## 4. Choosing parameters by backtesting

Before each race, use the current ratings to predict every pairwise result,
then compare against what happened. Score the predictions with **log-loss**:

$$
\text{LogLoss} = -\frac{1}{M} \sum_{(i,j)} \Big[ S_{ij} \ln E_{ij} + (1 - S_{ij}) \ln (1 - E_{ij}) \Big]
$$

(where $M$ is the number of pairs). Or with the **Brier score**:

$$
\text{Brier} = \frac{1}{M} \sum_{(i,j)} \left( E_{ij} - S_{ij} \right)^2
$$

Lower is better. Search over $K_{\text{driver}}$, $K_{\text{team}}$, the
$400$ scale and the DNF rule, and keep what minimizes the error. Report the
chosen values on the methodology page.

A baseline to beat: always predict $E_{ij} = 0.5$ (log-loss $\ln 2 \approx 0.693$).
If your model cannot beat that, something is wrong.

---

## 5. Between seasons

Regulations can reset how good a car is. A common approach is to pull ratings
partway back toward the mean at each season boundary. With reversion fraction
$\lambda \in [0, 1]$ and mean $\mu = 1500$:

$$
R \leftarrow \mu + (1 - \lambda)\,(R - \mu)
$$

$\lambda = 0$ keeps ratings as they are. $\lambda = 1$ resets everyone to 1500.
Use a larger $\lambda$ for teams than for drivers, and pick both by backtest.

---

## 6. Uncertainty

A rating is an estimate, so show how sure you are. A simple idea (from
Glicko): keep a **rating deviation** $\sigma$ per driver and team. It starts
large, shrinks as the entrant races, and grows with time away. Plot
$R \pm 2\sigma$ as a band.

A second option: re-run the whole season many times on bootstrapped
(resampled) races and plot the spread of ratings.

Either way, label ratings **provisional** until an entrant has raced a minimum
number of times.

---

## 7. Teammate comparison

For each teammate pair, use only races where both were classified or retired
for a driver-related reason. Exclude mechanical failures.

### Head-to-head count

If driver $A$ beat driver $B$ in $w$ of $n$ races, estimate the win rate
$\hat p = w/n$. A 7-4 record is not strong evidence, so attach an interval. The
**Wilson interval** works well for small $n$:

$$
\frac{\hat p + \frac{z^2}{2n} \;\pm\; z\sqrt{\frac{\hat p(1-\hat p)}{n} + \frac{z^2}{4n^2}}}{1 + \frac{z^2}{n}}
$$

with $z = 1.96$ for a 95% interval. If the interval contains $0.5$, the data
does not show a real difference.

### Qualifying gap

Use each driver's best time in the latest session both reached, $t_A$ and
$t_B$. The gap as a percentage of lap time:

$$
g = 100 \cdot \frac{t_A - t_B}{(t_A + t_B)/2}
$$

Percentages make a 0.2 s gap comparable across tracks of different lengths.
Take the **median** gap across races (robust to one bad session) and get an
interval by bootstrapping the races.

### Driver versus car chart

Plot one point per driver:

- $x$ = their team's strength, $T_{T(i)}$ (from section 3)
- $y$ = the driver's edge over their teammate, such as $D_i - D_{\text{teammate}}$,
  or the median qualifying gap

Drivers far from the middle are out-driving or being out-driven. Add the
intervals as error bars.

**Caveat to print on the page:** a teammate gap measures only the difference
between two drivers. Two elite drivers in one team look evenly matched.

---

## 8. Other statistics

**Points above expectation.** Predict each driver's points before the race
from the rating-based win probabilities, then compare with the actual points:

$$
\text{PAE}_i = \text{actual points}_i - \mathbb{E}[\text{points}_i]
$$

Sum over a season for an over- or under-performance score.

**Positions gained.** Grid position minus finishing position, averaged per
driver:

$$
\text{gain}_i = \frac{1}{n} \sum_{\text{races}} \left( \text{grid}_i - \text{finish}_i \right)
$$

Leave out first-lap retirements.

**Reliability.** Mechanical DNF rate per team:

$$
\text{DNF rate}_T = \frac{\text{mechanical retirements of team } T}{\text{starts of team } T}
$$

**Qualifying versus race pace.** For each driver, the average of
$(\text{grid} - \text{finish})$ compared with their teammate's.

---

## 9. Suggested order

1. A single rating per driver for 2026 and the backtest harness (section 4).
   The harness tells you whether each later change helped.
2. Split into driver and team components (section 3).
3. Teammate stats and the driver-versus-car chart (section 7).
4. Uncertainty bands (section 6) and between-season reversion (section 5).
5. The data-fetching pipeline last. The math does not depend on it.
