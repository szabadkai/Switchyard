import { Bot, ChevronRight, FastForward, Pause, Play, RotateCcw, Trophy } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import './styles.css';
import { campaignLevels, directionDelta, getCampaignLevel, switchLabels } from './game/board';
import {
  createInitialState,
  getSpawnInterval,
  getTrainPosition,
  startNextLevel,
  startGame,
  tickGame,
  toggleSwitch,
} from './game/engine';
import { getAutoRoutedState } from './game/solver';
import {
  BOARD_SIZE,
  HALF_TILE,
  TILE_SIZE,
  type Direction,
  type GameMode,
  type GameState,
  type StagedTrain,
  type SwitchId,
  type Tile,
  type TrainColor,
} from './game/types';

const boardPixels = BOARD_SIZE * TILE_SIZE;
const storageKey = 'switchyard-best-score';
const onboardingStorageKey = 'switchyard-onboarding-complete';
const secondsPerMillisecond = 0.001;
const maxFrameSeconds = 0.05;
const progressPercent = 100;
const lastCampaignLevelIndex = campaignLevels.length - 1;

const colorClass: Readonly<Record<TrainColor, string>> = {
  red: 'red',
  blue: 'blue',
  yellow: 'yellow',
};

function App() {
  const [game, setGame] = useState<GameState>(() => createInitialState(readBestScore()));
  const [coachStep, setCoachStep] = useState(() => (readOnboardingComplete() ? onboardingSteps.length : 0));
  const [autoPlay, setAutoPlay] = useState(false);
  const frameRef = useRef<number | null>(null);
  const previousTimeRef = useRef<number | null>(null);
  const isOnboarding = game.status === 'ready' && coachStep < onboardingSteps.length;
  const currentLevel = getCampaignLevel(game.levelIndex);

  useEffect(() => {
    writeBestScore(game.bestScore);
  }, [game.bestScore]);

  useEffect(() => {
    if (game.status !== 'running') {
      previousTimeRef.current = null;
      if (frameRef.current) {
        window.cancelAnimationFrame(frameRef.current);
      }
      return undefined;
    }

    const step = (time: number) => {
      const previousTime = previousTimeRef.current ?? time;
      previousTimeRef.current = time;
      const delta = Math.min(maxFrameSeconds, (time - previousTime) * secondsPerMillisecond);
      setGame((current) => tickGame(autoPlay ? getAutoRoutedState(current) : current, delta));
      frameRef.current = window.requestAnimationFrame(step);
    };

    frameRef.current = window.requestAnimationFrame(step);
    return () => {
      if (frameRef.current) {
        window.cancelAnimationFrame(frameRef.current);
      }
    };
  }, [autoPlay, game.status]);

  useEffect(() => {
    if (!autoPlay || game.status !== 'won' || game.mode !== 'campaign' || game.levelIndex >= lastCampaignLevelIndex) {
      return undefined;
    }

    const timeout = window.setTimeout(() => {
      setGame((current) =>
        current.status === 'won' && current.mode === 'campaign' && current.levelIndex < lastCampaignLevelIndex
          ? startNextLevel(current)
          : current,
      );
    }, 900);

    return () => {
      window.clearTimeout(timeout);
    };
  }, [autoPlay, game.levelIndex, game.mode, game.status]);

  const switchTiles = useMemo(() => {
    const tiles: Array<Readonly<{ id: SwitchId; x: number; y: number; tile: Tile }>> = [];
    currentLevel.layout.tiles.forEach((row, y) => {
      row.forEach((tile, x) => {
        if (tile.kind === 'switch') {
          tiles.push({ id: tile.id, x, y, tile });
        }
      });
    });
    return tiles;
  }, [currentLevel]);

  const handlePrimary = useCallback(() => {
    setCoachStep(onboardingSteps.length);
    writeOnboardingComplete();
    setGame((current) => {
      if (current.status === 'won' && current.mode === 'campaign' && current.levelIndex < lastCampaignLevelIndex) {
        return startNextLevel(current);
      }
      return startGame(current, getPrimaryMode(current));
    });
  }, []);

  const handleAutoPlay = useCallback(() => {
    setCoachStep(onboardingSteps.length);
    writeOnboardingComplete();
    setAutoPlay((currentAutoPlay) => {
      const nextAutoPlay = !currentAutoPlay;
      if (nextAutoPlay) {
        setGame((current) => (current.status === 'running' ? current : startGame(current, 'campaign')));
      }
      return nextAutoPlay;
    });
  }, []);

  const handleSwitch = useCallback((switchId: SwitchId) => {
    setGame((current) => (current.status === 'running' ? toggleSwitch(current, switchId) : current));
  }, []);

  const handleNextCoach = useCallback(() => {
    setCoachStep((current) => {
      const next = current + 1;
      if (next >= onboardingSteps.length) {
        writeOnboardingComplete();
      }
      return next;
    });
  }, []);

  const handleSkipCoach = useCallback(() => {
    setCoachStep(onboardingSteps.length);
    writeOnboardingComplete();
  }, []);

  const nextSpawn = Math.max(0, game.spawnTimer);
  const pace = game.mode === 'campaign' ? currentLevel.spawnDelay : getSpawnInterval(game.elapsed);
  const primaryLabel = getPrimaryLabel(game);
  const primaryIcon = game.status === 'running' ? <RotateCcw aria-hidden="true" /> : <Play aria-hidden="true" />;

  return (
    <main className="app-shell">
      <section className={`game-panel ${isOnboarding ? 'game-panel-onboarding' : ''}`} aria-label="Switchyard game">
        <header className="top-bar">
          <div>
            <p className="kicker">Switchyard</p>
            <h1>{game.mode === 'campaign' ? `Level ${currentLevel.id}: ${currentLevel.name}` : "Endless Yard: don't crash"}</h1>
          </div>
          <button className="primary-action" type="button" onClick={handlePrimary}>
            {primaryIcon}
            <span>{primaryLabel}</span>
          </button>
          <button
            className={`watch-action ${autoPlay ? 'watch-action-active' : ''}`}
            type="button"
            onClick={handleAutoPlay}
            aria-pressed={autoPlay}
          >
            <Bot aria-hidden="true" />
            <span>{autoPlay ? 'Watching' : 'Watch'}</span>
          </button>
        </header>

        <div className="hud" aria-live="polite">
          <Metric label="Mode" value={game.mode === 'campaign' ? `Level ${currentLevel.id}` : 'Endless'} />
          <Metric label="Goal" value={game.targetDeliveries > 0 ? `${game.deliveredCount}/${game.targetDeliveries}` : 'Survive'} />
          <Metric label="Score" value={game.score} />
          <Metric label="Best" value={game.bestScore} icon={<Trophy aria-hidden="true" />} />
        </div>

        {isOnboarding ? (
          <aside className="coach-card" aria-label="Quick start">
            <div>
              <p className="coach-step">
                Step {coachStep + 1} of {onboardingSteps.length}
              </p>
              <h2>{onboardingSteps[coachStep]?.title}</h2>
              <p>{onboardingSteps[coachStep]?.body}</p>
            </div>
            <div className="coach-actions">
              <button className="ghost-action" type="button" onClick={handleSkipCoach}>
                <FastForward aria-hidden="true" />
                <span>Skip</span>
              </button>
              <button className="primary-action" type="button" onClick={handleNextCoach}>
                <ChevronRight aria-hidden="true" />
                <span>{coachStep === onboardingSteps.length - 1 ? 'Got it' : 'Next'}</span>
              </button>
            </div>
          </aside>
        ) : null}

        <div className="board-wrap">
          <div
            className="board"
            data-testid="game-board"
            style={{ '--board-pixels': `${boardPixels}px` } as React.CSSProperties}
          >
            <svg className="tracks" viewBox={`0 0 ${boardPixels} ${boardPixels}`} aria-hidden="true">
              <rect width={boardPixels} height={boardPixels} rx="22" className="board-base" />
              {currentLevel.layout.tiles.map((row, y) =>
                row.map((tile, x) => <TrackArt key={`${x}-${y}`} tile={tile} x={x} y={y} switches={game.switches} />),
              )}
              {game.stagedTrains.map((stagedTrain) => {
                const position = getStagedTrainPosition(currentLevel, stagedTrain);
                return (
                  <g
                    key={stagedTrain.id}
                    className={`train staged-train train-${colorClass[stagedTrain.color]}`}
                    transform={`translate(${position.x * TILE_SIZE + HALF_TILE} ${position.y * TILE_SIZE + HALF_TILE}) rotate(${directionRotation(position.direction)}) scale(0.82)`}
                  >
                    <TrainGraphic />
                    <text className="launch-countdown" x="0" y="-25" textAnchor="middle">
                      {Math.ceil(stagedTrain.launchTimer)}
                    </text>
                  </g>
                );
              })}
              {game.trains.map((train) => {
                const position = getTrainPosition(train);
                return (
                  <g
                    key={train.id}
                    className={`train train-${colorClass[train.color]}`}
                    transform={`translate(${position.x * TILE_SIZE + HALF_TILE} ${position.y * TILE_SIZE + HALF_TILE}) rotate(${directionRotation(train.direction)})`}
                  >
                    <TrainGraphic />
                  </g>
                );
              })}
            </svg>

            {switchTiles.map(({ id, x, y, tile }) => {
              if (tile.kind !== 'switch') {
                return null;
              }
              const active = tile.branches[game.switches[id]];
              return (
                <button
                  key={id}
                  type="button"
                  className="switch-button"
                  data-testid={`switch-${id}`}
                  aria-label={`${switchLabels[id]} set to ${active}`}
                  disabled={!isSwitchEnabled(game, id)}
                  onClick={() => {
                    handleSwitch(id);
                  }}
                  style={{
                    left: `${((x * TILE_SIZE + HALF_TILE) / boardPixels) * 100}%`,
                    top: `${((y * TILE_SIZE + HALF_TILE) / boardPixels) * 100}%`,
                  }}
                >
                  <span>{directionGlyph(active)}</span>
                </button>
              );
            })}
          </div>
        </div>

        <footer className="status-bar">
          <div className={`signal signal-${game.status}`}>
            {game.status === 'running' ? <Pause aria-hidden="true" /> : <Play aria-hidden="true" />}
            <span>{getStatusLabel(game)}</span>
          </div>
          <p>{game.message}</p>
          {autoPlay ? <p className="observer-note">Observer is routing live.</p> : null}
          <div className="spawn-meter" aria-label={`Next train in ${nextSpawn.toFixed(1)} seconds`}>
            <span style={{ width: `${Math.max(0, 1 - nextSpawn / pace) * progressPercent}%` }} />
          </div>
        </footer>
      </section>
    </main>
  );
}

