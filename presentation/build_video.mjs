import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

const ROOT = path.resolve('.');
const PRES_DIR = path.join(ROOT, 'presentation');
const SLIDE_DIR = path.join(PRES_DIR, 'slides');
const AUDIO_DIR = path.join(PRES_DIR, 'audio');
const CLIP_DIR = path.join(PRES_DIR, 'clips');
const OUT_MP4 = path.join(
  PRES_DIR,
  'VitaraRequestPortal_Stakeholder_Presentation.mp4'
);

fs.mkdirSync(AUDIO_DIR, { recursive: true });
fs.mkdirSync(CLIP_DIR, { recursive: true });

const FPS = 30;
const XFADE = 0.65;

const NARRATIONS = [
  // 01 Cover
  'Welcome to the A to Z stakeholder walkthrough of VitaraRequestPortal. Built on dedicated Vitara infrastructure, this portal gives every team one honest, transparent home for every feature request, from initial submission all the way to delivery.',
  // 02 Overview
  'Before this portal, requests lived across scattered chats, spreadsheets, and verbal handoffs with no shared visibility. Now, every request gets a permanent tracked ID, honest timing promises, automatic AI vision alignment, and complete isolation from existing TreeSyt apps.',
  // 03 Prod Auth & Security
  'Production access is strictly protected. Team members sign in with verified vitara dot ag or sommalife dot com Google or work email accounts, complete with self-service password recovery. Confidential restricted requests stay invisible to external tools, chat lookups, and unauthorized watchers.',
  // 04 Onboarding & Tooltips
  'To ensure zero friction from day one, new visitors receive a six-screen role-based interactive tour and a collapsible four-step checklist. Hover or tap tooltips translate every status, timing label, and AI score into clear, jargon-free language.',
  // 05 Requests Cards & Filters
  'Inside the Requests workspace, equal-height pastel cards surface every key detail at a glance. Colleagues can search and filter instantaneously by team, impacted unit, lifecycle status, timing confidence, compliance flags, AI alignment score, or requests they are personally watching.',
  // 06 Charts & Table View
  'Leadership and admins can switch effortlessly between the interactive Request Journey diagram, live status and team health charts, a structured table view, and filtered CSV or four-sheet Excel exports ready for any West African or international team.',
  // 07 Request Details & Deep Links
  'Every request carries a permanent shareable web link that opens straight into its complete record. Users see the problem, four-criterion AI alignment breakdown, unit lead impact confirmations, one-click Watch alerts, and an uneditable change history.',
  // 08 Submit & AI Auto-Draft
  'Submitting a new request takes seconds. Employees can paste a rough note or chat message, let Vitara AI draft the structured title, problem, team, and priority, automatically detect impacted units and compliance guardrails, and receive an instant tracked ID.',
  // 09 Update & Honest Timing Governance
  'Product Admins triage work using three honest timing modes: Not estimated, Provisional estimate, which automatically flags when dates pass unconfirmed, and Committed date. Every status change requires a clear explanation logged permanently for watchers.',
  // 10 Unit Leads & Notifications
  'Whenever a request touches Finance, Logistics, Operations, Business Development, or Engineering, the relevant Unit Leads are alerted immediately. They can confirm impact or flag concerns inline, while watchers receive real-time status evolution alerts.',
  // 11 Built-in AI Chatbot
  'Our built-in Vitara Assistant brings fourteen live portal actions right into chat. Colleagues explain what they need in plain English or French, review an editable AI-scored draft card, create the request, search open items, or launch connected tool checks without leaving the screen.',
  // 12 Vision & Priorities
  'In the Vision workspace, leadership publishes the company Vision statement and quarterly priorities weighted to one hundred percent. Every incoming request is scored directly against these priorities, showing real-time team demand across strategic goals.',
  // 13 Product Hub
  'Product Hub connects day-to-day requests to structured Product Specs, quarterly Roadmaps imported from documents or notes, and a weighted Sprint Decision Framework that automatically ranks Backlog and Planned candidates for committee review.',
  // 14 Field Issues & Storage
  'VitaraRequestPortal also includes a strictly read-only Field Issues hub connected to TreeSyt mobile reports and uploaded screenshots. Teams track fourteen-day trends, severity groups, plain-language service areas, and promote recurring issues straight into Product Requests.',
  // 15 Google Forms & Connected Tools
  'Everything connects seamlessly across Vitara’s existing tools. Submissions from the real TREESYT Feature Request Google Form sync automatically via question-title mapping, alongside Google Chat bots, Google Sheets, Slack, Microsoft Teams, Excel imports, Google Docs, and Monday weekly checks.',
  // 16 Admin & Users
  'Governance is managed cleanly under Admin and Users. Mohammed Yussif serves as protected Primary Super Admin alongside leadership Super Admins Francisca, Benjamin, and Douglas. Admins can pre-assign roles or six granular module permissions before a colleague even signs in once.',
  // 17 French, Themes & Mobile
  'Designed for our West African operations, the portal runs fluently in English and ten regional French locales including Benin, Burkina Faso, Cote d Ivoire, Guinea, Mali, Niger, Senegal, and Togo, with local timezones, semicolon CSV compatibility, three high-contrast green themes, and responsive mobile layouts.',
  // 18 Architecture & Closing
  'VitaraRequestPortal runs across two fully isolated environments: our Staging sandbox with instant dummy test logins and full sample data for UAT, and our verified Production workspace with zero impact on existing TreeSyt apps. Thank you for watching, and we are ready for stakeholder testing and launch.',
];

