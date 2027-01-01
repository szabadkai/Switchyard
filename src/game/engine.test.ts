import { describe, expect, it } from 'vitest';
import { allSwitchIds, getCampaignLevel, getSolvableSpawns, getTile } from './board';
import {
  createInitialState,
  getExitDirection,
  getSpawnInterval,
  getTrainPosition,
  startGame,
  tickGame,
  toggleSwitch,
} from './engine';
import type { GameState, Train } from './types';

describe('engine routing', () => {
  it('routes the center switch north by default and south after toggling', () => {
    const ready = createInitialState();
    const running = startGame(ready);
    const yard = getTile(getCampaignLevel(0).layout, 3, 3);

    expect(getExitDirection(yard, 'east', running.switches)).toBe('north');

    const toggled = toggleSwitch(running, 'yard');
    expect(getExitDirection(yard, 'east', toggled.switches)).toBe('south');
  });

  it('delivers a red train and scores the first combo', () => {
    const state: GameState = {
      ...startGame(createInitialState()),
      trains: [makeTrain({ color: 'red', x: 3, y: 1, direction: 'north', progress: 0.98 })],
      spawnTimer: 99,
    };

    const next = tickGame(state, 0.1);

    expect(next.status).toBe('running');
    expect(next.trains).toHaveLength(0);
    expect(next.score).toBe(10);
    expect(next.combo).toBe(1);
    expect(next.bestScore).toBe(10);
  });

  it('ends the run when a train reaches the wrong station', () => {
    const state: GameState = {
      ...startGame(createInitialState()),
      trains: [makeTrain({ color: 'blue', x: 3, y: 1, direction: 'north', progress: 0.98 })],
      spawnTimer: 99,
    };

    const next = tickGame(state, 0.1);

    expect(next.status).toBe('ended');
    expect(next.message).toMatch(/wrong station/i);
  });

  it('detects train collisions from rendered positions', () => {
    const state: GameState = {
      ...startGame(createInitialState()),
      trains: [
        makeTrain({ id: 1, x: 1, y: 3, direction: 'east', progress: 0.5 }),
        makeTrain({ id: 2, x: 2, y: 3, direction: 'west', progress: 0.5 }),
      ],
      spawnTimer: 99,
    };

    const next = tickGame(state, 0);

    const [firstTrain, secondTrain] = state.trains;

    expect(firstTrain).toBeDefined();
    expect(secondTrain).toBeDefined();
    expect(getTrainPosition(requireTrain(firstTrain))).toEqual(getTrainPosition(requireTrain(secondTrain)));
    expect(next.status).toBe('ended');
    expect(next.message).toMatch(/bumped/i);
  });

  it('ramps spawn intervals every thirty seconds', () => {
    expect(getSpawnInterval(0)).toBe(4.2);
    expect(getSpawnInterval(30)).toBeLessThan(getSpawnInterval(0));
    expect(getSpawnInterval(500)).toBe(1.35);
  });

  it('stages a train before it launches onto the track', () => {
    const running = {
      ...startGame(createInitialState(), 'campaign'),
      spawnTimer: 0,
    };

    const staged = tickGame(running, 0.01);

    expect(staged.stagedTrains).toHaveLength(1);
    expect(staged.trains).toHaveLength(0);

    const launched = tickGame(staged, 1.5);

    expect(launched.stagedTrains).toHaveLength(0);
    expect(launched.trains).toHaveLength(1);
  });

  it('completes level one after three scripted deliveries', () => {
    const deliveredTwice: GameState = {
      ...startGame(createInitialState(), 'campaign'),
      deliveredCount: 2,
      scriptIndex: 3,
      trains: [makeTrain({ color: 'blue', x: 5, y: 3, direction: 'east', progress: 0.98 })],
      spawnTimer: 99,
    };

    const next = tickGame(deliveredTwice, 0.1);

    expect(next.status).toBe('won');
    expect(next.deliveredCount).toBe(3);
    expect(next.message).toMatch(/level complete/i);
  });

  it('only spawns routable trains in endless mode', () => {
    const layout = getCampaignLevel(0).layout;
    const validPairs = new Set(
      getSolvableSpawns(layout, allSwitchIds).map((spawn) => `${spawn.entranceId}:${spawn.color}`),
    );
    let state = startGame(createInitialState(), 'endless');

    for (let spawnCount = 0; spawnCount < 25; spawnCount += 1) {
      state = tickGame({ ...state, spawnTimer: 0, trains: [], stagedTrains: [] }, 0.01);
      const staged = state.stagedTrains[0];
      expect(staged).toBeDefined();
      expect(validPairs.has(`${staged?.entranceId ?? ''}:${staged?.color ?? ''}`)).toBe(true);
    }
  });
});

function makeTrain(overrides: Partial<Train>): Train {
  return {
    id: 1,
    color: 'red',
    x: 0,
    y: 0,
    direction: 'east',
    progress: 0,
    ...overrides,
  };
}

function requireTrain(train: Train | undefined): Train {
  if (!train) {
    throw new Error('Expected train to exist.');
  }
  return train;
}