function getPrimaryMode(game: GameState): GameMode {
  if (game.status === 'won') {
    return 'endless';
  }
  return game.mode;
}

function getPrimaryLabel(game: GameState): string {
  if (game.status === 'running') {
    return 'Restart';
  }
  if (game.status === 'won') {
    return game.levelIndex >= lastCampaignLevelIndex ? 'Endless' : 'Next';
  }
  if (game.status === 'ended') {
    return 'Retry';
  }
  return 'Start';
}

function getStatusLabel(game: GameState): string {
  if (game.status === 'ready') {
    return 'Ready';
  }
  if (game.status === 'running') {
    return game.mode === 'campaign' ? `Level ${game.levelIndex + 1}` : 'Live yard';
  }
  if (game.status === 'won') {
    return 'Cleared';
  }
  return 'Run ended';
}

function isSwitchEnabled(game: GameState, switchId: SwitchId): boolean {
  if (game.status !== 'running') {
    return false;
  }
  if (game.mode === 'endless') {
    return true;
  }
  return getCampaignLevel(game.levelIndex).enabledSwitches.includes(switchId);
}

function getStagedTrainPosition(
  level: ReturnType<typeof getCampaignLevel>,
  stagedTrain: StagedTrain,
): Readonly<{ x: number; y: number; direction: Direction }> {
  const entrance = level.layout.entrances.find((candidate) => candidate.id === stagedTrain.entranceId);
  if (!entrance) {
    return { x: 0, y: 0, direction: 'east' satisfies Direction };
  }
  return { x: entrance.x, y: entrance.y, direction: entrance.direction };
}

