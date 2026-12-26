export function buildTimeline(project) {
  const scenes = project.scenes || [];
  let t = 0;
  const entries = scenes.map((scene, index) => {
    const start = t;
    const duration = Number(scene.durationSec) || 0;
    const end = t + duration;
    t = end;
    return { index, scene, start, end, duration };
  });
  return { entries, total: t };
}

export function sceneAtTime(timeline, timeSec) {
  const t = Math.max(0, Math.min(timeSec, timeline.total - 0.0001));
  for (const entry of timeline.entries) {
    if (t >= entry.start && t < entry.end) {
      const local = entry.duration > 0 ? (t - entry.start) / entry.duration : 0;
      return { ...entry, local, global: t };
    }
  }
  const last = timeline.entries[timeline.entries.length - 1];
  if (!last) return null;
  return { ...last, local: 1, global: timeline.total };
}

export function formatTime(sec) {
  const s = Math.max(0, Math.floor(sec));
  const m = Math.floor(s / 60);
  const r = s % 60;
  return `${String(m).padStart(2, "0")}:${String(r).padStart(2, "0")}`;
}
