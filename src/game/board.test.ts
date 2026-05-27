import { describe, expect, it } from 'vitest';
import { campaignLevels } from './board';
import { canRouteScriptedTrain } from './solver';

describe('campaign levels', () => {
  it('contains thirty levels with varied layouts and rising pressure', () => {
    const layoutSignatures = new Set(
      campaignLevels.map((level) =>
        level.layout.tiles
          .map((row) =>
            row
              .map((tile) => {
                if (tile.kind === 'switch') {
                  return `${tile.kind}:${tile.id}:${tile.trunk}:${tile.branches.join('-')}`;
                }
                if (tile.kind === 'station') {
                  return `${tile.kind}:${tile.color}:${tile.connection}`;
                }
                if (tile.kind === 'tunnel') {
                  return `${tile.kind}:${tile.id}:${tile.connection}`;
                }
                if (tile.kind === 'track') {
                  return `${tile.kind}:${tile.connections.join('-')}`;
                }
                return tile.kind;
              })
              .join('|'),
          )
          .join('/'),
      ),
    );

    expect(campaignLevels).toHaveLength(30);
    expect(layoutSignatures.size).toBeGreaterThanOrEqual(8);
    expect(campaignLevels[0]?.script).toHaveLength(3);
    expect(campaignLevels[29]?.script.length).toBeGreaterThan(campaignLevels[0]?.script.length ?? 0);
    expect(campaignLevels[29]?.spawnDelay).toBeLessThan(campaignLevels[0]?.spawnDelay ?? 0);
  });

  it('introduces simultaneous waves from different entrances', () => {
    const firstWaveLevel = campaignLevels.find((level) => level.waveSize > 1);

    expect(firstWaveLevel?.id).toBeGreaterThan(1);
    expect(campaignLevels.some((level) => level.waveSize > 1)).toBe(true);

    const waveFailures = campaignLevels.flatMap((level) =>
      chunkScript(level.script, level.waveSize).flatMap((wave, waveIndex) => {
        const entranceCount = new Set(wave.map((spawn) => spawn.entranceId)).size;
        if (entranceCount === wave.length) {
          return [];
        }

        return [`Level ${level.id} wave ${waveIndex + 1} reuses an entrance`];
      }),
    );

    expect(waveFailures).toEqual([]);
  });

  it('can route every scripted train with the switches available in that level', () => {
    const failures = campaignLevels.flatMap((level) =>
      level.script.flatMap((spawn, trainIndex) => {
        if (canRouteScriptedTrain(level, spawn)) {
          return [];
        }

        return [`Level ${level.id} train ${trainIndex + 1}: ${spawn.color} from ${spawn.entranceId}`];
      }),
    );

    expect(failures).toEqual([]);
  });
});

function chunkScript<T>(items: readonly T[], size: number): ReadonlyArray<readonly T[]> {
  return Array.from({ length: Math.ceil(items.length / size) }, (_, index) =>
    items.slice(index * size, index * size + size),
  );
}
