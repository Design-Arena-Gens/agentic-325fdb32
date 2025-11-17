"use client";

import { useState } from 'react';

type Clip = { start: number; end: number; score: number; label: string };

type ApiResponse = {
  clips: Clip[];
  srt: string;
  edl: string;
  ffmpegCommands: string[];
  stats: { averageScore: number; positiveRatio: number; negativeRatio: number };
};

const sampleTranscript = [
  { start: 0, end: 5, text: 'I love how this product saves me time and stress.' },
  { start: 5, end: 12, text: 'However, the setup process was frustrating and confusing at first.' },
  { start: 12, end: 18, text: 'Once configured, the experience became smooth and delightful.' },
  { start: 18, end: 26, text: 'There are still a few annoying bugs that need fixing.' },
  { start: 26, end: 34, text: 'Overall, I am very happy and would recommend it.' },
];

export default function Home() {
  const [loading, setLoading] = useState(false);
  const [response, setResponse] = useState<ApiResponse | null>(null);
  const [focus, setFocus] = useState<'both' | 'positive' | 'negative'>('both');

  async function run() {
    setLoading(true);
    setResponse(null);
    try {
      const res = await fetch('/api/sentiment-cuts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          transcript: sampleTranscript,
          windowSeconds: 10,
          positiveThreshold: 1,
          negativeThreshold: -1,
          minimumClipLength: 3,
          mergeGapSeconds: 1.5,
          focus,
          output: 'all',
        }),
      });
      if (!res.ok) throw new Error(await res.text());
      const json = (await res.json()) as ApiResponse;
      setResponse(json);
    } catch (err: any) {
      alert(err?.message || 'Request failed');
    } finally {
      setLoading(false);
    }
  }

  return (
    <div>
      <h1>Sentiment Video Cutter for n8n</h1>
      <p>Post a transcript to <code>/api/sentiment-cuts</code> and get recommended clip ranges, SRT, EDL, and FFmpeg commands you can execute inside n8n.</p>

      <div style={{ display: 'flex', gap: 12, alignItems: 'center', marginTop: 12 }}>
        <label>
          Focus:
          <select value={focus} onChange={(e) => setFocus(e.target.value as any)} style={{ marginLeft: 8 }}>
            <option value="both">both</option>
            <option value="positive">positive</option>
            <option value="negative">negative</option>
          </select>
        </label>
        <button onClick={run} disabled={loading} style={{ padding: '8px 14px' }}>
          {loading ? 'Analyzing?' : 'Run sample'}
        </button>
      </div>

      <section style={{ marginTop: 24 }}>
        <h3>Sample transcript input</h3>
        <pre style={{ background: '#f6f8fa', padding: 12, borderRadius: 8, overflow: 'auto' }}>{JSON.stringify(sampleTranscript, null, 2)}</pre>
      </section>

      {response && (
        <section style={{ marginTop: 24 }}>
          <h3>Results</h3>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
            <div>
              <h4>Clips</h4>
              <pre style={{ background: '#f6f8fa', padding: 12, borderRadius: 8, overflow: 'auto' }}>{JSON.stringify(response.clips, null, 2)}</pre>
              <h4>FFmpeg commands</h4>
              <pre style={{ background: '#f6f8fa', padding: 12, borderRadius: 8, overflow: 'auto' }}>{response.ffmpegCommands.join('\n')}</pre>
            </div>
            <div>
              <h4>SRT</h4>
              <pre style={{ background: '#f6f8fa', padding: 12, borderRadius: 8, overflow: 'auto', whiteSpace: 'pre-wrap' }}>{response.srt}</pre>
              <h4>EDL</h4>
              <pre style={{ background: '#f6f8fa', padding: 12, borderRadius: 8, overflow: 'auto', whiteSpace: 'pre-wrap' }}>{response.edl}</pre>
            </div>
          </div>
        </section>
      )}

      <section style={{ marginTop: 24 }}>
        <h3>Using with n8n</h3>
        <ol>
          <li>Import the workflow at <code>n8n-workflows/sentiment_video_cutter.json</code> into n8n.</li>
          <li>Set the base URL to this deployment: <code>https://agentic-325fdb32.vercel.app</code>.</li>
          <li>Send a POST body with <code>transcript</code> (array of segments or plain text) and optional parameters.</li>
          <li>Use the returned <code>ffmpegCommands</code> inside an Execute Command node (with FFmpeg installed on your worker).</li>
        </ol>
      </section>
    </div>
  );
}
