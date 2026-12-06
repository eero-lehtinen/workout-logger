import type { SetValues } from "@workout-logger/core";
import { exerciseId, metricId } from "@workout-logger/exercises";
import type { MemoryDb } from "../db/memory.ts";

const MIN = 60_000;
const DAY = 24 * 60 * MIN;

/** Ids a story needs to build its URL. */
export interface FixtureIds {
  routineId?: string | undefined;
  sessionId?: string | undefined;
  /** Session exercise of the running session's bench press. */
  benchId?: string | undefined;
  /** Session exercise substituting the running session's overhead press. */
  substituteId?: string | undefined;
  /** Session exercise of a timed exercise in a running session. */
  plankId?: string | undefined;
  idleSessionId?: string | undefined;
  idleSquatId?: string | undefined;
  /** The latest ended session, a few days ago. */
  pastSessionId?: string | undefined;
}

export type Fixture = (db: MemoryDb) => Promise<FixtureIds>;

type Logged = Record<string, (SetValues | [number, number])[]>;

const toSet = (s: SetValues | [number, number]): SetValues =>
  Array.isArray(s)
    ? { weight_kg: s[0], reps: s[1], duration_s: null, distance_m: null }
    : s;

const seconds = (duration_s: number): SetValues => ({
  weight_kg: null,
  reps: null,
  duration_s,
  distance_m: null,
});

async function createRoutine(db: MemoryDb) {
  const run = async <T>(p: Promise<{ result: T }>) => (await p).result;
  const routineId = await run(db.run("createRoutine", { name: "Upper/Lower" }));
  const upper = await run(db.run("addDay", { routineId, name: "Upper" }));
  const lower = await run(db.run("addDay", { routineId, name: "Lower" }));
  const slot = async (
    dayId: string,
    key: string,
    alternatives: string[] = [],
  ) => {
    const slotId = await run(
      db.run("addSlot", { dayId, exerciseId: exerciseId(key) }),
    );
    for (const alt of alternatives) {
      await db.run("addAlternative", { slotId, exerciseId: exerciseId(alt) });
    }
  };
  await slot(upper, "barbell_bench_press", ["dumbbell_bench_press"]);
  await slot(upper, "barbell_row", ["dumbbell_row", "seated_cable_row"]);
  await slot(upper, "overhead_press");
  await slot(lower, "back_squat", ["leg_press"]);
  await slot(lower, "romanian_deadlift");
  await slot(lower, "lying_leg_curl");
  return { routineId, upper, lower };
}

/**
 * A session at `startedAt` with the given sets, 3 minutes apart. Exercises
 * missing from the day are added. Ends manually unless `running`.
 */
async function session(
  db: MemoryDb,
  options: {
    routineId: string | null;
    dayId: string | null;
    startedAt: number;
    sets: Logged;
    end?: boolean;
  },
) {
  const { result: sessionId } = await db.run(
    "startSession",
    { routineId: options.routineId, dayId: options.dayId },
    options.startedAt,
  );
  const view = await db.client.query("sessionView", { sessionId });
  const ids: Record<string, string> = {};
  let t = options.startedAt;
  for (const [key, sets] of Object.entries(options.sets)) {
    let id = view?.exercises.find((e) => e.exerciseId === exerciseId(key))?.id;
    if (!id) {
      id = (
        await db.run(
          "addSessionExercise",
          { sessionId, exerciseId: exerciseId(key) },
          t,
        )
      ).result;
    }
    ids[key] = id;
    for (const set of sets) {
      t += 3 * MIN;
      await db.run("logSet", { sessionExerciseId: id, values: toSet(set) }, t);
    }
  }
  if (options.end !== false)
    await db.run("endSession", { sessionId }, t + 5 * MIN);
  return { sessionId, ids, lastSetAt: t };
}

export const empty: Fixture = async () => ({});

export const withRoutine: Fixture = async (db) => {
  const { routineId } = await createRoutine(db);
  return { routineId };
};

