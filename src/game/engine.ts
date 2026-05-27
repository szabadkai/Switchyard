import {
  COMBO_STEP_POINTS,
  CRASH_DISTANCE_TILES,
  DELIVERY_POINTS,
  INITIAL_SPAWN_SECONDS,
  MAX_TRAINS_ON_BOARD,
  MIN_SPAWN_SECONDS,
  RNG_INCREMENT,
  RNG_MODULUS,
  RNG_MULTIPLIER,
  SPAWN_RAMP_SECONDS,
  STAGING_SECONDS,
  TRAIN_SPEED_TILES_PER_SECOND,
  colors,
  type BoardLayout,
  type Direction,
  type EntranceId,
  type GameMode,
  type GameState,
  type LevelDefinition,
  type ScriptedSpawn,
  type SwitchId,
  type StagedTrain,
  type Train,
  type TrainColor,
} from './types';
import { campaignLevels, directionDelta, getCampaignLevel, getTile, oppositeDirection } from './board';

const initialSwitches: GameState['switches'] = {
  yard: 0,
  redBlue: 0,
  blueYellow: 0,
  yellowReturn: 0,
  eastGate: 0,
};

const startingSeed = 72_781;
const openingSpawnDelaySeconds = 1.8;
const stagingRetrySeconds = 0.25;
const spawnRampReductionSeconds = 0.22;
const maxLevelIndex = campaignLevels.length - 1;

type SpawnWave = ReadonlyArray<readonly [ScriptedSpawn, number]>;

export function createInitialState(bestScore = 0): GameState {
  return {
    status: 'ready',
    mode: 'campaign',
    levelIndex: 0,
    trains: [],
    stagedTrains: [],
    switches: initialSwitches,
    score: 0,
    combo: 0,
    bestScore,
    deliveredCount: 0,
    targetDeliveries: getCampaignLevel(0).script.length,
    scriptIndex: 0,
    elapsed: 0,
    spawnTimer: openingSpawnDelaySeconds,
    rngSeed: startingSeed,
    nextTrainId: 1,
    message: 'Goal: deliver every train.',
  };
}

export function startGame(state: GameState, mode: GameMode = state.mode): GameState {
  const levelIndex = mode === 'campaign' ? state.levelIndex : 0;
  const level = getCampaignLevel(levelIndex);
  return {
    ...createInitialState(state.bestScore),
    mode,
    levelIndex,
    status: 'running',
    targetDeliveries: mode === 'campaign' ? level.script.length : 0,
    spawnTimer: mode === 'campaign' ? level.spawnDelay : openingSpawnDelaySeconds,
    message:
      mode === 'campaign'
        ? `Level ${level.id}: ${level.name}. Deliver ${level.script.length} trains.`
        : 'Endless Yard: route every train to its color.',
  };
}

export function startNextLevel(state: GameState): GameState {
  const nextLevelIndex = Math.min(state.levelIndex + 1, maxLevelIndex);
  return startGame({ ...state, levelIndex: nextLevelIndex, mode: 'campaign' }, 'campaign');
}

export function toggleSwitch(state: GameState, switchId: SwitchId): GameState {
  return {
    ...state,
    switches: {
      ...state.switches,
      [switchId]: state.switches[switchId] === 0 ? 1 : 0,
    },
  };
}

export function getSpawnInterval(elapsed: number): number {
  const rampSteps = Math.floor(elapsed / SPAWN_RAMP_SECONDS);
  const interval = INITIAL_SPAWN_SECONDS - rampSteps * spawnRampReductionSeconds;
  return Math.max(MIN_SPAWN_SECONDS, interval);
}