function run(cmd, args) {
  return execFileSync(cmd, args, { encoding: 'utf8', stdio: 'pipe' });
}

function getDuration(filePath) {
  const out = run('ffprobe', [
    '-v',
    'error',
    '-show_entries',
    'format=duration',
    '-of',
    'default=noprint_wrappers=1:nokey=1',
    filePath,
  ]).trim();
  return parseFloat(out);
}

console.log('1/4 Synthesizing and normalizing 18 executive voiceover tracks...');
const audioFiles = [];
const audioDurations = [];

for (let i = 0; i < NARRATIONS.length; i++) {
  const tag = String(i + 1).padStart(2, '0');
  const aiff = path.join(AUDIO_DIR, `slide_${tag}.aiff`);
  const wav = path.join(AUDIO_DIR, `slide_${tag}.wav`);

  run('say', ['-v', 'Daniel', '-r', '168', '-o', aiff, NARRATIONS[i]]);
  run('ffmpeg', [
    '-y',
    '-i',
    aiff,
    '-af',
    'loudnorm=I=-16:TP=-1.5:LRA=11,adelay=500|500,apad=pad_dur=0.95',
    '-ar',
    '48000',
    '-ac',
    '2',
    '-c:a',
    'pcm_s16le',
    wav,
  ]);
  const dur = getDuration(wav);
  audioFiles.push(wav);
  audioDurations.push(dur);
  console.log(`  Audio ${tag}: ${dur.toFixed(2)}s`);
}

console.log('2/4 Rendering 18 high-DPI 1080p motion slide clips...');
const clipFiles = [];
const clipDurations = [];

for (let i = 0; i < NARRATIONS.length; i++) {
  const tag = String(i + 1).padStart(2, '0');
  const img = path.join(SLIDE_DIR, `slide_${tag}.png`);
  const clip = path.join(CLIP_DIR, `clip_${tag}.mp4`);
  const extraTail = i < NARRATIONS.length - 1 ? XFADE : 0.7;
  const totalFrames = Math.max(
    60,
    Math.round((audioDurations[i] + extraTail) * FPS)
  );

  // Alternate gentle zoom-in and subtle zoom-out after 2x Lanczos upscale for smooth motion
  const zoomExpr =
    i % 2 === 0
      ? `1+0.022*(on/${totalFrames})`
      : `1.022-0.022*(on/${totalFrames})`;

  run('ffmpeg', [
    '-y',
    '-loop',
    '1',
    '-i',
    img,
    '-vf',
    `scale=3840:2160:flags=lanczos,zoompan=z='${zoomExpr}':x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':d=${totalFrames}:s=1920x1080:fps=${FPS},format=yuv420p`,
    '-t',
    (totalFrames / FPS).toFixed(4),
    '-r',
    String(FPS),
    '-c:v',
    'libx264',
    '-preset',
    'veryfast',
    '-crf',
    '14',
    '-pix_fmt',
    'yuv420p',
    clip,
  ]);
  const cDur = getDuration(clip);
  clipFiles.push(clip);
  clipDurations.push(cDur);
  console.log(`  Clip ${tag}: ${cDur.toFixed(2)}s (${totalFrames} frames)`);
}

