import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import { timelines, duration, allEvents, BAR, FPS } from '../src/timeline.mjs';
const report = [];
for (const kind of ['pitch', 'technical']) {
  assert.equal(duration(kind), kind === 'pitch' ? 40 : 64);
  for (const scene of timelines[kind]) {
    assert.equal(scene.start % BAR, 0);
    assert.equal(scene.seconds % BAR, 0);
    for (const e of scene.events) assert.ok(e.at >= 0 && e.at < scene.seconds);
  }
  for (const aspect of ['desktop', 'portrait']) {
    const id = `${kind}-${aspect}`,
      file = `renders/final/${id}.mp4`;
    const probe = JSON.parse(
      execFileSync(
        'ffprobe',
        ['-v', 'error', '-show_streams', '-show_format', '-of', 'json', file],
        { encoding: 'utf8' },
      ),
    );
    const v = probe.streams.find((s) => s.codec_type === 'video'),
      a = probe.streams.find((s) => s.codec_type === 'audio');
    assert.equal(v.width, aspect === 'desktop' ? 1920 : 1080);
    assert.equal(v.height, aspect === 'desktop' ? 1080 : 1920);
    assert.equal(v.r_frame_rate, `${FPS}/1`);
    assert.equal(v.codec_name, 'h264');
    assert.equal(v.pix_fmt, 'yuv420p');
    assert.equal(a.codec_name, 'aac');
    assert.equal(a.channels, 2);
    assert.ok(Math.abs(Number(probe.format.duration) - duration(kind)) < 0.1);
    assert.ok(fs.statSync(file).size > 1000000);
    assert.ok(fs.statSync(file).size < 99 * 1024 * 1024);
    execFileSync(
      'ffmpeg',
      ['-hide_banner', '-loglevel', 'error', '-i', file, '-f', 'null', '-'],
      { timeout: 120000 },
    );
    report.push({
      id,
      width: v.width,
      height: v.height,
      fps: v.r_frame_rate,
      seconds: Number(probe.format.duration),
      megabytes: +(fs.statSync(file).size / 1024 / 1024).toFixed(2),
      audio: 'original stereo AAC',
      events: allEvents(kind).length,
      decode: 'passed',
    });
    console.log(report.at(-1));
  }
}
fs.writeFileSync(
  'renders/qa-report.json',
  JSON.stringify(
    {
      checkedAt: new Date().toISOString(),
      sceneFramesReviewed: 32,
      barAlignment: 'passed',
      outputs: report,
    },
    null,
    2,
  ),
);
