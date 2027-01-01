import type {
  BoardLayout,
  Direction,
  Entrance,
  LevelDefinition,
  ScriptedSpawn,
  SwitchId,
  Tile,
  TrainColor,
} from './types';

export const emptyTile = { kind: 'empty' } as const;

export const directionDelta: Readonly<Record<Direction, Readonly<{ x: number; y: number }>>> = {
  north: { x: 0, y: -1 },
  east: { x: 1, y: 0 },
  south: { x: 0, y: 1 },
  west: { x: -1, y: 0 },
};

export const oppositeDirection: Readonly<Record<Direction, Direction>> = {
  north: 'south',
  east: 'west',
  south: 'north',
  west: 'east',
};

const track = (...connections: readonly Direction[]): Tile => ({
  kind: 'track',
  connections,
});

const switchTile = (
  id: SwitchId,
  trunk: Direction,
  branches: readonly [Direction, Direction],
): Tile => ({
  kind: 'switch',
  id,
  trunk,
  branches,
});

const baseBoard: ReadonlyArray<readonly Tile[]> = [
  [
    emptyTile,
    emptyTile,
    emptyTile,
    { kind: 'station', color: 'red', connection: 'south' },
    emptyTile,
    emptyTile,
    emptyTile,
  ],
  [
    emptyTile,
    emptyTile,
    emptyTile,
    switchTile('redBlue', 'south', ['north', 'east']),
    track('east', 'west'),
    switchTile('eastGate', 'south', ['west', 'east']),
    { kind: 'tunnel', id: 'east', connection: 'west' },
  ],
  [
    emptyTile,
    emptyTile,
    emptyTile,
    track('north', 'south'),
    emptyTile,
    track('north', 'south'),
    emptyTile,
  ],
  [
    { kind: 'tunnel', id: 'west', connection: 'east' },
    track('east', 'west'),
    track('east', 'west'),
    switchTile('yard', 'west', ['north', 'south']),
    emptyTile,
    switchTile('blueYellow', 'north', ['east', 'south']),
    { kind: 'station', color: 'blue', connection: 'west' },
  ],
  [
    emptyTile,
    emptyTile,
    emptyTile,
    track('north', 'south'),
    emptyTile,
    track('north', 'south'),
    emptyTile,
  ],
  [
    emptyTile,
    track('south', 'east'),
    track('east', 'west'),
    track('east', 'south', 'north'),
    track('east', 'west'),
    track('north', 'west'),
    emptyTile,
  ],
  [
    emptyTile,
    { kind: 'tunnel', id: 'south', connection: 'north' },
    emptyTile,
    { kind: 'station', color: 'yellow', connection: 'north' },
    emptyTile,
    emptyTile,
    emptyTile,
  ],
] as const satisfies ReadonlyArray<readonly Tile[]>;

const layoutTransforms = [
  { mirror: false, rotations: 0 },
  { mirror: true, rotations: 0 },
  { mirror: false, rotations: 1 },
  { mirror: true, rotations: 1 },
  { mirror: false, rotations: 2 },
  { mirror: true, rotations: 2 },
  { mirror: false, rotations: 3 },
  { mirror: true, rotations: 3 },
] as const;

const fourSwitchLevelStartIndex = 16;
const openingLevelSpawnDelay = 1.35;
const spawnDelayStep = 0.12;
const minimumLevelSpawnDelay = 0.72;
const maxRouteSteps = 80;
const campaignScriptRampGroup = 5;

export const allSwitchIds: readonly SwitchId[] = ['yard', 'redBlue', 'blueYellow', 'eastGate', 'yellowReturn'];

export const board = baseBoard;

export const campaignLevels: readonly LevelDefinition[] = createCampaignLevels();

export function getCampaignLevel(levelIndex: number): LevelDefinition {
  const level = campaignLevels[Math.min(levelIndex, campaignLevels.length - 1)];
  if (!level) {
    throw new Error('Campaign needs at least one level.');
  }
  return level;
}

export function getTile(layout: BoardLayout, x: number, y: number): Tile {
  return layout.tiles[y]?.[x] ?? emptyTile;
}

export const switchLabels: Readonly<Record<SwitchId, string>> = {
  yard: 'Center switch',
  redBlue: 'Red and blue split',
  blueYellow: 'Blue and yellow split',
  yellowReturn: 'Lower return',
  eastGate: 'East gate',
};

function createCampaignLevels(): readonly LevelDefinition[] {
  return Array.from({ length: 30 }, (_, index): LevelDefinition => {
    const layout = createLayout(index);
    const enabledSwitches = getEnabledSwitches(index);
    const scriptPlan = createLevelScriptPlan(index, layout, enabledSwitches);
    const levelNumber = index + 1;
    return {
      id: levelNumber,
      name: getLevelName(levelNumber),
      layout,
      script: scriptPlan.script,
      enabledSwitches,
      spawnDelay: getLevelSpawnDelay(index),
      waveSize: scriptPlan.waveSize,
      waitForClear: scriptPlan.waveSize === 1,
    };
  });
}