/** Three weeks of Upper/Lower, ended. Lower was last, so Upper is next. */
export const withHistory: Fixture = async (db) => {
  const { routineId, upper, lower } = await createRoutine(db);
  const now = Date.now();
  const upperDay = (
    daysAgo: number,
    bench: [number, number][],
    row: [number, number][],
  ) =>
    session(db, {
      routineId,
      dayId: upper,
      startedAt: now - daysAgo * DAY,
      sets: {
        barbell_bench_press: bench,
        barbell_row: row,
        overhead_press: [
          [50, 8],
          [50, 7],
          [50, 6],
        ],
      },
    });
  const lowerDay = (daysAgo: number, squat: [number, number][]) =>
    session(db, {
      routineId,
      dayId: lower,
      startedAt: now - daysAgo * DAY,
      sets: {
        back_squat: squat,
        romanian_deadlift: [
          [100, 10],
          [100, 9],
        ],
        lying_leg_curl: [
          [40, 12],
          [40, 11],
        ],
      },
    });
  await upperDay(
    16,
    [
      [95, 8],
      [95, 7],
      [95, 7],
    ],
    [
      [75, 10],
      [75, 9],
    ],
  );
  await lowerDay(14, [
    [120, 6],
    [120, 6],
    [120, 5],
  ]);
  await upperDay(
    11,
    [
      [97.5, 8],
      [97.5, 7],
      [97.5, 6],
    ],
    [
      [77.5, 10],
      [77.5, 9],
    ],
  );
  await lowerDay(9, [
    [122.5, 6],
    [122.5, 6],
    [122.5, 5],
  ]);
  await upperDay(
    5,
    [
      [100, 8],
      [100, 8],
      [100, 6],
    ],
    [
      [77.5, 10],
      [80, 9],
    ],
  );
  const last = await lowerDay(3, [
    [125, 6],
    [125, 5],
    [125, 5],
  ]);
  await db.run("updateSessionNotes", {
    sessionId: last.sessionId,
    notes: "Short on sleep, kept it easy.",
  });
  await db.run("updateSessionExerciseNotes", {
    sessionExerciseId: last.ids.back_squat ?? "",
    notes: "Set 3: knee felt off",
  });
  return { routineId, pastSessionId: last.sessionId };
};

/**
 * History plus ad hoc sessions early on the days of the last two: two
 * sessions on the last Upper day, three on the last Lower day.
 */
export const withBusyDays: Fixture = async (db) => {
  const ids = await withHistory(db);
  for (const [daysAgo, extra] of [
    [5, 1],
    [3, 2],
  ] as const) {
    for (let i = 0; i < extra; i++) {
      const startedAt = new Date(Date.now() - daysAgo * DAY);
      startedAt.setHours(1 + i, 0, 0, 0);
      await session(db, {
        routineId: null,
        dayId: null,
        startedAt: startedAt.getTime(),
        sets: { side_plank: [seconds(60)] },
      });
    }
  }
  return ids;
};

/**
 * History plus ad hoc sessions in earlier months, a different number in
 * each, for the calendar's month picker.
 */
export const withMonths: Fixture = async (db) => {
  const ids = await withHistory(db);
  for (const [monthsAgo, count] of [
    [1, 10],
    [2, 4],
    [3, 12],
    [5, 2],
  ] as const) {
    for (let i = 0; i < count; i++) {
      const startedAt = new Date(Date.now());
      startedAt.setMonth(startedAt.getMonth() - monthsAgo, 1 + 2 * i);
      await session(db, {
        routineId: null,
        dayId: null,
        startedAt: startedAt.getTime(),
        sets: { side_plank: [seconds(60)] },
      });
    }
  }
  return ids;
};

/**
 * History plus an Upper session in progress: bench has a PR and a weight
 * increase logged and a third set to go, rows have set records. The bench
 * slot has a note.
 */
export const running: Fixture = async (db) => {
  const ids = await withHistory(db);
  const { routineId } = ids;
  if (routineId) {
    const detail = await db.client.query("routineDetail", { routineId });
    const benchSlot = detail?.days[0]?.slots[0]?.id;
    if (benchSlot) {
      await db.run("updateSlot", { slotId: benchSlot, note: "heavy, 6–10" });
    }
  }
  const options = await db.client.query("startOptions", undefined);
  const upper = options.routines[0]?.days[0]?.id ?? null;
  const current = await session(db, {
    routineId: routineId ?? null,
    dayId: upper,
    startedAt: Date.now() - 16 * MIN,
    sets: {
      barbell_bench_press: [
        [102.5, 8],
        [102.5, 7],
      ],
      barbell_row: [
        [80, 10],
        [80, 10],
      ],
    },
    end: false,
  });
  return {
    ...ids,
    sessionId: current.sessionId,
    benchId: current.ids.barbell_bench_press,
  };
};