function directionRotation(direction: Direction): number {
  const rotations: Readonly<Record<Direction, number>> = {
    east: 0,
    south: 90,
    west: 180,
    north: -90,
  };
  return rotations[direction];
}

function Metric({
  label,
  value,
  icon,
}: Readonly<{
  label: string;
  value: number | string;
  icon?: React.ReactNode;
}>) {
  return (
    <div className="metric">
      <span>{label}</span>
      <strong>
        {icon}
        {value}
      </strong>
    </div>
  );
}

function TrainGraphic() {
  return (
    <g className="train-engine">
      <path className="train-cowcatcher" d="M21 -10L35 0L21 10Z" />
      <rect className="train-main" x="-24" y="-14" width="48" height="28" rx="8" />
      <rect className="train-cab" x="-25" y="-18" width="20" height="22" rx="5" />
      <rect className="train-window" x="-19" y="-12" width="9" height="8" rx="2" />
      <rect className="train-window" x="-1" y="-9" width="11" height="7" rx="2" />
      <rect className="train-window" x="13" y="-9" width="8" height="7" rx="2" />
      <path className="train-stripe" d="M-20 6H21" />
      <circle className="train-headlight" cx="24" cy="0" r="3.4" />
      <g className="train-wheels">
        <circle cx="-16" cy="15" r="5" />
        <circle cx="2" cy="15" r="5" />
        <circle cx="18" cy="15" r="5" />
      </g>
      <path className="train-axle" d="M-16 15H18" />
    </g>
  );
}