export function tickGame(state: GameState, deltaSeconds: number): GameState {
  if (state.status !== 'running') {
    return state;
  }

  let nextState: GameState = {
    ...state,
    elapsed: state.elapsed + deltaSeconds,
    spawnTimer: state.spawnTimer - deltaSeconds,
    stagedTrains: state.stagedTrains.map((stagedTrain) => ({
      ...stagedTrain,
      launchTimer: stagedTrain.launchTimer - deltaSeconds,
    })),
  };

  nextState = launchReadyTrains(nextState);
  if (nextState.status !== 'running') {
    return nextState;
  }

  if (nextState.spawnTimer <= 0) {
    nextState = state.mode === 'campaign' ? spawnLevelTrain(nextState) : spawnEndlessTrain(nextState);
  }

  const movedState = moveTrains(nextState, deltaSeconds);
  if (movedState.status !== 'running') {
    return movedState;
  }

  if (movedState.trains.length > MAX_TRAINS_ON_BOARD) {
    return endGame(movedState, 'The yard backed up.');
  }

  return detectCollisions(movedState);
}

function spawnEndlessTrain(state: GameState): GameState {
  const level = getCampaignLevel(state.levelIndex);
  const [seedAfterEntrance, entranceRoll] = nextRandom(state.rngSeed);
  const [seedAfterColor, colorRoll] = nextRandom(seedAfterEntrance);
  const entrance = getEntrance(level.layout, Math.floor(entranceRoll * level.layout.entrances.length));
  const color = colors[Math.floor(colorRoll * colors.length)] ?? colors[0];
  return stageWave(state, level, [[{ entranceId: entrance.id, color }, state.scriptIndex]], {
    rngSeed: seedAfterColor,
    spawnTimer: getSpawnInterval(state.elapsed),
  });
}

function spawnLevelTrain(state: GameState): GameState {
  const level = getCampaignLevel(state.levelIndex);
  if (level.waitForClear && (state.trains.length > 0 || state.stagedTrains.length > 0)) {
    return {
      ...state,
      spawnTimer: 0.2,
    };
  }

  const wave = getNextWave(state, level);
  if (wave.length === 0) {
    return state;
  }

  return stageWave(state, level, wave, {
    message: getWaveCue(wave, state.levelIndex),
    scriptIndex: state.scriptIndex + wave.length,
    spawnTimer: level.spawnDelay,
  });
}

function getNextWave(state: GameState, level: LevelDefinition): SpawnWave {
  const wave: Array<readonly [ScriptedSpawn, number]> = [];
  const usedEntrances = new Set<EntranceId>();

  for (let scriptIndex = state.scriptIndex; scriptIndex < level.script.length; scriptIndex += 1) {
    const scriptedSpawn = level.script[scriptIndex];
    if (!scriptedSpawn) {
      break;
    }
    if (usedEntrances.has(scriptedSpawn.entranceId)) {
      break;
    }

    wave.push([scriptedSpawn, scriptIndex]);
    usedEntrances.add(scriptedSpawn.entranceId);

    if (wave.length >= level.waveSize) {
      break;
    }
  }

  return wave;
}

function stageWave(
  state: GameState,
  level: LevelDefinition,
  wave: SpawnWave,
  updates: Partial<Pick<GameState, 'message' | 'rngSeed' | 'scriptIndex' | 'spawnTimer'>>,
): GameState {
  const hasBlockedEntrance = wave.some(([scriptedSpawn]) => {
    const entrance = getEntranceById(level.layout, scriptedSpawn.entranceId);
    const occupied = state.trains.some((train) => train.x === entrance.x && train.y === entrance.y);
    const staged = state.stagedTrains.some((train) => train.entranceId === scriptedSpawn.entranceId);
    return occupied || staged;
  });

  if (hasBlockedEntrance) {
    return {
      ...state,
      spawnTimer: stagingRetrySeconds,
    };
  }

  return {
    ...state,
    ...updates,
    nextTrainId: state.nextTrainId + wave.length,
    stagedTrains: [
      ...state.stagedTrains,
      ...wave.map(([scriptedSpawn], index) => ({
        id: state.nextTrainId + index,
        color: scriptedSpawn.color,
        entranceId: scriptedSpawn.entranceId,
        launchTimer: STAGING_SECONDS,
      })),
    ],
  };
}