/**
 * Bench press only: a strong session, a weak one, and one that beats the weak
 * one but not the strong one, so it has no set records. In the running
 * session, set 2 beats every earlier set 2 without being a PR.
 */
export const setRecordHistory: Fixture = async (db) => {
  const now = Date.now();
  const bench = (daysAgo: number, sets: [number, number][]) =>
    session(db, {
      routineId: null,
      dayId: null,
      startedAt: now - daysAgo * DAY,
      sets: { barbell_bench_press: sets },
    });
  await bench(16, [
    [100, 8],
    [95, 8],
    [90, 8],
  ]);
  await bench(9, [
    [100, 6],
    [92.5, 6],
    [85, 6],
  ]);
  await bench(2, [
    [100, 7],
    [95, 7],
    [90, 7],
  ]);
  const current = await session(db, {
    routineId: null,
    dayId: null,
    startedAt: now - 16 * MIN,
    sets: {
      barbell_bench_press: [
        [100, 8],
        [97.5, 8],
      ],
    },
    end: false,
  });
  return {
    sessionId: current.sessionId,
    benchId: current.ids.barbell_bench_press,
  };
};

/**
 * History with a record reset 4 days ago, and two lighter bench sessions
 * after it. The second has a PR and a set record in the new era; against
 * all history it would have no markers.
 */
export const afterRecordReset: Fixture = async (db) => {
  const ids = await withHistory(db);
  const now = Date.now();
  const bench = (daysAgo: number, sets: [number, number][]) =>
    session(db, {
      routineId: null,
      dayId: null,
      startedAt: now - daysAgo * DAY,
      sets: { barbell_bench_press: sets },
    });
  await bench(2, [
    [90, 8],
    [90, 8],
  ]);
  await bench(1, [
    [92.5, 8],
    [92.5, 7],
  ]);
  await db.run("addRecordReset", { date: isoDaysAgo(4) });
  await db.run("addRecordReset", { date: isoDaysAgo(60) });
  return ids;
};

/**
 * A year of body weight nearly every morning, a waist every other week, an
 * upper arm on both sides monthly, and a calf measured only on the right.
 * The values follow formulas, so every run draws the same charts.
 */
export const withMeasurements: Fixture = async (db) => {
  const now = Date.now();
  const wobble = (i: number, size: number) => {
    const hash = Math.sin(i * 12.9898) * 43758.5453;
    return Math.round((hash - Math.floor(hash) - 0.5) * 2 * size * 10) / 10;
  };
  await db.store.write(async (w) => {
    const add = (
      key: string,
      daysAgo: number,
      value: number,
      side: "left" | "right" | null = null,
    ) =>
      w.insert("measurement", {
        metric_id: metricId(key),
        measured_at: now - daysAgo * DAY - 5 * 60 * MIN,
        value,
        source: "manual",
        note: "",
        side,
      });
    for (let d = 364; d >= 0; d--) {
      if (d % 9 === 4) continue;
      await add("body_weight", d, 78 + (d / 364) * 4 + wobble(d, 0.6));
    }
    for (let d = 350; d >= 0; d -= 14) {
      await add("waist", d, 84 + (d / 350) * 5 + wobble(d, 0.4));
    }
    for (let d = 330; d >= 0; d -= 30) {
      await add("upper_arm", d, 36.5 - (d / 330) * 1.5, "left");
      await add("upper_arm", d, 37 - (d / 330) * 1.5, "right");
    }
    for (const d of [200, 100, 0]) {
      await add("calf", d, 38 + (200 - d) / 200, "right");
    }
  });
  return {};
};

/** `withMeasurements` next to three weeks of training. */
export const withMeasurementsAndHistory: Fixture = async (db) => {
  await withMeasurements(db);
  return withHistory(db);
};

/**
 * `withMeasurements`, a bench press session every ten days of the year, and
 * two chart views: "Cut" with three series of three units and densities,
 * and "Arms".
 */
