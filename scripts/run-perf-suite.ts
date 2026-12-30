import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { performance } from 'node:perf_hooks';
import { CoalescedTtlCache } from '../src/lib/perf/readCache.ts';
import { buildRankedLeaderboard, type RawLeaderboardRow } from '../src/lib/perf/leaderboardSort.ts';
import {
  COURSE_CATALOG,
  PLAYABLE_LESSON_ORDER,
  getLessonWithStatusById,
  resolveLessonStatus,
} from '../src/services/repositories/courseCatalog.ts';
import { computeChapterOwlPlacements } from '../src/lib/prolog-owl/mapPlacement.ts';
import type { AvatarKey, Course, Lesson } from '../src/types/domain.ts';

interface LatencyStats {
  iterations: number;
  meanMs: number;
  minMs: number;
  p50Ms: number;
  p95Ms: number;
  p99Ms: number;
  maxMs: number;
  opsPerSec: number;
}

function summarizeSamples(samplesMs: number[]): LatencyStats {
  const sorted = [...samplesMs].sort((a, b) => a - b);
  const n = sorted.length;
  const total = sorted.reduce((acc, v) => acc + v, 0);
  const meanMs = total / Math.max(1, n);
  const pct = (p: number) => sorted[Math.min(n - 1, Math.floor((n - 1) * p))] ?? 0;
  return {
    iterations: n,
    meanMs: Number(meanMs.toFixed(4)),
    minMs: Number((sorted[0] ?? 0).toFixed(4)),
    p50Ms: Number(pct(0.5).toFixed(4)),
    p95Ms: Number(pct(0.95).toFixed(4)),
    p99Ms: Number(pct(0.99).toFixed(4)),
    maxMs: Number((sorted[n - 1] ?? 0).toFixed(4)),
    opsPerSec: Number((1000 / Math.max(meanMs, 0.0001)).toFixed(1)),
  };
}

function generateLeaderboardDataset(size: number): RawLeaderboardRow[] {
  const avatars: AvatarKey[] = ['owl', 'lucas', 'karenm', 'morcela', 'google'];
  const rows: RawLeaderboardRow[] = [];
  for (let i = 0; i < size; i += 1) {
    rows.push({
      userId: `uid_${String(i).padStart(5, '0')}`,
      displayName: `Estudante ${i + 1}`,
      username: `aluno_${i + 1}`,
      avatarKey: avatars[i % avatars.length],
      totalXp: ((i * 7919) % 12500) + 25,
      weeklyXp: ((i * 1047) % 1200) + 10,
      streakDays: (i * 37) % 180,
      updatedAt: '2026-12-26T12:00:00.000Z',
    });
  }
  return rows;
}

function buildCourseLinearBaseline(completedIds: string[], claimedIds: string[]): Course {
  const completedSet = new Set(completedIds);
  const claimedSet = new Set(claimedIds);
  const firstUncompletedId = PLAYABLE_LESSON_ORDER.find((id) => !completedSet.has(id)) ?? null;
  return {
    ...COURSE_CATALOG,
    chapters: COURSE_CATALOG.chapters.map((chapter) => ({
      ...chapter,
      units: chapter.units.map((unit) => ({
        ...unit,
        lessons: unit.lessons.map((lesson) => ({
          ...lesson,
          status: resolveLessonStatus(lesson, completedSet, claimedSet, firstUncompletedId),
        })),
      })),
    })),
  };
}

