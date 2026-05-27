export const BOARD_SIZE = 7;
export const TILE_SIZE = 72;
export const HALF_TILE = TILE_SIZE / 2;
export const TRAIN_SPEED_TILES_PER_SECOND = 1.55;
export const CRASH_DISTANCE_TILES = 0.34;
export const INITIAL_SPAWN_SECONDS = 4.2;
export const MIN_SPAWN_SECONDS = 1.35;
export const SPAWN_RAMP_SECONDS = 30;
export const MAX_TRAINS_ON_BOARD = 12;
export const DELIVERY_POINTS = 10;
export const COMBO_STEP_POINTS = 3;
export const STAGING_SECONDS = 1.45;
export const RNG_MULTIPLIER = 1_664_525;
export const RNG_INCREMENT = 1_013_904_223;
export const RNG_MODULUS = 4_294_967_296;

export type Direction = 'north' | 'east' | 'south' | 'west';
export type TrainColor = 'red' | 'blue' | 'yellow';
export type TileKind = 'empty' | 'track' | 'switch' | 'station' | 'tunnel';
export type GameStatus = 'ready' | 'running' | 'won' | 'ended';
export type GameMode = 'campaign' | 'endless';

export type Point = Readonly<{
  x: number;
  y: number;
}>;

export type TrackTile = Readonly<{
  kind: 'track';
  connections: readonly Direction[];
}>;

export type SwitchTile = Readonly<{
  kind: 'switch';
  id: SwitchId;
  trunk: Direction;
  branches: readonly [Direction, Direction];
}>;

export type StationTile = Readonly<{
  kind: 'station';
  color: TrainColor;
  connection: Direction;
}>;

export type TunnelTile = Readonly<{
  kind: 'tunnel';
  id: EntranceId;
  connection: Direction;
}>;

export type EmptyTile = Readonly<{
  kind: 'empty';
}>;

export type Tile = EmptyTile | TrackTile | SwitchTile | StationTile | TunnelTile;

export type SwitchId = 'yard' | 'redBlue' | 'blueYellow' | 'yellowReturn' | 'eastGate';
export type EntranceId = 'west' | 'east' | 'south';

export type Entrance = Readonly<{
  id: EntranceId;
  x: number;
  y: number;
  direction: Direction;
}>;

export type ScriptedSpawn = Readonly<{
  color: TrainColor;
  entranceId: EntranceId;
}>;

export type BoardLayout = Readonly<{
  tiles: ReadonlyArray<readonly Tile[]>;
  entrances: readonly Entrance[];
}>;

export type LevelDefinition = Readonly<{
  id: number;
  name: string;
  layout: BoardLayout;
  script: readonly ScriptedSpawn[];
  enabledSwitches: readonly SwitchId[];
  spawnDelay: number;
  waveSize: number;
  waitForClear: boolean;
}>;

export type Train = Readonly<{
  id: number;
  color: TrainColor;
  x: number;
  y: number;
  direction: Direction;
  progress: number;
}>;

export type StagedTrain = Readonly<{
  id: number;
  color: TrainColor;
  entranceId: EntranceId;
  launchTimer: number;
}>;

export type GameState = Readonly<{
  status: GameStatus;
  mode: GameMode;
  levelIndex: number;
  trains: readonly Train[];
  stagedTrains: readonly StagedTrain[];
  switches: Readonly<Record<SwitchId, 0 | 1>>;
  score: number;
  combo: number;
  bestScore: number;
  deliveredCount: number;
  targetDeliveries: number;
  scriptIndex: number;
  elapsed: number;
  spawnTimer: number;
  rngSeed: number;
  nextTrainId: number;
  message: string;
  lastDelivered?: TrainColor;
}>;

export const directions = ['north', 'east', 'south', 'west'] as const satisfies readonly Direction[];

export const colors = ['red', 'blue', 'yellow'] as const satisfies readonly TrainColor[];
