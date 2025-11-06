"use client";
import React from "react";

export type Point = { x: number; y: number; label?: string; color?: string };

type Props = {
  points: Point[];
  width?: number;
  height?: number;
};

export default function ScatterPlot({ points, width = 640, height = 400 }: Props) {
  const [hover, setHover] = React.useState<{ x: number; y: number; label: string } | null>(null);
  const pad = 0.06;
  const toSvg = (v: number, max: number) => pad * max + v * (1 - 2 * pad) * max;

  return (
    <div className="relative" style={{ width, height }}>
      <svg width={width} height={height} className="border rounded bg-white dark:bg-neutral-900">
        <line x1={40} y1={height - 30} x2={width - 10} y2={height - 30} stroke="#e5e7eb" className="dark:stroke-neutral-700" />
        <line x1={40} y1={10} x2={40} y2={height - 30} stroke="#e5e7eb" className="dark:stroke-neutral-700" />
        {points.map((p, i) => {
          const cx = toSvg(p.x, width);
          const cy = toSvg(1 - p.y, height);
          return (
            <circle
              key={i}
              cx={cx}
              cy={cy}
              r={5}
              fill={p.color || "#2563eb"}
              opacity={0.85}
              onMouseEnter={() => setHover({ x: cx, y: cy, label: p.label || "" })}
              onMouseLeave={() => setHover(null)}
            />
          );
        })}
      </svg>
      {hover && (
        <div
          className="absolute text-xs bg-white/95 dark:bg-neutral-900/95 border border-neutral-200 dark:border-neutral-700 rounded shadow px-2 py-1 max-w-xs text-neutral-900 dark:text-neutral-100"
          style={{ left: Math.min(Math.max(hover.x + 8, 0), width - 200), top: Math.max(hover.y - 8, 0) }}
        >
          {hover.label}
        </div>
      )}
    </div>
  );
}