export const withChartViews: Fixture = async (db) => {
  await withMeasurements(db);
  const now = Date.now();
  for (let d = 360; d >= 0; d -= 10) {
    const weight = 80 + Math.round(((360 - d) / 360) * 8) * 2.5;
    await session(db, {
      routineId: null,
      dayId: null,
      startedAt: now - d * DAY - 3 * 60 * MIN,
      sets: {
        barbell_bench_press: [
          [weight, 6],
          [weight, 5],
        ],
      },
    });
  }
  const bench = exerciseId("barbell_bench_press");
  await db.run("createChartView", {
    name: "Cut",
    series: [
      {
        kind: "metric",
        metricId: metricId("body_weight"),
        side: null,
        smoothing: 7,
      },
      { kind: "metric", metricId: metricId("waist"), side: null, smoothing: 0 },
      {
        kind: "exercise",
        exerciseId: bench,
        metric: "best_e1rm",
        smoothing: 0,
      },
    ],
  });
  await db.run("createChartView", {
    name: "Arms",
    series: [
      {
        kind: "metric",
        metricId: metricId("upper_arm"),
        side: "left",
        smoothing: 0,
      },
      {
        kind: "metric",
        metricId: metricId("upper_arm"),
        side: "right",
        smoothing: 0,
      },
    ],
  });
  return {};
};

function isoDaysAgo(days: number): string {
  return Temporal.Now.plainDateISO().subtract({ days }).toString();
}

/** `running` with dumbbell presses in place of the overhead press. */
export const substituted: Fixture = async (db) => {
  const ids = await running(db);
  const view = await db.client.query("sessionView", {
    sessionId: ids.sessionId ?? "",
  });
  const press = view?.exercises.find(
    (e) => e.exerciseId === exerciseId("overhead_press"),
  );
  const { result: substituteId } = await db.run("substituteExercise", {
    sessionExerciseId: press?.id ?? "",
    exerciseId: exerciseId("dumbbell_shoulder_press"),
  });
  return { ...ids, substituteId };
};

/** A session left open whose last set is 40 minutes old: it has idled out. */
export const idleEnded: Fixture = async (db) => {
  const ids = await withHistory(db);
  const idle = await session(db, {
    routineId: null,
    dayId: null,
    startedAt: Date.now() - 52 * MIN,
    sets: {
      back_squat: [
        [125, 6],
        [125, 6],
      ],
    },
    end: false,
  });
  return {
    ...ids,
    idleSessionId: idle.sessionId,
    idleSquatId: idle.ids.back_squat,
  };
};

/** A timed exercise: side planks last week and one set today. */
export const timed: Fixture = async (db) => {
  const now = Date.now();
  await session(db, {
    routineId: null,
    dayId: null,
    startedAt: now - 7 * DAY,
    sets: { side_plank: [seconds(40), seconds(45)] },
  });
  const today = await session(db, {
    routineId: null,
    dayId: null,
    startedAt: now - 6 * MIN,
    sets: { side_plank: [seconds(50)] },
    end: false,
  });
  return { sessionId: today.sessionId, plankId: today.ids.side_plank };
};

export const inPounds: Fixture = async (db) => {
  const ids = await running(db);
  await db.run("setSetting", { key: "weight_unit", value: "lb" });
  return ids;
};

export const timersOff: Fixture = async (db) => {
  const ids = await running(db);
  await db.run("setSetting", { key: "rest_timer_enabled", value: false });
  await db.run("setSetting", { key: "session_timer_shown", value: false });
  return ids;
};

/** Two custom exercises the user has archived. */
export const withArchived: Fixture = async (db) => {
  const muscles = await db.client.query("muscles", undefined);
  const chest = muscles.find((m) => m.name === "Chest")?.id ?? "";
  for (const name of ["Old Gym Cable Fly", "Old Gym Pec Deck"]) {
    const { result: exerciseId } = await db.run("createExercise", {
      name,
      type: "weight_reps",
      defaultRestS: null,
      weightIncrementKg: null,
      notes: "",
      muscles: { [chest]: 1 },
    });
    await db.run("updateExercise", { exerciseId, archived: true });
  }
  return {};
};