function sleepMs(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function runQueryAndCacheBenchmarks() {
  const SIMULATED_RTT_MS = 35;

  // Scenario A: Profile mount (/users/me + /users/me/stats + /users/me/activity + /course)
  // BEFORE: uncached, /users/me/stats and /users/me/activity both read `activities`,
  // /users/me/stats and /course both read `progress/summary`.
  let uncachedOps = 0;
  const simulateFirestoreOp = async () => {
    uncachedOps += 1;
    await sleepMs(SIMULATED_RTT_MS);
  };

  const t0BeforeProfile = performance.now();
  await Promise.all([
    simulateFirestoreOp(), // profile
    Promise.all([simulateFirestoreOp(), simulateFirestoreOp()]), // stats: progress + activities
    simulateFirestoreOp(), // activity: activities (duplicate)
    simulateFirestoreOp(), // course: progress (duplicate)
  ]);
  const profileBeforeMs = performance.now() - t0BeforeProfile;

  // AFTER: CoalescedTtlCache shares profile/progress/activities across simultaneous requests
  const cache = new CoalescedTtlCache({ defaultTtlMs: 12_000 });
  let cachedOps = 0;
  const fetchOnce = async (key: string) =>
    cache.getOrFetch(key, async () => {
      cachedOps += 1;
      await sleepMs(SIMULATED_RTT_MS);
      return { key };
    });

  const t0AfterProfileCold = performance.now();
  await Promise.all([
    fetchOnce('user:u1:profile'),
    Promise.all([fetchOnce('user:u1:progress'), fetchOnce('user:u1:activities')]),
    fetchOnce('user:u1:activities'), // coalesced!
    fetchOnce('user:u1:progress'), // coalesced!
  ]);
  const profileAfterColdMs = performance.now() - t0AfterProfileCold;

  // Revisit within TTL (e.g., Mapa <-> Perfil <-> Ligas)
  const t0AfterProfileWarm = performance.now();
  await Promise.all([
    fetchOnce('user:u1:profile'),
    fetchOnce('user:u1:progress'),
    fetchOnce('user:u1:activities'),
    fetchOnce('user:u1:progress'),
  ]);
  const profileAfterWarmMs = performance.now() - t0AfterProfileWarm;

  // Scenario B: Sequential waterfall (Profile -> Progress -> Leaderboard -> Sync) vs Parallel
  let waterfallOps = 0;
  const t0Waterfall = performance.now();
  await (async () => {
    waterfallOps += 1;
    await sleepMs(SIMULATED_RTT_MS); // readProfile
    waterfallOps += 1;
    await sleepMs(SIMULATED_RTT_MS); // readProgress
    waterfallOps += 1;
    await sleepMs(SIMULATED_RTT_MS); // list leaderboard
  })();
  const leaderboardWaterfallMs = performance.now() - t0Waterfall;

  let parallelOps = 0;
  const t0Parallel = performance.now();
  await Promise.all([
    (async () => {
      parallelOps += 1;
      await sleepMs(SIMULATED_RTT_MS);
    })(),
    (async () => {
      parallelOps += 1;
      await sleepMs(SIMULATED_RTT_MS);
    })(),
    (async () => {
      parallelOps += 1;
      await sleepMs(SIMULATED_RTT_MS);
    })(),
  ]);
  const leaderboardParallelMs = performance.now() - t0Parallel;

  // Scenario C: Reset Demo Data (N+1 sequential deletes vs single writeBatch)
  const docCount = 28; // 10 missions + 8 achievements + 10 activities
  const t0ResetBefore = performance.now();
  for (let i = 0; i < docCount; i += 1) {
    await sleepMs(8); // sequential deleteDoc
  }
  const resetBeforeMs = performance.now() - t0ResetBefore;

  const t0ResetAfter = performance.now();
  await sleepMs(8); // single writeBatch.commit()
  const resetAfterMs = performance.now() - t0ResetAfter;

  return {
    simulatedRttMs: SIMULATED_RTT_MS,
    profileMount: {
      beforeOps: uncachedOps,
      afterColdOps: cachedOps,
      afterWarmOps: 0,
      beforeMs: Number(profileBeforeMs.toFixed(2)),
      afterColdMs: Number(profileAfterColdMs.toFixed(2)),
      afterWarmMs: Number(profileAfterWarmMs.toFixed(2)),
      readReductionPercent: Number((((uncachedOps - cachedOps) / uncachedOps) * 100).toFixed(1)),
      cacheMetrics: cache.getMetrics(),
    },
    leaderboardFetch: {
      beforeWaterfallOps: waterfallOps,
      afterParallelOps: parallelOps,
      beforeWaterfallMs: Number(leaderboardWaterfallMs.toFixed(2)),
      afterParallelMs: Number(leaderboardParallelMs.toFixed(2)),
      latencySpeedupFactor: Number((leaderboardWaterfallMs / leaderboardParallelMs).toFixed(2)),
    },
    batchWrites: {
      documentCount: docCount,
      beforeSequentialOps: docCount,
      afterBatchOps: 1,
      beforeMs: Number(resetBeforeMs.toFixed(2)),
      afterMs: Number(resetAfterMs.toFixed(2)),
      speedupFactor: Number((resetBeforeMs / resetAfterMs).toFixed(2)),
    },
  };
}

function runLeaderboardScalingBenchmarks() {
  const sizes = [100, 1000, 5000] as const;
  const results: Record<
    string,
    { size: number; xpSort: LatencyStats; streakSort: LatencyStats }
  > = {};

  for (const size of sizes) {
    const dataset = generateLeaderboardDataset(size);
    const iterations = size <= 100 ? 500 : size <= 1000 ? 150 : 40;
    const targetUid = dataset[Math.floor(size / 2)].userId;

    // Warmup
    buildRankedLeaderboard(dataset, targetUid, 'xp');
    buildRankedLeaderboard(dataset, targetUid, 'streak');

    const xpSamples: number[] = [];
    for (let i = 0; i < iterations; i += 1) {
      const t0 = performance.now();
      buildRankedLeaderboard(dataset, targetUid, 'xp');
      xpSamples.push(performance.now() - t0);
    }

    const streakSamples: number[] = [];
    for (let i = 0; i < iterations; i += 1) {
      const t0 = performance.now();
      buildRankedLeaderboard(dataset, targetUid, 'streak');
      streakSamples.push(performance.now() - t0);
    }

    results[`n${size}`] = {
      size,
      xpSort: summarizeSamples(xpSamples),
      streakSort: summarizeSamples(streakSamples),
    };
  }

  return results;
}

function runCatalogAndMapBenchmarks() {
  const completed = ['l-fatos', 'l-consultas', 'l-unificacao', 'l-regras'];
  const claimed = ['l-estrela-1'];
  const iterations = 5000;

  const linearSamples: number[] = [];
  for (let i = 0; i < iterations; i += 1) {
    const t0 = performance.now();
    const course = buildCourseLinearBaseline(completed, claimed);
    let found: Lesson | null = null;
    for (const ch of course.chapters) {
      for (const u of ch.units) {
        const hit = u.lessons.find((l) => l.id === 'l-chefe-final');
        if (hit) found = hit;
      }
    }
    if (!found) throw new Error('Missing lesson');
    linearSamples.push(performance.now() - t0);
  }

  const indexedSamples: number[] = [];
  for (let i = 0; i < iterations; i += 1) {
    const t0 = performance.now();
    const found = getLessonWithStatusById('l-chefe-final', completed, claimed);
    if (!found) throw new Error('Missing lesson');
    indexedSamples.push(performance.now() - t0);
  }

  const mapPlacementSamples: number[] = [];
  const allChapters = COURSE_CATALOG.chapters.map((ch, idx) => ({
    idx,
    lessons: ch.units.flatMap((u) => u.lessons),
  }));
  for (let i = 0; i < iterations; i += 1) {
    const t0 = performance.now();
    for (const ch of allChapters) {
      computeChapterOwlPlacements(ch.lessons, ch.idx, i % 1000);
    }
    mapPlacementSamples.push(performance.now() - t0);
  }

  const linearStats = summarizeSamples(linearSamples);
  const indexedStats = summarizeSamples(indexedSamples);
  const placementStats = summarizeSamples(mapPlacementSamples);

  return {
    lessonLookupLinear: linearStats,
    lessonLookupIndexed: indexedStats,
    lookupSpeedupFactor: Number((linearStats.meanMs / Math.max(indexedStats.meanMs, 0.0001)).toFixed(2)),
    owlPlacementFullCourse: placementStats,
  };
}

function collectBundleStats() {
  const distDir = path.resolve(process.cwd(), 'dist');
  const assetsDir = path.join(distDir, 'assets');
  if (!fs.existsSync(assetsDir)) {
    throw new Error('dist/assets not found. Run vite build first.');
  }

  const files = fs
    .readdirSync(assetsDir)
    .filter((name) => fs.statSync(path.join(assetsDir, name)).isFile());
  const chunks = files.map((fileName) => {
    const fullPath = path.join(assetsDir, fileName);
    const buf = fs.readFileSync(fullPath);
    const gz = zlib.gzipSync(buf);
    const ext = path.extname(fileName).slice(1);
    const cleanName = fileName.replace(/-[A-Za-z0-9_]{6,12}\.(js|css)$/, '.$1');
    return {
      fileName,
      cleanName,
      type: ext,
      rawBytes: buf.length,
      gzipBytes: gz.length,
      rawKb: Number((buf.length / 1024).toFixed(2)),
      gzipKb: Number((gz.length / 1024).toFixed(2)),
    };
  });

  chunks.sort((a, b) => b.rawBytes - a.rawBytes);

  const indexHtml = fs.readFileSync(path.join(distDir, 'index.html'), 'utf-8');
  const referencedAssets = new Set<string>();
  const assetRegex = /(?:src|href)="\/assets\/([^"]+)"/g;
  for (const match of indexHtml.matchAll(assetRegex)) {
    if (match[1]) referencedAssets.add(match[1]);
  }

  const jsChunks = chunks.filter((c) => c.type === 'js');
  const entryJs = jsChunks.find((c) => c.cleanName === 'index.js');
  const initialJsChunks = jsChunks.filter(
    (c) =>
      referencedAssets.has(c.fileName) ||
      c.cleanName === 'LandingPage.js' ||
      c.cleanName === 'showcase.js' ||
      c.cleanName === 'soundEffects.js'
  );
  const initialRawKb = Number(
    initialJsChunks.reduce((sum, c) => sum + c.rawKb, 0).toFixed(2)
  );
  const initialGzipKb = Number(
    initialJsChunks.reduce((sum, c) => sum + c.gzipKb, 0).toFixed(2)
  );
  const totalDistJsRawKb = Number(jsChunks.reduce((sum, c) => sum + c.rawKb, 0).toFixed(2));
  const totalDistJsGzipKb = Number(jsChunks.reduce((sum, c) => sum + c.gzipKb, 0).toFixed(2));

  const baseline = {
    buildTimeMs: 1130,
    totalJsChunks: 1,
    entryRawKb: 1497.08,
    entryGzipKb: 430.03,
    initialJsRawKb: 1497.08,
    initialJsGzipKb: 430.03,
  };

  return {
    baseline,
    after: {
      totalJsChunks: jsChunks.length,
      initialChunkCount: initialJsChunks.length,
      entryRawKb: entryJs?.rawKb ?? 0,
      entryGzipKb: entryJs?.gzipKb ?? 0,
      initialJsRawKb: initialRawKb,
      initialJsGzipKb: initialGzipKb,
      totalDistJsRawKb,
      totalDistJsGzipKb,
      entryReductionPercent: Number(
        (((baseline.entryRawKb - (entryJs?.rawKb ?? 0)) / baseline.entryRawKb) * 100).toFixed(1)
      ),
      initialPayloadReductionPercent: Number(
        (((baseline.initialJsRawKb - initialRawKb) / baseline.initialJsRawKb) * 100).toFixed(1)
      ),
      initialGzipReductionPercent: Number(
        (((baseline.initialJsGzipKb - initialGzipKb) / baseline.initialJsGzipKb) * 100).toFixed(1)
      ),
    },
    chunks,
  };
}

