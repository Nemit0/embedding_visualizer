"use client";
import React, { useMemo, useRef, useState } from "react";
import { Canvas } from "@react-three/fiber";
import { OrbitControls } from "@react-three/drei";
import * as THREE from "three";

export type Point3D = { x: number; y: number; z: number; label?: string; color?: string; size?: number };

type Props = {
  points: Point3D[];
  queryPoint?: Point3D | null;
  queryLabel?: string;
  width?: number;
  height?: number;
  emptyMessage?: string;
};

function SpherePoint({ position, color = "#2563eb", size = 0.02, onHover }: { position: [number, number, number]; color?: string; size?: number; onHover?: (e: any) => void }) {
  const ref = useRef<THREE.Mesh>(null!);
  return (
    <mesh ref={ref} position={position} onPointerOver={onHover} onPointerMove={onHover} onPointerOut={onHover}>
      <sphereGeometry args={[size, 16, 16]} />
      <meshStandardMaterial color={color} />
    </mesh>
  );
}

function Axes() {
  const material = new THREE.LineBasicMaterial({ color: 0x999999 });
  const pts = [] as number[];
  const corners = [
    [0, 0, 0], [1, 0, 0],
    [1, 0, 0], [1, 1, 0],
    [1, 1, 0], [0, 1, 0],
    [0, 1, 0], [0, 0, 0],
    [0, 0, 1], [1, 0, 1],
    [1, 0, 1], [1, 1, 1],
    [1, 1, 1], [0, 1, 1],
    [0, 1, 1], [0, 0, 1],
    [0, 0, 0], [0, 0, 1],
    [1, 0, 0], [1, 0, 1],
    [1, 1, 0], [1, 1, 1],
    [0, 1, 0], [0, 1, 1],
  ];
  corners.forEach(([x, y, z]) => pts.push(x, y, z));
  const geometry = useMemo(() => new THREE.BufferGeometry(), []);
  const positions = useMemo(() => new Float32Array(pts), [pts.length]);
  geometry.setAttribute("position", new THREE.BufferAttribute(positions, 3));
  return <lineSegments args={[geometry, material]} />;
}

export default function Scatter3D({ points, queryPoint, queryLabel, width = 640, height = 420, emptyMessage = "Chunk + Embed to visualize" }: Props) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [hover, setHover] = useState<{ label: string; x: number; y: number } | null>(null);
  const toCentered = (v: number) => v - 0.5;
  const scaled = points.map((p) => ({ ...p, xs: toCentered(p.x), ys: toCentered(p.y), zs: toCentered(p.z) }));
  const qp = queryPoint ? { ...queryPoint, xs: toCentered(queryPoint.x), ys: toCentered(queryPoint.y), zs: toCentered(queryPoint.z) } : null;

  // If there are no points, render a blank area with a subtle hover helper
  if (scaled.length === 0) {
    return (
      <div ref={containerRef} className="relative group" style={{ width, height }}>
        {/* Blank area (no frame/axes) */}
        <div className="absolute inset-0" />
        {/* Hover helper */}
        <div className="absolute inset-0 flex items-start justify-start p-3 pointer-events-none opacity-0 group-hover:opacity-100 transition">
          <div className="px-3 py-2 text-xs rounded border border-neutral-300 dark:border-neutral-700 bg-white/90 dark:bg-neutral-900/80 text-neutral-800 dark:text-neutral-100 backdrop-blur-sm shadow-sm">
            {emptyMessage}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div ref={containerRef} className="relative" style={{ width, height }}>
      <Canvas camera={{ position: [1.5, 1.5, 1.5], fov: 50 }}>
        <ambientLight intensity={0.7} />
        <directionalLight position={[2, 3, 2]} intensity={0.6} />
        {/* Axes only when we have points */}
        <Axes />
        {scaled.map((p, i) => (
          <SpherePoint
            key={i}
            position={[p.xs, p.ys, p.zs] as any}
            color={p.color || "#2563eb"}
            size={0.02}
            onHover={(e: any) => {
              const rect = containerRef.current?.getBoundingClientRect();
              if (!rect) return;
              if (e.type === "pointerout") return setHover(null);
              const lx = Math.min(Math.max(e.clientX - rect.left + 12, 8), width - 320 - 8);
              const ly = Math.min(Math.max(e.clientY - rect.top + 12, 8), height - 160 - 8);
              setHover(p.label ? { label: p.label, x: lx, y: ly } : null);
            }}
          />
        ))}
        {qp && (
          <SpherePoint
            position={[qp.xs, qp.ys, qp.zs] as any}
            color={qp.color || "#10b981"}
            size={0.03}
            onHover={(e: any) => {
              const rect = containerRef.current?.getBoundingClientRect();
              if (!rect) return;
              if (e.type === "pointerout") return setHover(null);
              const lx = Math.min(Math.max(e.clientX - rect.left + 12, 8), width - 320 - 8);
              const ly = Math.min(Math.max(e.clientY - rect.top + 12, 8), height - 160 - 8);
              setHover({ label: queryLabel ? `Query: ${queryLabel}` : "Query", x: lx, y: ly });
            }}
          />
        )}
        <OrbitControls enableDamping makeDefault />
      </Canvas>
      {hover && (
        <div
          className="absolute text-xs bg-white/95 dark:bg-neutral-900/95 border border-neutral-200 dark:border-neutral-700 rounded px-2 py-1 shadow text-neutral-900 dark:text-neutral-100 max-w-sm md:max-w-md max-h-60 md:max-h-80 overflow-auto whitespace-pre-wrap"
          style={{ left: hover.x, top: hover.y }}
        >
          {hover.label}
        </div>
      )}
    </div>
  );
}
