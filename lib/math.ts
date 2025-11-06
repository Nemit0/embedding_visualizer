export function meanCenter(matrix: number[][]): { centered: number[][]; means: number[] } {
  const rows = matrix.length;
  const cols = matrix[0]?.length ?? 0;
  const means = new Array(cols).fill(0);
  for (let j = 0; j < cols; j++) {
    let sum = 0;
    for (let i = 0; i < rows; i++) sum += matrix[i][j];
    means[j] = sum / rows;
  }
  const centered = matrix.map((row) => row.map((v, j) => v - means[j]));
  return { centered, means };
}

export function pca2D(matrix: number[][]): { coords: { x: number; y: number }[]; components: number[][] } {
  const n = matrix.length;
  if (n === 0) return { coords: [], components: [] };
  const d = matrix[0].length;
  const { centered: X } = meanCenter(matrix);

  function Ax(v: number[]): number[] {
    const Xv = new Array(n).fill(0);
    for (let i = 0; i < n; i++) {
      let s = 0;
      for (let j = 0; j < d; j++) s += X[i][j] * v[j];
      Xv[i] = s;
    }
    const res = new Array(d).fill(0);
    for (let j = 0; j < d; j++) {
      let s = 0;
      for (let i = 0; i < n; i++) s += X[i][j] * Xv[i];
      res[j] = s;
    }
    return res;
  }

  function normalize(v: number[]): number[] {
    const norm = Math.sqrt(v.reduce((acc, x) => acc + x * x, 0)) || 1;
    return v.map((x) => x / norm);
  }

  function powerIteration(iter = 50, ortho?: number[]): number[] {
    let v = Array.from({ length: d }, () => Math.random() - 0.5);
    v = normalize(v);
    for (let t = 0; t < iter; t++) {
      let w = Ax(v);
      if (ortho) {
        const dot = w.reduce((acc, x, i) => acc + x * ortho[i], 0);
        w = w.map((x, i) => x - dot * ortho[i]);
      }
      v = normalize(w);
    }
    return v;
  }

  const pc1 = powerIteration(50);
  const pc2 = powerIteration(50, pc1);

  const coords = X.map((row) => {
    let x = 0, y = 0;
    for (let j = 0; j < d; j++) {
      x += row[j] * pc1[j];
      y += row[j] * pc2[j];
    }
    return { x, y };
  });

  return { coords, components: [pc1, pc2] };
}

export function pcaFit(matrix: number[][], k: number): { mean: number[]; components: number[][] } {
  const n = matrix.length;
  if (n === 0) return { mean: [], components: [] };
  const d = matrix[0].length;
  const { centered: X, means: mean } = meanCenter(matrix);

  function Ax(v: number[]): number[] {
    const Xv = new Array(n).fill(0);
    for (let i = 0; i < n; i++) {
      let s = 0;
      for (let j = 0; j < d; j++) s += X[i][j] * v[j];
      Xv[i] = s;
    }
    const res = new Array(d).fill(0);
    for (let j = 0; j < d; j++) {
      let s = 0;
      for (let i = 0; i < n; i++) s += X[i][j] * Xv[i];
      res[j] = s;
    }
    return res;
  }

  function normalize(v: number[]): number[] {
    const norm = Math.sqrt(v.reduce((acc, x) => acc + x * x, 0)) || 1;
    return v.map((x) => x / norm);
  }

  function orthogonalize(v: number[], basis: number[][]): number[] {
    let w = v.slice();
    for (const b of basis) {
      const dot = w.reduce((acc, x, i) => acc + x * b[i], 0);
      for (let i = 0; i < w.length; i++) w[i] -= dot * b[i];
    }
    return w;
  }

  const comps: number[][] = [];
  for (let c = 0; c < k; c++) {
    let v = Array.from({ length: d }, () => Math.random() - 0.5);
    v = normalize(v);
    for (let t = 0; t < 60; t++) {
      let w = Ax(v);
      w = orthogonalize(w, comps);
      v = normalize(w);
    }
    comps.push(v);
  }
  return { mean, components: comps };
}

export function pca3D(matrix: number[][]): {
  coords: { x: number; y: number; z: number }[];
  mean: number[];
  components: number[][];
} {
  const n = matrix.length;
  if (n === 0) return { coords: [], mean: [], components: [] };
  const d = matrix[0].length;
  const { mean, components } = pcaFit(matrix, 3);

  function project(v: number[]): { x: number; y: number; z: number } {
    const pc1 = components[0] || new Array(d).fill(0);
    const pc2 = components[1] || new Array(d).fill(0);
    const pc3 = components[2] || new Array(d).fill(0);
    let x = 0, y = 0, z = 0;
    for (let j = 0; j < d; j++) {
      const val = v[j] - (mean[j] ?? 0);
      x += val * pc1[j];
      y += val * pc2[j];
      z += val * pc3[j];
    }
    return { x, y, z };
  }

  const coords = matrix.map(project);
  return { coords, mean, components };
}

export function normalize2D(points: { x: number; y: number }[]) {
  if (points.length === 0) return points;
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
  for (const p of points) {
    if (p.x < minX) minX = p.x;
    if (p.x > maxX) maxX = p.x;
    if (p.y < minY) minY = p.y;
    if (p.y > maxY) maxY = p.y;
  }
  const dx = maxX - minX || 1;
  const dy = maxY - minY || 1;
  return points.map((p) => ({ x: (p.x - minX) / dx, y: (p.y - minY) / dy }));
}

export function normalize3D(points: { x: number; y: number; z: number }[]) {
  if (points.length === 0) return points;
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity, minZ = Infinity, maxZ = -Infinity;
  for (const p of points) {
    if (p.x < minX) minX = p.x;
    if (p.x > maxX) maxX = p.x;
    if (p.y < minY) minY = p.y;
    if (p.y > maxY) maxY = p.y;
    if (p.z < minZ) minZ = p.z;
    if (p.z > maxZ) maxZ = p.z;
  }
  const dx = maxX - minX || 1;
  const dy = maxY - minY || 1;
  const dz = maxZ - minZ || 1;
  return points.map((p) => ({
    x: (p.x - minX) / dx,
    y: (p.y - minY) / dy,
    z: (p.z - minZ) / dz,
  }));
}

export function projectToPCs(
  v: number[],
  mean: number[],
  components: number[][]
): { x: number; y: number; z: number } {
  const pc1 = components[0] || [];
  const pc2 = components[1] || [];
  const pc3 = components[2] || [];
  let x = 0, y = 0, z = 0;
  for (let j = 0; j < v.length; j++) {
    const val = v[j] - (mean[j] ?? 0);
    x += val * (pc1[j] ?? 0);
    y += val * (pc2[j] ?? 0);
    z += val * (pc3[j] ?? 0);
  }
  return { x, y, z };
}

