import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import {
  normalizeSegments,
  slidingWindowScores,
  selectClipRanges,
  toSrt,
  toEdl,
  toFfmpegCommands,
} from '../../../lib/sentiment';

const BodySchema = z.object({
  transcript: z.union([
    z.string().min(1, 'transcript cannot be empty'),
    z
      .array(z.object({ start: z.number().nonnegative(), end: z.number().positive(), text: z.string() }))
      .min(1, 'transcript segments cannot be empty'),
  ]),
  videoDuration: z.number().positive().optional(),
  windowSeconds: z.number().positive().default(8),
  positiveThreshold: z.number().default(1),
  negativeThreshold: z.number().default(-1),
  minimumClipLength: z.number().positive().default(3),
  mergeGapSeconds: z.number().nonnegative().default(1.0),
  focus: z.enum(['both', 'positive', 'negative']).default('both'),
  output: z.enum(['ranges', 'srt', 'edl', 'all']).default('all'),
});

export async function POST(req: NextRequest) {
  try {
    const json = await req.json();
    const body = BodySchema.parse(json);

    const segments = normalizeSegments(body.transcript as any, body.videoDuration);
    if (segments.length === 0) return NextResponse.json({ clips: [], srt: '', edl: '', ffmpegCommands: [], stats: { averageScore: 0, positiveRatio: 0, negativeRatio: 0 } });

    const windows = slidingWindowScores(segments, body.windowSeconds);
    const clips = selectClipRanges(windows, {
      positiveThreshold: body.positiveThreshold,
      negativeThreshold: body.negativeThreshold,
      focus: body.focus,
      minimumClipLength: body.minimumClipLength,
      mergeGapSeconds: body.mergeGapSeconds,
    });

    const srt = body.output === 'ranges' ? '' : toSrt(clips);
    const edl = body.output === 'ranges' ? '' : toEdl(clips);
    const ffmpegCommands = toFfmpegCommands(clips);

    const avg = windows.reduce((a, w) => a + w.score, 0) / Math.max(1, windows.length);
    const pos = windows.filter((w) => w.score >= body.positiveThreshold).length / Math.max(1, windows.length);
    const neg = windows.filter((w) => w.score <= body.negativeThreshold).length / Math.max(1, windows.length);

    return NextResponse.json({ clips, srt, edl, ffmpegCommands, stats: { averageScore: avg, positiveRatio: pos, negativeRatio: neg } });
  } catch (err: any) {
    const message = err?.message || 'Invalid request';
    return new NextResponse(message, { status: 400 });
  }
}