function createLayout(index: number): BoardLayout {
  const transform = layoutTransforms[index % layoutTransforms.length] ?? layoutTransforms[0];
  let tiles = baseBoard;
  for (let rotation = 0; rotation < transform.rotations; rotation += 1) {
    tiles = rotateBoardClockwise(tiles);
  }
  if (transform.mirror) {
    tiles = mirrorBoard(tiles);
  }
  return {
    tiles,
    entrances: getEntrances(tiles),
  };
}

function createLevelScriptPlan(
  index: number,
  layout: BoardLayout,
  enabledSwitches: readonly SwitchId[],
): Readonly<{ script: readonly ScriptedSpawn[]; waveSize: number }> {
  const candidates = getSolvableSpawns(layout, enabledSwitches);
  const waveSize = Math.min(getTargetWaveSize(index), getUniqueEntranceCount(candidates));
  const targetLength = Math.min(10, 3 + Math.floor(index / 4));
  const extraCount = Math.floor(index / campaignScriptRampGroup);
  const totalLength = targetLength + extraCount;
  const script = Array.from({ length: Math.ceil(totalLength / waveSize) }).flatMap((_, waveIndex) =>
    createWave(candidates, waveSize, index + waveIndex),
  );

  return {
    script: script.slice(0, totalLength),
    waveSize,
  };
}

function getEnabledSwitches(index: number): readonly SwitchId[] {
  if (index < 3) {
    return ['yard', 'redBlue'];
  }
  if (index < 8) {
    return ['yard', 'redBlue', 'blueYellow'];
  }
  if (index < fourSwitchLevelStartIndex) {
    return ['yard', 'redBlue', 'blueYellow', 'eastGate'];
  }
  return allSwitchIds;
}

function getLevelSpawnDelay(index: number): number {
  const delay = openingLevelSpawnDelay - Math.floor(index / 5) * spawnDelayStep;
  return Math.max(minimumLevelSpawnDelay, delay);
}

function getTargetWaveSize(index: number): number {
  if (index < 5) {
    return 1;
  }
  if (index < fourSwitchLevelStartIndex) {
    return 2;
  }
  return 3;
}

export function getSolvableSpawns(layout: BoardLayout, enabledSwitches: readonly SwitchId[]): readonly ScriptedSpawn[] {
  const candidates = layout.entrances.flatMap((entrance) =>
    getColors().flatMap((color): ScriptedSpawn[] =>
      canRouteTrain(layout, enabledSwitches, { color, entranceId: entrance.id }) ? [{ color, entranceId: entrance.id }] : [],
    ),
  );

  if (candidates.length === 0) {
    throw new Error('Campaign level has no solvable train routes.');
  }

  return candidates;
}

function canRouteTrain(
  layout: BoardLayout,
  enabledSwitches: readonly SwitchId[],
  spawn: ScriptedSpawn,
): boolean {
  return getSwitchStateCandidates(enabledSwitches).some((switches) => {
    const entrance = layout.entrances.find((candidate) => candidate.id === spawn.entranceId);
    if (!entrance) {
      return false;
    }

    let x = entrance.x;
    let y = entrance.y;
    let direction = entrance.direction;
    const visited = new Set<string>();

    for (let step = 0; step < maxRouteSteps; step += 1) {
      const delta = directionDelta[direction];
      x += delta.x;
      y += delta.y;

      const tile = getTile(layout, x, y);
      if (tile.kind === 'station') {
        return tile.color === spawn.color;
      }

      const visitKey = `${x}:${y}:${direction}`;
      if (visited.has(visitKey)) {
        return false;
      }
      visited.add(visitKey);

      const nextDirection = getExitDirectionForGeneration(tile, direction, switches);
      if (!nextDirection) {
        return false;
      }
      direction = nextDirection;
    }

    return false;
  });
}

function getSwitchStateCandidates(enabledSwitches: readonly SwitchId[]) {
  const baseSwitches: Record<SwitchId, 0 | 1> = {
    yard: 0,
    redBlue: 0,
    blueYellow: 0,
    yellowReturn: 0,
    eastGate: 0,
  };
  const candidateCount = 2 ** enabledSwitches.length;
  return Array.from({ length: candidateCount }, (_, candidateIndex) => {
    const switches = { ...baseSwitches };
    enabledSwitches.forEach((switchId, switchIndex) => {
      switches[switchId] = (Math.floor(candidateIndex / 2 ** switchIndex) % 2) as 0 | 1;
    });
    return switches;
  });
}