console.log('3/4 Crossfading slide batches with exact audio-aligned offsets...');
function xfadeGroup(inputs, durations, outFile) {
  const args = ['-y'];
  for (const f of inputs) {
    args.push('-i', f);
  }
  const filters = [];
  let accDur = durations[0];
  let prevLabel = '[0:v]';
  for (let i = 1; i < inputs.length; i++) {
    const offset = Math.max(0, accDur - XFADE).toFixed(4);
    const outLabel = i === inputs.length - 1 ? '[vout]' : `[v${i}]`;
    filters.push(
      `${prevLabel}[${i}:v]xfade=transition=fade:duration=${XFADE}:offset=${offset}${outLabel}`
    );
    accDur = accDur + durations[i] - XFADE;
    prevLabel = outLabel;
  }
  args.push(
    '-filter_complex',
    filters.join(';'),
    '-map',
    '[vout]',
    '-r',
    String(FPS),
    '-c:v',
    'libx264',
    '-preset',
    'veryfast',
    '-crf',
    '14',
    '-pix_fmt',
    'yuv420p',
    outFile
  );
  run('ffmpeg', args);
  return getDuration(outFile);
}

const batch0 = path.join(CLIP_DIR, 'batch_0.mp4');
const batch1 = path.join(CLIP_DIR, 'batch_1.mp4');
const batch2 = path.join(CLIP_DIR, 'batch_2.mp4');
const b0Dur = xfadeGroup(clipFiles.slice(0, 6), clipDurations.slice(0, 6), batch0);
const b1Dur = xfadeGroup(clipFiles.slice(6, 12), clipDurations.slice(6, 12), batch1);
const b2Dur = xfadeGroup(clipFiles.slice(12, 18), clipDurations.slice(12, 18), batch2);

const fullVideoSilent = path.join(CLIP_DIR, 'video_silent.mp4');
const totalVideoDur = xfadeGroup(
  [batch0, batch1, batch2],
  [b0Dur, b1Dur, b2Dur],
  fullVideoSilent
);
console.log(`  Joined silent video: ${totalVideoDur.toFixed(2)}s`);

console.log('4/4 Mixing executive voiceover + subtle warm forest ambient pad...');
const concatVoice = path.join(AUDIO_DIR, 'voice_full.wav');
const concatArgs = ['-y'];
for (const a of audioFiles) {
  concatArgs.push('-i', a);
}
const aInputs = audioFiles.map((_, idx) => `[${idx}:a]`).join('');
concatArgs.push(
  '-filter_complex',
  `${aInputs}concat=n=${audioFiles.length}:v=0:a=1[aout]`,
  '-map',
  '[aout]',
  '-ar',
  '48000',
  '-ac',
  '2',
  '-c:a',
  'pcm_s16le',
  concatVoice
);
run('ffmpeg', concatArgs);

const voiceDur = getDuration(concatVoice);
const padWav = path.join(AUDIO_DIR, 'ambient_pad.wav');
const fadeOutStart = Math.max(0, totalVideoDur - 3.2).toFixed(2);
// Gentle warm Cmaj9 harmonic drone filtered below 520Hz at subtle background level
run('ffmpeg', [
  '-y',
  '-f',
  'lavfi',
  '-i',
  `aevalsrc=0.18*sin(2*PI*130.81*t)+0.14*sin(2*PI*196.00*t)+0.10*sin(2*PI*246.94*t)+0.09*sin(2*PI*293.66*t)+0.06*sin(2*PI*329.63*t):s=48000:d=${totalVideoDur.toFixed(2)}`,
  '-af',
  `lowpass=f=520,volume=-27dB,afade=t=in:st=0:d=2.2,afade=t=out:st=${fadeOutStart}:d=3.0,pan=stereo|c0=c0|c1=c0`,
  '-ar',
  '48000',
  '-c:a',
  'pcm_s16le',
  padWav,
]);

run('ffmpeg', [
  '-y',
  '-i',
  fullVideoSilent,
  '-i',
  concatVoice,
  '-i',
  padWav,
  '-filter_complex',
  `[1:a]apad=whole_dur=${totalVideoDur.toFixed(3)}[vo];[vo][2:a]amix=inputs=2:duration=first:dropout_transition=2:normalize=0[aout]`,
  '-map',
  '0:v',
  '-map',
  '[aout]',
  '-c:v',
  'libx264',
  '-preset',
  'medium',
  '-crf',
  '18',
  '-profile:v',
  'high',
  '-pix_fmt',
  'yuv420p',
  '-r',
  String(FPS),
  '-c:a',
  'aac',
  '-b:a',
  '192k',
  '-ar',
  '48000',
  '-movflags',
  '+faststart',
  OUT_MP4,
]);

const finalDur = getDuration(OUT_MP4);
const sizeMb = (fs.statSync(OUT_MP4).size / 1024 / 1024).toFixed(2);
console.log(
  `\nSUCCESS! Created ${OUT_MP4} (${sizeMb} MB, video=${totalVideoDur.toFixed(2)}s, voice=${voiceDur.toFixed(2)}s, final=${finalDur.toFixed(2)}s)`
);