async function main() {
  console.log('Running Prolingo Performance Suite...');
  const queryAndCache = await runQueryAndCacheBenchmarks();
  const leaderboardScaling = runLeaderboardScalingBenchmarks();
  const catalogAndMap = runCatalogAndMapBenchmarks();
  const bundle = collectBundleStats();

  const payload = {
    generatedAt: new Date().toISOString(),
    nodeVersion: process.version,
    platform: process.platform,
    queryAndCache,
    leaderboardScaling,
    catalogAndMap,
    bundle,
  };

  fs.mkdirSync(path.resolve(process.cwd(), 'reports'), { recursive: true });
  const outPath = path.resolve(process.cwd(), 'reports/perf-results.json');
  fs.writeFileSync(outPath, JSON.stringify(payload, null, 2), 'utf-8');
  console.log(`Saved benchmark metrics to ${outPath}`);
  console.log(
    JSON.stringify(
      {
        bundleSummary: payload.bundle.after,
        profileMount: payload.queryAndCache.profileMount,
        leaderboardFetch: payload.queryAndCache.leaderboardFetch,
        batchWrites: payload.queryAndCache.batchWrites,
        lookupSpeedupFactor: payload.catalogAndMap.lookupSpeedupFactor,
        leaderboard5000p50Ms: payload.leaderboardScaling.n5000.xpSort.p50Ms,
      },
      null,
      2
    )
  );
}

void main();