const onboardingSteps = [
  {
    title: 'Match the colors',
    body: 'Red trains need the red station, blue to blue, yellow to yellow.',
  },
  {
    title: 'Tap the round switches',
    body: 'Level 1 only uses two switches. The letter shows the direction trains will leave.',
  },
  {
    title: 'Timing beats planning',
    body: 'Let one train through, then flip the switch before the next one arrives.',
  },
] as const;

function TrackArt({
  tile,
  x,
  y,
  switches,
}: Readonly<{
  tile: Tile;
  x: number;
  y: number;
  switches: GameState['switches'];
}>) {
  if (tile.kind === 'empty') {
    return null;
  }

  const cx = x * TILE_SIZE + HALF_TILE;
  const cy = y * TILE_SIZE + HALF_TILE;
  const connections = getConnections(tile, switches);

  return (
    <g className={`tile tile-${tile.kind}`}>
      {connections.map((connection) => {
        const delta = directionDelta[connection];
        return (
          <line
            key={connection}
            x1={cx}
            y1={cy}
            x2={cx + delta.x * HALF_TILE}
            y2={cy + delta.y * HALF_TILE}
          />
        );
      })}
      {tile.kind === 'switch' ? <circle cx={cx} cy={cy} r="12" className="switch-core" /> : null}
      {tile.kind === 'station' ? (
        <g className={`station station-${tile.color}`}>
          <rect x={cx - 22} y={cy - 22} width="44" height="44" rx="8" />
          <text x={cx} y={cy + 7} textAnchor="middle">
            {tile.color[0]?.toUpperCase()}
          </text>
        </g>
      ) : null}
      {tile.kind === 'tunnel' ? (
        <g className="tunnel">
          <rect x={cx - 23} y={cy - 18} width="46" height="36" rx="18" />
          <path d={`M${cx - 13} ${cy + 17}Q${cx} ${cy - 10} ${cx + 13} ${cy + 17}`} />
        </g>
      ) : null}
    </g>
  );
}

function getConnections(tile: Tile, switches: GameState['switches']): readonly Direction[] {
  if (tile.kind === 'track') {
    return tile.connections;
  }
  if (tile.kind === 'switch') {
    return [tile.trunk, tile.branches[switches[tile.id]]];
  }
  if (tile.kind === 'station') {
    return [tile.connection];
  }
  if (tile.kind === 'tunnel') {
    return [tile.connection];
  }
  return [];
}

function directionGlyph(direction: Direction): string {
  const glyphs: Readonly<Record<Direction, string>> = {
    north: 'N',
    east: 'E',
    south: 'S',
    west: 'W',
  };
  return glyphs[direction];
}

function readBestScore(): number {
  const stored = getStorage()?.getItem(storageKey);
  if (!stored) {
    return 0;
  }
  const parsed = Number.parseInt(stored, 10);
  return Number.isFinite(parsed) ? parsed : 0;
}

function writeBestScore(score: number): void {
  getStorage()?.setItem(storageKey, String(score));
}

function readOnboardingComplete(): boolean {
  return getStorage()?.getItem(onboardingStorageKey) === 'true';
}

function writeOnboardingComplete(): void {
  getStorage()?.setItem(onboardingStorageKey, 'true');
}

function getStorage(): Storage | undefined {
  try {
    return window.localStorage;
  } catch {
    return undefined;
  }
}

export default App;
