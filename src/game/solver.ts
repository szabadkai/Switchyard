import { directionDelta, getCampaignLevel, getTile } from './board';
import { getExitDirection } from './engine';
import type { Direction, GameState, LevelDefinition, ScriptedSpawn, StagedTrain, SwitchId, Train } from './types';

const maxRouteSteps = 80;

export function canRouteScriptedTrain(level: LevelDefinition, spawn: ScriptedSpawn): boolean {
  return getSwitchStateCandidates(level.enabledSwitches).some((switches) => {
    const entrance = level.layout.entrances.find((candidate) => candidate.id === spawn.entranceId);
    if (!entrance) {
      return false;
    }

    return canRouteFrom(level, spawn.color, entrance.x, entrance.y, entrance.direction, switches);
  });
}

export function getAutoRoutedState(state: GameState): GameState {
  if (state.status !== 'running' || state.mode !== 'campaign') {
    return state;
  }

  const target = getTarget(state);
  if (!target) {
    return state;
  }

  const level = getCampaignLevel(state.levelIndex);
  const switches = getSwitchStateCandidates(level.enabledSwitches).find((candidateSwitches) => {
    if (target.kind === 'moving') {
      return canRouteFrom(level, target.train.color, target.train.x, target.train.y, target.train.direction, candidateSwitches);
    }

    const entrance = level.layout.entrances.find((candidate) => candidate.id === target.train.entranceId);
    if (!entrance) {
      return false;
    }
    return canRouteFrom(level, target.train.color, entrance.x, entrance.y, entrance.direction, candidateSwitches);
  });

  if (!switches) {
    return state;
  }

  return {
    ...state,
    switches: {
      ...state.switches,
      ...switches,
    },
  };
}

type SolverTarget =
  | Readonly<{ kind: 'moving'; train: Train }>
  | Readonly<{ kind: 'staged'; train: StagedTrain }>;

function getTarget(state: GameState): SolverTarget | undefined {
  const movingTrain = [...state.trains].sort((first, second) => second.progress - first.progress || first.id - second.id)[0];
  if (movingTrain) {
    return { kind: 'moving', train: movingTrain };
  }

  const stagedTrain = [...state.stagedTrains].sort(
    (first, second) => first.launchTimer - second.launchTimer || first.id - second.id,
  )[0];
  return stagedTrain ? { kind: 'staged', train: stagedTrain } : undefined;
}

function canRouteFrom(
  level: LevelDefinition,
  color: Train['color'],
  startX: number,
  startY: number,
  startDirection: Direction,
  switches: GameState['switches'],
): boolean {
  let x = startX;
  let y = startY;
  let direction = startDirection;
  const visited = new Set<string>();

  for (let step = 0; step < maxRouteSteps; step += 1) {
    const delta = directionDelta[direction];
    x += delta.x;
    y += delta.y;

    const tile = getTile(level.layout, x, y);
    if (tile.kind === 'station') {
      return tile.color === color;
    }

    const visitKey = `${x}:${y}:${direction}`;
    if (visited.has(visitKey)) {
      return false;
    }
    visited.add(visitKey);

    const nextDirection = getExitDirection(tile, direction, switches);
    if (!nextDirection) {
      return false;
    }
    direction = nextDirection;
  }

  return false;
}

function getSwitchStateCandidates(enabledSwitches: readonly SwitchId[]) {
  const baseSwitches: GameState['switches'] = {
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
