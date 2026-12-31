/** Fixed windscreen profiles in front-station metres. The centre pane lies in one plane. */
export type CockpitPoint = [number, number, number];

export const WINDSCREEN_BROW: CockpitPoint[] = [
  [-.454, 2.702, 6.485], [-.416, 2.809, 6.529], [-.356, 2.916, 6.586],
  [-.258, 2.993, 6.622], [-.132, 3.050, 6.640], [0, 3.066, 6.647],
  [.132, 3.050, 6.640], [.258, 2.993, 6.622], [.356, 2.916, 6.586],
  [.416, 2.809, 6.529], [.454, 2.702, 6.485],
];

export function centrePaneEdge(side: number): CockpitPoint[] {
  return Array.from({ length: 9 }, (_, i) => {
    const t = i / 8;
    return [side * (.108 + .081 * t + .019 * Math.sin(Math.PI * t)), 3.018 - .336 * t, 6.657 + .564 * t];
  });
}

export function quarterPaneEdge(side: number): CockpitPoint[] {
  return [[side * .128, 3.044, 6.642], [side * .195, 3.022, 6.632],
    [side * .259, 2.991, 6.622], [side * .318, 2.947, 6.607], [side * .364, 2.899, 6.566],
    [side * .408, 2.832, 6.543], [side * .439, 2.762, 6.512], [side * .448, 2.706, 6.531],
    [side * .334, 2.591, 7.308]];
}

/** The bottom of the glass enters the cradle, and both cheeks reach above it. */
export const SIGHT_CRADLE = { halfWidth: .068, y: 2.854, z: 6.597, depth: .054 } as const;

export function reflectorOutline(): CockpitPoint[] {
  const { halfWidth: x, y, z } = SIGHT_CRADLE;
  return [[-x, y, z], [x, y, z], [x, y + .076, z + .031], [.052, y + .102, z + .042],
    [.028, y + .112, z + .046], [-.028, y + .112, z + .046], [-.052, y + .102, z + .042],
    [-x, y + .076, z + .031]];
}