function launchReadyTrains(state: GameState): GameState {
  let nextState = state;
  const stillStaged: StagedTrain[] = [];
  const launchedTrains: Train[] = [];
  const level = getCampaignLevel(state.levelIndex);

  for (const stagedTrain of state.stagedTrains) {
    if (stagedTrain.launchTimer > 0) {
      stillStaged.push(stagedTrain);
      continue;
    }

    const entrance = getEntranceById(level.layout, stagedTrain.entranceId);
    const blocked = [...state.trains, ...launchedTrains].some((train) => train.x === entrance.x && train.y === entrance.y);
    if (blocked) {
      stillStaged.push({
        ...stagedTrain,
        launchTimer: stagingRetrySeconds,
      });
      continue;
    }

    launchedTrains.push({
      id: stagedTrain.id,
      color: stagedTrain.color,
      x: entrance.x,
      y: entrance.y,
      direction: entrance.direction,
      progress: 0,
    });
  }

  if (launchedTrains.length > 0) {
    nextState = {
      ...nextState,
      message: `${labelColor(launchedTrains[0]?.color ?? 'red')} train launched.`,
    };
  }

  return {
    ...nextState,
    stagedTrains: stillStaged,
    trains: [...state.trains, ...launchedTrains],
  };
}

function moveTrains(state: GameState, deltaSeconds: number): GameState {
  let nextState = state;
  const movedTrains: Train[] = [];

  for (const train of state.trains) {
    const result = moveTrain(getCampaignLevel(nextState.levelIndex).layout, nextState, train, deltaSeconds);

    if (result.kind === 'ended') {
      return endGame(nextState, result.message);
    }

    if (result.kind === 'delivered') {
      nextState = deliverTrain(nextState, result.color);
      continue;
    }

    movedTrains.push(result.train);
  }

  return {
    ...nextState,
    trains: movedTrains,
  };
}

type MoveResult =
  | Readonly<{ kind: 'moved'; train: Train }>
  | Readonly<{ kind: 'delivered'; color: TrainColor }>
  | Readonly<{ kind: 'ended'; message: string }>;

function moveTrain(layout: BoardLayout, state: GameState, train: Train, deltaSeconds: number): MoveResult {
  let movingTrain = {
    ...train,
    progress: train.progress + deltaSeconds * TRAIN_SPEED_TILES_PER_SECOND,
  };

  while (movingTrain.progress >= 1) {
    const delta = directionDelta[movingTrain.direction];
    movingTrain = {
      ...movingTrain,
      x: movingTrain.x + delta.x,
      y: movingTrain.y + delta.y,
      progress: movingTrain.progress - 1,
    };

    const tile = getTile(layout, movingTrain.x, movingTrain.y);

    if (tile.kind === 'station') {
      if (tile.color !== movingTrain.color) {
        return { kind: 'ended', message: `${labelColor(movingTrain.color)} reached the wrong station.` };
      }
      return { kind: 'delivered', color: movingTrain.color };
    }

    const nextDirection = getExitDirection(tile, movingTrain.direction, state.switches);
    if (!nextDirection) {
      return { kind: 'ended', message: 'A train ran into dead track.' };
    }

    movingTrain = {
      ...movingTrain,
      direction: nextDirection,
    };
  }

  return { kind: 'moved', train: movingTrain };
}