function getExitDirectionForGeneration(
  tile: Tile,
  movementDirection: Direction,
  switches: Readonly<Record<SwitchId, 0 | 1>>,
): Direction | undefined {
  const entryConnection = oppositeDirection[movementDirection];

  if (tile.kind === 'tunnel') {
    return tile.connection === movementDirection ? movementDirection : undefined;
  }

  if (tile.kind === 'track') {
    if (!tile.connections.includes(entryConnection)) {
      return undefined;
    }

    const forward = tile.connections.find((connection) => connection === movementDirection);
    return forward ?? tile.connections.find((connection) => connection !== entryConnection);
  }

  if (tile.kind === 'switch') {
    const branch = tile.branches[switches[tile.id]];
    const activeConnections = [tile.trunk, branch] as const;
    if (!activeConnections.includes(entryConnection)) {
      return undefined;
    }
    return activeConnections.find((connection) => connection !== entryConnection);
  }

  return undefined;
}

function getScriptCandidate(candidates: readonly ScriptedSpawn[], index: number): ScriptedSpawn {
  const candidate = candidates[index % candidates.length];
  if (!candidate) {
    throw new Error('Campaign level has no script candidates.');
  }
  return candidate;
}

function createWave(candidates: readonly ScriptedSpawn[], waveSize: number, seed: number): readonly ScriptedSpawn[] {
  const wave: ScriptedSpawn[] = [];

  for (let offset = 0; offset < waveSize; offset += 1) {
    wave.push(getScriptCandidateForWave(candidates, seed + offset, wave));
  }

  return wave;
}

function getScriptCandidateForWave(
  candidates: readonly ScriptedSpawn[],
  seed: number,
  wave: readonly ScriptedSpawn[],
): ScriptedSpawn {
  const usedEntrances = new Set(wave.map((spawn) => spawn.entranceId));
  for (let offset = 0; offset < candidates.length; offset += 1) {
    const candidate = getScriptCandidate(candidates, seed + offset);
    if (!usedEntrances.has(candidate.entranceId)) {
      return candidate;
    }
  }

  return getScriptCandidate(candidates, seed);
}

function getUniqueEntranceCount(candidates: readonly ScriptedSpawn[]): number {
  return new Set(candidates.map((candidate) => candidate.entranceId)).size;
}

function getLevelName(levelNumber: number): string {
  const names = [
    'First Switch',
    'Blue Bend',
    'South Spur',
    'Two Tunnels',
    'Lower Loop',
    'Mirror Yard',
    'Northbound',
    'Signal Split',
    'Busy Bend',
    'Three Colors',
  ] as const;
  return names[(levelNumber - 1) % names.length] ?? 'Switchyard';
}

function rotateBoardClockwise(tiles: ReadonlyArray<readonly Tile[]>): ReadonlyArray<readonly Tile[]> {
  return tiles.map((row, y) =>
    row.map((_, x) => transformTile(tiles[tiles.length - 1 - x]?.[y] ?? emptyTile, rotateDirectionClockwise)),
  );
}

function mirrorBoard(tiles: ReadonlyArray<readonly Tile[]>): ReadonlyArray<readonly Tile[]> {
  return tiles.map((row) => row.map((_, x) => transformTile(row[row.length - 1 - x] ?? emptyTile, mirrorDirection)));
}

function transformTile(tile: Tile, transformDirection: (direction: Direction) => Direction): Tile {
  if (tile.kind === 'track') {
    return { kind: 'track', connections: tile.connections.map(transformDirection) };
  }
  if (tile.kind === 'switch') {
    return {
      kind: 'switch',
      id: tile.id,
      trunk: transformDirection(tile.trunk),
      branches: [transformDirection(tile.branches[0]), transformDirection(tile.branches[1])],
    };
  }
  if (tile.kind === 'station') {
    return { ...tile, connection: transformDirection(tile.connection) };
  }
  if (tile.kind === 'tunnel') {
    return { ...tile, connection: transformDirection(tile.connection) };
  }
  return tile;
}

function rotateDirectionClockwise(direction: Direction): Direction {
  const nextDirection: Readonly<Record<Direction, Direction>> = {
    north: 'east',
    east: 'south',
    south: 'west',
    west: 'north',
  };
  return nextDirection[direction];
}

function mirrorDirection(direction: Direction): Direction {
  const nextDirection: Readonly<Record<Direction, Direction>> = {
    north: 'north',
    east: 'west',
    south: 'south',
    west: 'east',
  };
  return nextDirection[direction];
}

function getEntrances(tiles: ReadonlyArray<readonly Tile[]>): readonly Entrance[] {
  const entrances: Entrance[] = [];
  tiles.forEach((row, y) => {
    row.forEach((tile, x) => {
      if (tile.kind === 'tunnel') {
        entrances.push({ id: tile.id, x, y, direction: tile.connection });
      }
    });
  });
  return entrances;
}

function getColors(): readonly TrainColor[] {
  return ['red', 'blue', 'yellow'];
}
