import Sentiment from 'sentiment';

export type TranscriptSegment = { start: number; end: number; text: string };
export type ClipRange = { start: number; end: number; score: number; label: string };

const sentiment = new Sentiment();

export function analyzeTextScore(text: string): number {
  const { score } = sentiment.analyze(text);
  return score;
}

export function normalizeSegments(
  transcript: string | TranscriptSegment[],
  videoDuration?: number
): TranscriptSegment[] {
  if (Array.isArray(transcript)) return transcript.slice().sort((a, b) => a.start - b.start);
  const text = String(transcript);
  const sentences = text
    .split(/(?<=[.!?])\s+/)
    .map((s) => s.trim())
    .filter(Boolean);
  const total = Math.max(sentences.length, 1);
  const duration = Math.max(videoDuration ?? total * 4, total * 2);
  const per = duration / total;
  return sentences.map((s, i) => ({ start: i * per, end: (i + 1) * per, text: s }));
}

export function scoreSegments(segments: TranscriptSegment[]): { time: number; score: number }[] {
  return segments.map((seg) => ({ time: (seg.start + seg.end) / 2, score: analyzeTextScore(seg.text) }));
}

export function slidingWindowScores(
  segments: TranscriptSegment[],
  windowSeconds: number
): { start: number; end: number; score: number }[] {
  const scored = segments.map((s) => ({ ...s, score: analyzeTextScore(s.text) }));
  const result: { start: number; end: number; score: number }[] = [];
  let i = 0;
  for (let t = segments[0]?.start ?? 0; t <= (segments.at(-1)?.end ?? 0); t += Math.max(windowSeconds / 4, 0.5)) {
    const wStart = t;
    const wEnd = t + windowSeconds;
    let total = 0;
    let weight = 0;
    while (i > 0 && scored[i - 1].end > wStart) i--;
    for (let j = 0; j < scored.length; j++) {
      const seg = scored[j];
      if (seg.end < wStart) continue;
      if (seg.start > wEnd) break;
      const overlap = Math.max(0, Math.min(seg.end, wEnd) - Math.max(seg.start, wStart));
      if (overlap <= 0) continue;
      total += seg.score * overlap;
      weight += overlap;
    }
    const avg = weight > 0 ? total / weight : 0;
    result.push({ start: wStart, end: wEnd, score: avg });
  }
  return result;
}

export function selectClipRanges(
  windows: { start: number; end: number; score: number }[],
  options: {
    positiveThreshold: number;
    negativeThreshold: number;
    focus: 'both' | 'positive' | 'negative';
    minimumClipLength: number;
    mergeGapSeconds: number;
  }
): ClipRange[] {
  const ranges: ClipRange[] = [];
  let current: ClipRange | null = null;
  const pick = (w: { start: number; end: number; score: number }): 'pos' | 'neg' | null => {
    if ((options.focus === 'both' || options.focus === 'positive') && w.score >= options.positiveThreshold) return 'pos';
    if ((options.focus === 'both' || options.focus === 'negative') && w.score <= options.negativeThreshold) return 'neg';
    return null;
  };
  for (const w of windows) {
    const label = pick(w);
    if (!label) {
      if (current && w.start - current.end > options.mergeGapSeconds) {
        if (current.end - current.start >= options.minimumClipLength) ranges.push(current);
        current = null;
      } else if (current) {
        current.end = w.end;
      }
      continue;
    }
    if (!current) {
      current = { start: w.start, end: w.end, score: w.score, label: label === 'pos' ? 'positive' : 'negative' };
    } else {
      if ((label === 'pos' && current.label === 'positive') || (label === 'neg' && current.label === 'negative')) {
        current.end = w.end;
        current.score = (current.score + w.score) / 2;
      } else {
        if (current.end - current.start >= options.minimumClipLength) ranges.push(current);
        current = { start: w.start, end: w.end, score: w.score, label: label === 'pos' ? 'positive' : 'negative' };
      }
    }
  }
  if (current && current.end - current.start >= options.minimumClipLength) ranges.push(current);

  // final merge pass for small gaps
  const merged: ClipRange[] = [];
  for (const r of ranges) {
    const last = merged.at(-1);
    if (last && r.label === last.label && r.start - last.end <= options.mergeGapSeconds) {
      last.end = r.end;
      last.score = (last.score + r.score) / 2;
    } else {
      merged.push({ ...r });
    }
  }
  return merged;
}

export function formatTime(seconds: number): string {
  const s = Math.max(0, seconds);
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = Math.floor(s % 60);
  const ms = Math.floor((s - Math.floor(s)) * 1000);
  const pad = (n: number, l = 2) => n.toString().padStart(l, '0');
  return `${pad(h)}:${pad(m)}:${pad(sec)},${pad(ms, 3)}`;
}

export function toSrt(clips: ClipRange[]): string {
  return clips
    .map((c, i) => {
      const start = formatTime(c.start);
      const end = formatTime(c.end);
      const label = c.label === 'positive' ? 'Positive' : 'Negative';
      return `${i + 1}\n${start} --> ${end}\n${label} (score ${c.score.toFixed(2)})\n`;
    })
    .join('\n');
}

export function toEdl(clips: ClipRange[]): string {
  // Simple EDL-like CSV for portability: index,start,end,label,score
  const header = 'index,start,end,label,score';
  const rows = clips.map((c, i) => `${i + 1},${c.start.toFixed(3)},${c.end.toFixed(3)},${c.label},${c.score.toFixed(3)}`);
  return [header, ...rows].join('\n');
}

export function toFfmpegCommands(
  clips: ClipRange[],
  inputPathVar = "${videoPath}",
  outputDirVar = "${outputDir}"
): string[] {
  // Generate independent clip extraction commands
  return clips.map((c, i) => {
    const ss = c.start.toFixed(3);
    const t = (c.end - c.start).toFixed(3);
    const label = c.label;
    return `ffmpeg -y -i \"${inputPathVar}\" -ss ${ss} -t ${t} -c copy \"${outputDirVar}/clip_${String(i + 1).padStart(2, '0')}_${label}.mp4\"`;
  });
}