export function getExitDirection(
  tile: ReturnType<typeof getTile>,
  movementDirection: Direction,
  switches: GameState['switches'],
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
    if (forward) {
      return forward;
    }

    return tile.connections.find((connection) => connection !== entryConnection);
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

function deliverTrain(state: GameState, color: TrainColor): GameState {
  const nextCombo = state.combo + 1;
  const deliveredCount = state.deliveredCount + 1;
  const bonus = Math.max(0, nextCombo - 1) * COMBO_STEP_POINTS;
  const score = state.score + DELIVERY_POINTS + bonus;
  const isLevelComplete = state.mode === 'campaign' && deliveredCount >= state.targetDeliveries;
  const isCampaignComplete = isLevelComplete && state.levelIndex >= maxLevelIndex;

  return {
    ...state,
    status: isLevelComplete ? 'won' : state.status,
    combo: nextCombo,
    score,
    bestScore: Math.max(state.bestScore, score),
    deliveredCount,
    spawnTimer: state.mode === 'campaign' ? getCampaignLevel(state.levelIndex).spawnDelay : state.spawnTimer,
    lastDelivered: color,
    message: isLevelComplete
      ? isCampaignComplete
        ? 'Campaign complete. Endless Yard is unlocked.'
        : 'Level complete. Next yard is ready.'
      : `${labelColor(color)} delivered. ${getGoalMessage(nextCombo, deliveredCount, state.targetDeliveries, state.mode)}`,
  };
}

function detectCollisions(state: GameState): GameState {
  for (const first of state.trains) {
    for (const second of state.trains) {
      if (first.id >= second.id) {
        continue;
      }

      const distanceSquared = getTrainDistanceSquared(first, second);
      const crashDistanceSquared = CRASH_DISTANCE_TILES * CRASH_DISTANCE_TILES;
      if (distanceSquared < crashDistanceSquared) {
        return endGame(state, 'Two trains bumped buffers.');
      }
    }
  }

  return state;
}

export function getTrainPosition(train: Train): Readonly<{ x: number; y: number }> {
  const delta = directionDelta[train.direction];
  return {
    x: train.x + delta.x * train.progress,
    y: train.y + delta.y * train.progress,
  };
}

function getTrainDistanceSquared(first: Train, second: Train): number {
  const firstPosition = getTrainPosition(first);
  const secondPosition = getTrainPosition(second);
  const dx = firstPosition.x - secondPosition.x;
  const dy = firstPosition.y - secondPosition.y;
  return dx * dx + dy * dy;
}

function nextRandom(seed: number): readonly [number, number] {
  const nextSeed = (seed * RNG_MULTIPLIER + RNG_INCREMENT) % RNG_MODULUS;
  return [nextSeed, nextSeed / RNG_MODULUS] as const;
}

function getEntrance(layout: BoardLayout, index: number) {
  const entrance = layout.entrances[index];
  if (entrance) {
    return entrance;
  }

  const fallback = layout.entrances[0];
  if (!fallback) {
    throw new Error('Switchyard needs at least one entrance.');
  }
  return fallback;
}

function getEntranceById(layout: BoardLayout, entranceId: EntranceId) {
  const entrance = layout.entrances.find((candidate) => candidate.id === entranceId);
  if (!entrance) {
    throw new Error(`Unknown entrance: ${entranceId}`);
  }
  return entrance;
}

function endGame(state: GameState, message: string): GameState {
  return {
    ...state,
    status: 'ended',
    combo: 0,
    bestScore: Math.max(state.bestScore, state.score),
    message,
  };
}

function labelColor(color: TrainColor): string {
  return `${color[0]?.toUpperCase() ?? ''}${color.slice(1)}`;
}

function getGoalMessage(combo: number, deliveredCount: number, targetDeliveries: number, mode: GameMode): string {
  if (mode === 'endless') {
    return `Combo x${combo}.`;
  }

  const remaining = Math.max(0, targetDeliveries - deliveredCount);
  return `${remaining} to go.`;
}

function getWaveCue(wave: SpawnWave, levelIndex: number): string {
  if (wave.length > 1) {
    return `${wave.length} trains staged. Watch both tunnels.`;
  }

  const [firstSpawn] = wave[0] ?? [];
  const color = firstSpawn?.color ?? 'red';
  if (levelIndex >= 10) {
    return `${labelColor(color)} train. Watch the timing.`;
  }
  if (color === 'red') {
    return 'Red train. Find the red station.';
  }
  if (color === 'yellow') {
    return 'Yellow train. Find the yellow station.';
  }
  return 'Blue train. Find the blue station.';
}
