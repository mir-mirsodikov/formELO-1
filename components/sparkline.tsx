"use client";

import {
  CategoryScale,
  Chart as ChartJS,
  LinearScale,
  LineElement,
  PointElement,
} from "chart.js";
import { useMemo } from "react";
import { Line } from "react-chartjs-2";

ChartJS.register(CategoryScale, LinearScale, LineElement, PointElement);

/** A tiny trend line: no axes, no tooltip, fitted to its own range. `values` may hold nulls for missed rounds. */
export function Sparkline({
  values,
  color,
  label,
  width = 120,
  height = 32,
}: {
  values: (number | null)[];
  color: string;
  label: string;
  width?: number;
  height?: number;
}) {
  const data = useMemo(() => {
    const last = values.findLastIndex((v) => v !== null);
    return {
      labels: values.map((_, i) => String(i + 1)),
      datasets: [
        {
          data: values,
          borderColor: color,
          borderWidth: 1.75,
          spanGaps: true,
          tension: 0,
          // A dot only on the last point, to show where it ends.
          pointRadius: values.map((_, i) => (i === last ? 2.5 : 0)),
          pointBackgroundColor: color,
          pointBorderWidth: 0,
        },
      ],
    };
  }, [values, color]);

  // Fit the line to its own range so a small move still reads as a slope.
  const { min, max } = useMemo(() => {
    const nums = values.filter((v): v is number => v !== null);
    const lo = Math.min(...nums);
    const hi = Math.max(...nums);
    const pad = Math.max((hi - lo) * 0.08, 0.5);
    return { min: lo - pad, max: hi + pad };
  }, [values]);

  return (
    <div role="img" aria-label={label} style={{ width, height }}>
      <Line
        data={data}
        width={width}
        height={height}
        options={{
          responsive: false,
          animation: false,
          events: [],
          layout: { padding: { top: 3, bottom: 3, left: 2, right: 4 } },
          scales: { x: { display: false }, y: { display: false, min, max } },
          plugins: { legend: { display: false }, tooltip: { enabled: false } },
        }}
      />
    </div>
  );
}
