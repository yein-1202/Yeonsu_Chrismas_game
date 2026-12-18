const canvas = document.getElementById('gameCanvas');
const ctx = canvas.getContext('2d');
let width = window.innerWidth;
let height = window.innerHeight;
let dpr = Math.min(window.devicePixelRatio || 1, 2);
let currentMode = 'rhythm'; // 'rhythm' | 'slingshot'
let screenShake = 0;

// 파티클 & 팝업 텍스트
let particles = [];
let popTexts = [];
let snowflakes = [];
let stars = [];
let windLines = [];

function initEnvironment() {
  stars = Array.from({ length: 70 }, () => ({
    x: Math.random(),
    y: Math.random() * 0.55,
    r: Math.random() * 1.8 + 0.6,
    phase: Math.random() * Math.PI * 2
  }));
  snowflakes = Array.from({ length: 85 }, () => ({
    x: Math.random() * width,
    y: Math.random() * height,
    r: Math.random() * 2.5 + 1.2,
    speed: Math.random() * 45 + 35,
    drift: Math.random() * 20 - 10
  }));
  windLines = Array.from({ length: 16 }, () => ({
    x: Math.random() * width,
    y: Math.random() * height * 0.72,
    len: Math.random() * 70 + 45,
    alpha: Math.random() * 0.35 + 0.15
  }));
}

function resize() {
  const rect = canvas.parentElement.getBoundingClientRect();
  width = Math.max(320, rect.width);
  height = Math.max(320, rect.height);
  dpr = Math.min(window.devicePixelRatio || 1, 2);
  canvas.width = width * dpr;
  canvas.height = height * dpr;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  if (rhythmGame) rhythmGame.onResize();
  if (slingshotGame) slingshotGame.onResize();
}

function spawnParticles(x, y, color, count = 18, speed = 180) {
  for (let i = 0; i < count; i++) {
    const ang = Math.random() * Math.PI * 2;
    const sp = Math.random() * speed + 40;
    particles.push({
      x, y,
      vx: Math.cos(ang) * sp,
      vy: Math.sin(ang) * sp - 40,
      life: 1,
      decay: Math.random() * 1.2 + 0.9,
      r: Math.random() * 4 + 2,
      color
    });
  }
}

function addPopText(x, y, text, color = '#fde047', size = 28) {
  popTexts.push({ x, y, text, color, size, life: 1, vy: -70 });
}

function showStageUpBanner(title, desc) {
  const el = document.getElementById('stage-banner');
  document.getElementById('stage-banner-title').textContent = title;
  document.getElementById('stage-banner-desc').textContent = desc;
  el.classList.remove('hidden', 'animate-stage-banner');
  void el.offsetWidth;
  el.classList.add('animate-stage-banner');
  setTimeout(() => el.classList.add('hidden'), 2250);
}

/*************************************************************************
 * 2. Web Audio API 합성 사운드 엔진 (외부 음원 파일 없음)
 *************************************************************************/
const NOTE_FREQS = {
  C4: 261.63, D4: 293.66, E4: 329.63, F4: 349.23, G4: 392.00, A4: 440.00, B4: 493.88,
  C5: 523.25, D5: 587.33, E5: 659.25, F5: 698.46, G5: 783.99
};

// 실제 징글벨 멜로디 (음, 박자 길이)
const JINGLE_BELLS_NOTES = [
  ['E5', 1], ['E5', 1], ['E5', 2],
  ['E5', 1], ['E5', 1], ['E5', 2],
  ['E5', 1], ['G5', 1], ['C5', 1.5], ['D5', 0.5], ['E5', 4],
  ['F5', 1], ['F5', 1], ['F5', 1.5], ['F5', 0.5],
  ['F5', 1], ['E5', 1], ['E5', 1], ['E5', 0.5], ['E5', 0.5],
  ['E5', 1], ['D5', 1], ['D5', 1], ['E5', 1], ['D5', 2], ['G5', 2],
  ['E5', 1], ['E5', 1], ['E5', 2],
  ['E5', 1], ['E5', 1], ['E5', 2],
  ['E5', 1], ['G5', 1], ['C5', 1.5], ['D5', 0.5], ['E5', 4],
  ['F5', 1], ['F5', 1], ['F5', 1.5], ['F5', 0.5],
  ['F5', 1], ['E5', 1], ['E5', 1], ['E5', 0.5], ['E5', 0.5],
  ['G5', 1], ['G5', 1], ['F5', 1], ['D5', 1], ['C5', 4]
];

class SoundEngine {
  constructor() {
    this.ctx = null;
  }
  ensure() {
    if (!this.ctx) {
      this.ctx = new (window.AudioContext || window.webkitAudioContext)();
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume();
    }
  }
  playJingleNote(note, duration, at) {
    this.ensure();
    const freq = NOTE_FREQS[note];
    if (!freq) return;
    const now = at ?? this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(freq, now);
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.exponentialRampToValueAtTime(0.16, now + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.001, now + Math.max(0.12, duration * 0.92));
    osc.connect(gain);
    gain.connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + duration);
  }
  // 스테이지가 올라갈수록 악기가 풍성해지는 레이어드 반주
  playLayeredBeat(beatInt, stageIdx, beatDur) {
    this.ensure();
    const now = this.ctx.currentTime;
    const b = beatInt % 4;

    // Stage 1 이상: 기본 메트로놈 / 부드러운 벨
    if (b === 0) {
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(110, now);
      osc.frequency.exponentialRampToValueAtTime(55, now + 0.12);
      g.gain.setValueAtTime(0.14, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.15);
      osc.connect(g); g.connect(this.ctx.destination);
      osc.start(now); osc.stop(now + 0.16);
    }

    // Stage 2 이상: 베이스 라인 + 썰매 방울(하이햇 느낌)
    if (stageIdx >= 1) {
      const bassFreqs = [130.81, 164.81, 196.00, 164.81];
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(bassFreqs[b], now);
      g.gain.setValueAtTime(0.09, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + beatDur * 0.8);
      osc.connect(g); g.connect(this.ctx.destination);
      osc.start(now); osc.stop(now + beatDur * 0.85);

      // 썰매방울
      this.playSleighBell(now, 0.045);
    }

    // Stage 3: 드럼 킥/스네어 + 화음 코드
    if (stageIdx >= 2) {
      if (b === 1 || b === 3) {
        this.playSleighBell(now, 0.09);
      }
      if (b === 0) {
        [261.63, 329.63, 392.00].forEach(f => {
          const o = this.ctx.createOscillator();
          const g = this.ctx.createGain();
          o.type = 'sine';
          o.frequency.setValueAtTime(f, now);
          g.gain.setValueAtTime(0.04, now);
          g.gain.exponentialRampToValueAtTime(0.001, now + beatDur * 1.5);
          o.connect(g); g.connect(this.ctx.destination);
          o.start(now); o.stop(now + beatDur * 1.6);
        });
      }
    }
  }
  playSleighBell(now, vol = 0.06) {
    const bufferSize = this.ctx.sampleRate * 0.06;
    const buffer = this.ctx.createBuffer(1, bufferSize, this.ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < bufferSize; i++) data[i] = Math.random() * 2 - 1;
    const noise = this.ctx.createBufferSource();
    noise.buffer = buffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'highpass';
    filter.frequency.value = 5200;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(vol, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.06);
    noise.connect(filter); filter.connect(g); g.connect(this.ctx.destination);
    noise.start(now);
  }
  // 리듬 모드용: 지정한 시각(at)에 울리는 악기들
  tone(type, freq, at, dur, vol, endFreq) {
    const o = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    o.type = type;
    o.frequency.setValueAtTime(freq, at);
    if (endFreq) o.frequency.exponentialRampToValueAtTime(endFreq, at + dur);
    g.gain.setValueAtTime(vol, at);
    g.gain.exponentialRampToValueAtTime(0.001, at + dur);
    o.connect(g); g.connect(this.ctx.destination);
    o.start(at); o.stop(at + dur + 0.02);
  }
  // 딸랑! (누르는 종소리)
  playChime(freq, at) {
    this.tone('sine', freq * 2, at, 0.22, 0.13);
    this.tone('sine', freq * 3, at, 0.12, 0.05);
    this.playSleighBell(at, 0.11);
  }
  // 푸슉 (연기 굴뚝: 누르지 않기)
  playPuff(at) {
    this.tone('sawtooth', 110, at, 0.2, 0.07, 60);
  }
  playHit(isPerfect = true) {
    this.ensure();
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(isPerfect ? 660 : 520, now);
    osc.frequency.exponentialRampToValueAtTime(isPerfect ? 1046 : 740, now + 0.14);
    g.gain.setValueAtTime(0.18, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
    osc.connect(g); g.connect(this.ctx.destination);
    osc.start(now); osc.stop(now + 0.17);
  }
  playMiss() {
    this.ensure();
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(170, now);
    osc.frequency.exponentialRampToValueAtTime(95, now + 0.22);
    g.gain.setValueAtTime(0.12, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.24);
    osc.connect(g); g.connect(this.ctx.destination);
    osc.start(now); osc.stop(now + 0.25);
  }
  playThrow() {
    this.ensure();
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(220, now);
    osc.frequency.exponentialRampToValueAtTime(480, now + 0.12);
    g.gain.setValueAtTime(0.14, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.14);
    osc.connect(g); g.connect(this.ctx.destination);
    osc.start(now); osc.stop(now + 0.15);
  }
  playStageUpFanfare() {
    this.ensure();
    const notes = ['C5', 'E5', 'G5', 'C5', 'G5'];
    notes.forEach((n, i) => {
      setTimeout(() => this.playJingleNote(n, 0.22), i * 110);
    });
  }
}
const sound = new SoundEngine();

/*************************************************************************
 * 3. 공통 그래픽 렌더링 (밤하늘, 눈, 바람 줄기, 산타 썰매, 집)
 *************************************************************************/
function drawNightBackground(time, wind = 0, scrollOffset = 0, showWindLines = false) {
  const grad = ctx.createLinearGradient(0, 0, 0, height);
  grad.addColorStop(0, '#090e24');
  grad.addColorStop(0.65, '#172554');
  grad.addColorStop(1, '#1e3a5f');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, width, height);

  // 보름달
  const moonX = width * 0.82;
  const moonY = height * 0.18;
  const moonGrad = ctx.createRadialGradient(moonX, moonY, 8, moonX, moonY, 68);
  moonGrad.addColorStop(0, 'rgba(254, 249, 195, 0.95)');
  moonGrad.addColorStop(0.4, 'rgba(254, 240, 138, 0.35)');
  moonGrad.addColorStop(1, 'rgba(254, 240, 138, 0)');
  ctx.fillStyle = moonGrad;
  ctx.beginPath();
  ctx.arc(moonX, moonY, 68, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#fef9c3';
  ctx.beginPath();
  ctx.arc(moonX, moonY, 32, 0, Math.PI * 2);
  ctx.fill();

  // 별
  stars.forEach(s => {
    const twinkle = 0.5 + 0.5 * Math.sin(time * 2.5 + s.phase);
    ctx.fillStyle = `rgba(255, 255, 240, ${0.35 + twinkle * 0.65})`;
    ctx.beginPath();
    ctx.arc(s.x * width, s.y * height, s.r, 0, Math.PI * 2);
    ctx.fill();
  });

  // 원경 산맥 (패럴랙스)
  ctx.fillStyle = '#0f172a';
  ctx.beginPath();
  ctx.moveTo(0, height);
  const step = 120;
  const off = (scrollOffset * 0.25) % step;
  for (let x = -step; x <= width + step; x += step) {
    ctx.lineTo(x - off, height * 0.72 + Math.sin(x * 0.01) * 35);
  }
  ctx.lineTo(width, height);
  ctx.closePath();
  ctx.fill();

  // 바람 줄기 (베테랑 모드에서만 표시)
  if (showWindLines && Math.abs(wind) > 0.2) {
    ctx.strokeStyle = 'rgba(224, 242, 254, 0.35)';
    ctx.lineWidth = 2;
    ctx.lineCap = 'round';
    windLines.forEach(wl => {
      wl.x += wind * 120 * 0.016;
      if (wl.x > width + wl.len) wl.x = -wl.len;
      if (wl.x < -wl.len) wl.x = width + wl.len;
      ctx.globalAlpha = wl.alpha * Math.min(1, Math.abs(wind) / 4);
      ctx.beginPath();
      ctx.moveTo(wl.x, wl.y);
      ctx.lineTo(wl.x + (wind > 0 ? wl.len : -wl.len), wl.y);
      ctx.stroke();
    });
    ctx.globalAlpha = 1;
  }

  // 눈발
  ctx.fillStyle = 'rgba(255, 255, 255, 0.85)';
  snowflakes.forEach(f => {
    f.y += f.speed * 0.016;
    f.x += (f.drift + wind * 28) * 0.016;
    if (f.y > height) { f.y = -6; f.x = Math.random() * width; }
    if (f.x > width + 10) f.x = -10;
    if (f.x < -10) f.x = width + 10;
    ctx.beginPath();
    ctx.arc(f.x, f.y, f.r, 0, Math.PI * 2);
    ctx.fill();
  });
}

function drawSantaSleigh(x, y, scale = 1, tilt = 0, time = 0) {
  ctx.save();
  const bob = Math.sin(time * 6) * 5;
  ctx.translate(x, y + bob);
  ctx.rotate(tilt);
  ctx.scale(scale, scale);

  // 썰매 레일
  ctx.strokeStyle = '#fbbf24';
  ctx.lineWidth = 5;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(-45, 22);
  ctx.lineTo(35, 22);
  ctx.quadraticCurveTo(50, 22, 52, 8);
  ctx.stroke();

  // 썰매 본체
  ctx.fillStyle = '#dc2626';
  ctx.beginPath();
  ctx.roundRect(-38, -8, 72, 26, 10);
  ctx.fill();
  ctx.strokeStyle = '#fbbf24';
  ctx.lineWidth = 2.5;
  ctx.stroke();

  // 선물 보따리
  ctx.fillStyle = '#15803d';
  ctx.beginPath();
  ctx.arc(-20, -14, 15, 0, Math.PI * 2);
  ctx.fill();

  // 산타 몸 & 모자
  ctx.fillStyle = '#ef4444';
  ctx.beginPath();
  ctx.arc(8, -12, 13, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#fde68a';
  ctx.beginPath();
  ctx.arc(10, -26, 9, 0, Math.PI * 2);
  ctx.fill();
  // 수염
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.arc(12, -21, 7, 0, Math.PI);
  ctx.fill();
  // 모자
  ctx.fillStyle = '#dc2626';
  ctx.beginPath();
  ctx.moveTo(1, -30);
  ctx.lineTo(19, -30);
  ctx.lineTo(6, -45);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#fff';
  ctx.beginPath();
  ctx.arc(5, -45, 3.5, 0, Math.PI * 2);
  ctx.fill();

  // 루돌프 고삐
  ctx.strokeStyle = '#fbbf24';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(34, 0);
  ctx.lineTo(72, -4);
  ctx.stroke();

  // 루돌프
  ctx.fillStyle = '#92400e';
  ctx.beginPath();
  ctx.roundRect(68, -12, 34, 18, 8);
  ctx.fill();
  ctx.beginPath();
  ctx.arc(102, -16, 9, 0, Math.PI * 2);
  ctx.fill();
  // 빨간 코
  ctx.fillStyle = '#ef4444';
  ctx.beginPath();
  ctx.arc(111, -15, 3.5, 0, Math.PI * 2);
  ctx.fill();

  ctx.restore();
}

function drawHouse(x, groundY, w, h, roofColor, type = 'normal', time = 0) {
  const y = groundY - h;
  // 집 본체
  ctx.fillStyle = type === 'golden' ? '#fef3c7' : '#e2e8f0';
  ctx.beginPath();
  ctx.roundRect(x - w / 2, y, w, h, 4);
  ctx.fill();

  // 창문 (따뜻한 불빛)
  ctx.fillStyle = '#fbbf24';
  if (w < 70) {
    ctx.fillRect(x - 10, y + h - 42, 20, 22);
  } else {
    ctx.fillRect(x - w / 2 + 12, y + h - 42, 20, 22);
    ctx.fillRect(x + w / 2 - 32, y + h - 42, 20, 22);
  }

  // 지붕
  ctx.fillStyle = roofColor;
  ctx.beginPath();
  ctx.moveTo(x - w / 2 - 12, y + 4);
  ctx.lineTo(x, y - 34);
  ctx.lineTo(x + w / 2 + 12, y + 4);
  ctx.closePath();
  ctx.fill();

  // 지붕 위 눈
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 6;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(x - w / 2 - 8, y + 2);
  ctx.lineTo(x, y - 32);
  ctx.lineTo(x + w / 2 + 8, y + 2);
  ctx.stroke();

  // 굴뚝
  const chW = 32;
  const chH = 30;
  const chX = x - chW / 2;
  const chY = y - 52;
  ctx.fillStyle = type === 'golden' ? '#f59e0b' : (type === 'smoke' ? '#334155' : '#991b1b');
  ctx.fillRect(chX, chY, chW, chH);
  ctx.fillStyle = type === 'golden' ? '#fde68a' : '#f8fafc';
  ctx.fillRect(chX - 4, chY - 6, chW + 8, 8);

  // 연기 굴뚝 연출
  if (type === 'smoke') {
    ctx.fillStyle = 'rgba(148, 163, 184, 0.75)';
    for (let i = 0; i < 3; i++) {
      const sy = chY - 18 - ((time * 40 + i * 18) % 50);
      const sx = x + Math.sin(time * 4 + i) * 8;
      ctx.beginPath();
      ctx.arc(sx, sy, 8 + i * 3, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  return { cx: x, cy: chY };
}

function drawGiftBox(x, y, size, color = '#ef4444', ribbon = '#fde047', rot = 0) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(rot);
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.roundRect(-size / 2, -size / 2, size, size, 5);
  ctx.fill();
  ctx.fillStyle = ribbon;
  ctx.fillRect(-size / 2, -3, size, 6);
  ctx.fillRect(-3, -size / 2, 6, size);
  ctx.restore();
}

/*************************************************************************
 * 4. 모드 1: 징글벨 굴뚝 리듬
 *    - 오디오 시계 하나를 기준으로, 소리와 굴뚝을 "마디 단위"로 함께 만든다.
 *    - 모든 굴뚝은 실제로 들리는 음(멜로디 / 딸랑 / 푸슉)과 같은 시각에 도착한다.
 *    - 스테이지 전환은 항상 마디 경계 + 1마디 카운트인 뒤 곡 처음부터.
 *************************************************************************/
const RHYTHM_STAGES = [
  { stage: 1, name: 'STAGE 1', desc: '쉬움 · "빰-빰-빰-" 박자에 맞춰 투하!', bars: 8, bpm: 100, scrollBase: 255, good: 0.18 },
  { stage: 2, name: 'STAGE 2', desc: '"징글벨~" 뒤에 🔔딸랑! 까지 배달!', bars: 16, bpm: 108, scrollBase: 310, good: 0.18 },
  { stage: 3, name: 'STAGE 3', desc: '피날레 · 🔔딸랑은 투하, 💨푸슉은 참기!', bars: 16, bpm: 134, scrollBase: 380, good: 0.135 },
  { stage: 4, name: 'STAGE 4', desc: '👹 지옥 · 점선 없음! 산타를 보고 맞추세요', bars: 16, bpm: 138, scrollBase: 380, good: 0.125, smoke: 0.09 }
];
// 카운트인까지 포함한 연주 시간(초). 4단계는 선택 도전이라 따로 계산
const stageSec = st => (st.bars + 1) * 4 * 60 / st.bpm;
const MAIN_STAGES = 3;
const RHYTHM_TOTAL_SEC = RHYTHM_STAGES.slice(0, MAIN_STAGES).reduce((sum, st) => sum + stageSec(st), 0);

// 멜로디를 4박자 마디로 나누기: SONG_BARS[마디] = [{ pos, note, dur }]
const SONG_BARS = [];
JINGLE_BELLS_NOTES.reduce((beat, [note, dur]) => {
  (SONG_BARS[Math.floor(beat / 4)] ||= []).push({ pos: beat % 4, note, dur });
  return beat + dur;
}, 0);

const CHORDS = {
  C: { bass: [130.81, 196.00], notes: [261.63, 329.63, 392.00] },
  D: { bass: [146.83, 220.00], notes: [293.66, 369.99, 440.00] },
  F: { bass: [174.61, 261.63], notes: [349.23, 440.00, 523.25] },
  G: { bass: [196.00, 146.83], notes: [392.00, 493.88, 587.33] }
};
const BAR_CHORDS = 'CCCCFCDGCCCCFCGC';

// 마디 번호(0~15)별 추가 박자 위치
const BELLS_2 = { 0: [3, 3.5], 1: [3, 3.5], 3: [2, 2.5, 3], 7: [3, 3.5], 8: [3, 3.5], 9: [3, 3.5], 11: [2, 2.5, 3], 15: [2, 2.5, 3] };
const BELLS_3 = { 0: [3, 3.5], 2: [3], 3: [1, 1.5, 3.5], 4: [3], 6: [2.5, 3.5], 7: [3, 3.5], 8: [3, 3.5], 10: [3], 11: [1, 1.5, 3.5], 12: [3], 14: [2.5, 3.5], 15: [2, 2.5, 3] };
const SMOKE_3 = { 1: [3], 3: [2.5], 7: [1], 9: [3], 11: [2.5], 15: [1] };

// 4단계: 엇박 + 음 바로 옆에 붙는 연기 함정
const BELLS_4 = { 0: [3, 3.5], 1: [3.5], 2: [0.5], 3: [1.5, 2, 3.5], 4: [0.5, 3], 5: [0.5], 6: [2.5, 3.5], 7: [0.5, 3, 3.5],
                  8: [3], 9: [3], 10: [0.5], 11: [0.5, 2, 2.5], 12: [0.5, 3], 13: [0.5], 14: [0.5, 1.5, 2.5, 3.5], 15: [2, 2.5, 3, 3.5] };
const SMOKE_4 = { 0: [2.5], 1: [3], 2: [3], 3: [1, 2.5], 5: [1.5], 6: [0.5], 7: [1.5],
                  8: [3.5], 9: [0.5], 10: [3], 11: [1.5, 3.5], 13: [2.5], 15: [1] };

const PERFECT_SEC = 0.09;
const SMOKE_SEC = 0.12;

class RhythmGame {
  constructor() {
    this.running = false;
    this.stageIdx = 0;
    this.dropLineX = 220;
    this.santaY = 140;
    this.groundY = 500;
    this.houses = [];
    this.fallingGifts = [];
    this.sounds = []; // 예약 대기 중인 소리 { t, play }
    this.cues = [];   // 화면 연출 { t, run }
    this.score = 0;
    this.combo = 0;
    this.maxCombo = 0;
    this.stageDelivered = 0;
    this.lives = 3;
    this.beatPulse = 0;
    this.scroll = 0;
    this.onResize();
  }
  onResize() {
    this.dropLineX = Math.max(110, Math.min(260, width * 0.24));
    this.santaY = Math.max(115, height * 0.22);
    this.groundY = height - 88;
  }
  speedScale() {
    return Math.min(1.22, Math.max(0.7, width / 1000));
  }
  // 지금 귀에 들리고 있는 시각 (출력 지연 보정)
  now() {
    const c = sound.ctx;
    return c.currentTime - Math.min(0.25, c.outputLatency || c.baseLatency || 0);
  }
  start() {
    sound.ensure();
    this.running = true;
    this.score = 0;
    this.combo = 0;
    this.maxCombo = 0;
    this.lives = 3;
    this.stageIdx = 0;
    this.stageDelivered = 0;
    this.houses = [];
    this.fallingGifts = [];
    this.sounds = [];
    this.cues = [];
    this.houseId = 0;
    this.genStage = 0;       // 지금 만들고 있는 스테이지
    this.endTime = null;     // 마지막 마디가 끝나는 시각
    this.songBar = 0;
    this.nextBarTime = sound.ctx.currentTime + 0.15;
    this.finishTime = this.nextBarTime + RHYTHM_TOTAL_SEC;
    this.addCountIn(0);

    document.getElementById('overlay-rhythm-start').classList.add('hidden');
    document.getElementById('overlay-result').classList.add('hidden');
    document.getElementById('rhythm-action-bar').classList.remove('hidden');
    this.updateHUD();
  }
  // 1마디 "하나-둘-셋-넷" 후 새 스테이지 시작
  addCountIn(idx) {
    const st = RHYTHM_STAGES[idx];
    const beat = 60 / st.bpm;
    const t0 = this.nextBarTime;
    ['C5', 'E5', 'G5', 'G5'].forEach((note, i) => {
      const t = t0 + i * beat;
      this.sounds.push({ t, play: at => { sound.playJingleNote(note, beat * 0.6, at); sound.playSleighBell(at, 0.08); } });
      this.cues.push({ t, run: () => { this.beatPulse = 1; } });
    });
    this.cues.push({ t: t0, run: () => {
      this.stageIdx = idx;
      this.stageDelivered = 0;
      showStageUpBanner(st.name, st.desc);
      this.updateHUD();
    } });
    this.nextBarTime += beat * 4;
  }
  addHouse(t, type, st) {
    // 4단계의 연기 집은 옆집을 가리지 않게 작게
    const small = type === 'bell' || (type === 'smoke' && st.stage === 4);
    const id = this.houseId++;
    const roofColor = { golden: '#b45309', smoke: '#334155', bell: '#047857' }[type] || (id % 2 ? '#7f1d1d' : '#1e3a8a');
    this.houses.push({
      id, t, type, roofColor,
      w: small ? 54 : 84,
      h: small ? 82 : 92 + (id % 3) * 18,
      base: st.scrollBase, good: type === 'smoke' ? (st.smoke || SMOKE_SEC) : st.good, judged: false, done: false, x: width + 200
    });
  }
  // 한 마디 분량의 소리와 굴뚝을 동시에 생성
  addBar() {
    const idx = this.genStage;
    const st = RHYTHM_STAGES[idx];
    const beat = 60 / st.bpm;
    const t0 = this.nextBarTime;
    const barNo = this.songBar % SONG_BARS.length;
    const chord = CHORDS[BAR_CHORDS[barNo]];
    const at = pos => t0 + pos * beat;

    // 반주
    for (let b = 0; b < 4; b++) {
      this.sounds.push({ t: at(b), play: t => {
        if (b === 0 || (idx >= 2 && b === 2)) sound.tone('sine', 110, t, 0.15, 0.16, 55);
        if (idx >= 1) {
          sound.tone('triangle', chord.bass[b % 2], t, beat * 0.8, 0.09);
          sound.playSleighBell(t, idx >= 2 && b % 2 ? 0.08 : 0.04);
        }
        if (idx >= 2 && b === 0) chord.notes.forEach(f => sound.tone('sine', f, t, beat * 1.5, 0.035));
      } });
      this.cues.push({ t: at(b), run: () => { this.beatPulse = 1; } });
    }

    // 멜로디 + 멜로디 굴뚝 (1스테이지는 8분음표 굴뚝 생략)
    for (const n of SONG_BARS[barNo]) {
      this.sounds.push({ t: at(n.pos), play: t => sound.playJingleNote(n.note, n.dur * beat, t) });
      if (idx > 0 || n.dur >= 1) this.addHouse(at(n.pos), n.dur >= 2 ? 'golden' : 'normal', st);
    }

    // 딸랑(투하) / 푸슉(참기)
    const bells = [null, BELLS_2, BELLS_3, BELLS_4][idx]?.[barNo];
    (bells || []).forEach((pos, i) => {
      this.sounds.push({ t: at(pos), play: t => sound.playChime(chord.notes[i % 3], t) });
      this.addHouse(at(pos), 'bell', st);
    });
    ([null, null, SMOKE_3, SMOKE_4][idx]?.[barNo] || []).forEach(pos => {
      this.sounds.push({ t: at(pos), play: t => sound.playPuff(t) });
      this.addHouse(at(pos), 'smoke', st);
    });

    this.nextBarTime += beat * 4;
    this.songBar++;
  }
  fillAhead() {
    // 화면 오른쪽에서 나타나기 전에 미리 만들어 둠
    const speed = RHYTHM_STAGES[this.genStage].scrollBase * this.speedScale();
    const lead = (width - this.dropLineX + 100) / speed;
    while (this.endTime === null && this.nextBarTime < sound.ctx.currentTime + lead) {
      this.addBar();
      if (this.songBar < RHYTHM_STAGES[this.genStage].bars) continue;
      if (this.genStage < MAIN_STAGES - 1) {
        this.genStage++;
        this.songBar = 0;
        this.addCountIn(this.genStage);
      } else {
        this.endTime = this.nextBarTime;
      }
    }
  }
  dropGift() {
    if (!this.running) return;
    sound.ensure();
    const now = this.now();
    let target = null;
    let best = Infinity;
    for (const h of this.houses) {
      if (h.judged) continue;
      const d = Math.abs(h.t - now);
      if (d <= h.good && d < best) { best = d; target = h; }
    }
    if (!target) {
      this.dropStray();
      sound.playThrow();
      return;
    }
    target.judged = true;
    if (target.type === 'smoke') {
      this.dropStray();
      this.loseLife('앗! 연기!', '#94a3b8');
      return;
    }
    const isPerfect = best <= PERFECT_SEC;
    const bonus = target.type === 'golden' ? 2 : 1;
    this.score += (isPerfect ? 150 : 100) * bonus + this.combo * 10;
    this.combo++;
    this.maxCombo = Math.max(this.maxCombo, this.combo);
    this.stageDelivered++;
    sound.playHit(isPerfect);
    target.gift = { age: 0, landed: false, perfect: isPerfect, x: this.dropLineX, y: this.santaY + 24 };
    addPopText(this.dropLineX, this.groundY - target.h - 80, isPerfect ? 'PERFECT!' : 'GOOD!', isPerfect ? '#fde047' : '#6ee7b7', isPerfect ? 30 : 24);
    this.updateHUD();
  }
  // 빗나간 선물: 아래에 있는 지붕(없으면 눈밭)에 떨어졌다가 사라짐
  dropStray() {
    this.fallingGifts.push({ x: this.dropLineX, y: this.santaY + 24, vy: 580, rot: 0, on: null, dx: 0, fade: 1 });
  }
  surfaceAt(x) {
    for (const h of this.houses) {
      const dx = Math.abs(x - h.x);
      const half = h.w / 2 + 12;
      if (dx < half) return { house: h, y: this.groundY - h.h + 4 - 38 * (1 - dx / half) - 11 };
    }
    return { house: null, y: this.groundY - 11 };
  }
  // 굴뚝 뚜껑 위에 얹히는 높이
  chimneyTopY(h) {
    return this.groundY - h.h - 58 - 10;
  }
  loseLife(text, color) {
    this.combo = 0;
    this.lives--;
    screenShake = 9;
    sound.playMiss();
    addPopText(this.dropLineX, this.groundY - 170, text, color, 27);
    this.updateHUD();
    if (this.lives <= 0) this.finish();
  }
  update(dt) {
    if (!this.running) return;
    this.fillAhead();

    const audioNow = sound.ctx.currentTime;
    this.sounds = this.sounds.filter(s => {
      if (s.t > audioNow + 0.15) return true;
      if (s.t > audioNow - 0.1) s.play(Math.max(s.t, audioNow));
      return false;
    });

    const now = this.now();
    this.beatPulse = Math.max(0, this.beatPulse - dt * 4);
    this.cues = this.cues.filter(c => {
      if (c.t > now) return true;
      c.run();
      return false;
    });

    this.scroll += dt * RHYTHM_STAGES[this.stageIdx].scrollBase * 0.4;
    for (const h of this.houses) {
      h.x = this.dropLineX + (h.t - now) * h.base * this.speedScale();
      const gift = h.gift;
      if (gift && !gift.landed) {
        gift.age += dt;
        if (gift.age >= 0.16) {
          gift.landed = true;
          spawnParticles(h.x, this.chimneyTopY(h), gift.perfect ? '#fde047' : '#34d399', gift.perfect ? 24 : 14);
        }
      }
      if (!h.judged && now - h.t > h.good) {
        h.judged = true;
        if (h.type !== 'smoke') this.loseLife('MISS', '#f87171');
        if (!this.running) return;
      }
    }
    this.houses = this.houses.filter(h => h.x > -160);
    this.updateProgress();
    if (this.endTime !== null && now > this.endTime + 0.3) {
      if (this.stageIdx === MAIN_STAGES - 1) this.offerStage4();
      else this.finish(true);
      return;
    }
    for (const g of this.fallingGifts) {
      if (g.on) { // 착지 후에는 집과 함께 이동하며 흐려짐
        g.x = g.on.house ? g.on.house.x + g.dx : g.x - g.on.speed * dt;
        g.fade -= dt * 2;
        continue;
      }
      g.y += g.vy * dt;
      g.rot += dt * 6;
      const surface = this.surfaceAt(g.x);
      if (g.y >= surface.y) {
        g.y = surface.y;
        g.dx = surface.house ? g.x - surface.house.x : 0;
        g.on = { house: surface.house, speed: RHYTHM_STAGES[this.stageIdx].scrollBase * this.speedScale() };
      }
    }
    this.fallingGifts = this.fallingGifts.filter(g => g.fade > 0);
  }
  updateHUD() {
    const st = RHYTHM_STAGES[this.stageIdx];
    document.getElementById('rhythm-score').textContent = this.score;
    document.getElementById('rhythm-combo').textContent = this.combo;
    document.getElementById('rhythm-lives').textContent = '❤️'.repeat(Math.max(0, this.lives)) || '💔';
    document.getElementById('rhythm-stage-badge').textContent = st.name;
    this.updateProgress();
  }
  updateProgress() {
    const left = Math.max(0, Math.min(RHYTHM_TOTAL_SEC, this.finishTime - this.now()));
    const sec = Math.ceil(left);
    const text = `완주까지 ${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`;
    const el = document.getElementById('rhythm-progress');
    if (el.textContent !== text) el.textContent = text;
  }
  offerStage4() {
    this.running = false;
    this.sounds = [];
    this.cues = [];
    document.getElementById('rhythm-action-bar').classList.add('hidden');
    document.getElementById('stage4-score').textContent = this.score;
    document.getElementById('overlay-stage4').classList.remove('hidden');
    // 연타하던 손에 버튼이 바로 눌리지 않도록 잠깐 잠금
    const buttons = document.querySelectorAll('#overlay-stage4 button');
    buttons.forEach(b => b.disabled = true);
    setTimeout(() => buttons.forEach(b => b.disabled = false), 900);
    sound.playStageUpFanfare();
  }
  startStage4() {
    sound.ensure();
    document.getElementById('overlay-stage4').classList.add('hidden');
    document.getElementById('rhythm-action-bar').classList.remove('hidden');
    this.running = true;
    this.lives = 3;
    this.houses = [];
    this.fallingGifts = [];
    this.stageIdx = this.genStage = MAIN_STAGES;
    this.stageDelivered = 0;
    this.songBar = 0;
    this.endTime = null;
    this.nextBarTime = sound.ctx.currentTime + 0.15;
    this.finishTime = this.nextBarTime + stageSec(RHYTHM_STAGES[MAIN_STAGES]);
    this.addCountIn(MAIN_STAGES);
    this.updateHUD();
  }
  endAfterStage3() {
    document.getElementById('overlay-stage4').classList.add('hidden');
    this.finish(true);
  }
  finish(cleared = false) {
    this.running = false;
    this.sounds = [];
    this.cues = [];
    document.getElementById('rhythm-action-bar').classList.add('hidden');
    const hell = this.stageIdx === MAIN_STAGES;
    document.getElementById('result-emoji').textContent = cleared ? (hell ? '👑' : '🎄') : '💔';
    document.getElementById('result-title').textContent = cleared
      ? (hell ? '전설의 산타! 4단계 완주' : '완주 성공! 메리 크리스마스')
      : (hell ? '4단계 도전 실패! 3단계는 완주' : '하트 소진! 다시 도전');
    document.getElementById('result-score').textContent = this.score;
    document.getElementById('result-sub-label').textContent = '최대 콤보';
    document.getElementById('result-sub-val').textContent = this.maxCombo;
    document.getElementById('overlay-result').classList.remove('hidden');
  }
  draw(time) {
    drawNightBackground(time, 0, this.scroll, false);
    // 눈밭
    ctx.fillStyle = '#f1f5f9';
    ctx.fillRect(0, this.groundY, width, height - this.groundY);

    // 황금 판정선 (4단계에서는 숨김)
    if (this.stageIdx < MAIN_STAGES) {
    ctx.save();
    ctx.strokeStyle = `rgba(253, 224, 71, ${0.45 + this.beatPulse * 0.5})`;
    ctx.lineWidth = 4 + this.beatPulse * 4;
    ctx.setLineDash([12, 10]);
    ctx.beginPath();
    ctx.moveTo(this.dropLineX, this.santaY + 20);
    ctx.lineTo(this.dropLineX, this.groundY);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.restore();
    }

    // 집과 굴뚝
    for (const h of this.houses) {
      if (h.x > width + 100) continue;
      drawHouse(h.x, this.groundY, h.w, h.h, h.roofColor, h.type, time);
      if (h.type === 'bell' && !h.gift) {
        ctx.font = '22px sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText('🔔', h.x, this.groundY - h.h - 60);
      }
    }
    // 배달한 선물: 산타 → 굴뚝 위 착지 (집과 함께 이동). 집보다 나중에 그려 가려지지 않게 함
    for (const h of this.houses) {
      const gift = h.gift;
      if (!gift) continue;
      const k = Math.min(1, gift.age / 0.16);
      const x = gift.x + (h.x - gift.x) * k;
      const y = gift.y + (this.chimneyTopY(h) - gift.y) * k * k;
      drawGiftBox(x, y, 22, '#ef4444', '#fde047', (1 - k) * 2);
    }
    // 빗나간 선물
    for (const g of this.fallingGifts) {
      ctx.globalAlpha = Math.max(0, Math.min(1, g.fade));
      drawGiftBox(g.x, g.y, 22, '#ef4444', '#fde047', g.on ? 0.3 : g.rot);
      ctx.globalAlpha = 1;
    }
    // 산타 썰매
    drawSantaSleigh(this.dropLineX - 28, this.santaY, 0.85, 0, time);
  }
}

/*************************************************************************
 * 5. 모드 2: 산타의 선물 던지기 (신입=바람 없음 / 베테랑=바람 적용+1.5배)
 *************************************************************************/
const GIFT_TYPES = {
  heavy: { key: 'heavy', name: '빨간 선물', color: '#ef4444', ribbon: '#fde047', mass: 1.0, windFactor: 0, mult: 1.0 },
  light: { key: 'light', name: '초록 선물', color: '#10b981', ribbon: '#fecaca', mass: 0.9, windFactor: 1.0, mult: 1.5 }
};

class SlingshotGame {
  constructor() {
    this.running = false;
    this.score = 0;
    this.streak = 0;
    this.bestStreak = 0;
    this.timeLeft = 60;
    this.wind = 1.5;
    this.gravity = 760;
    this.anchorX = 160;
    this.anchorY = 240;
    this.groundY = 500;
    this.dragging = false;
    this.dragX = 0;
    this.dragY = 0;
    this.maxPull = 130;
    this.activeGift = null;
    this.selectedGiftKey = 'heavy';
    this.house = null;
    this.feverMode = false;
    this.bgmTime = 0;
    this.bgmBeatDur = 60 / 112;
    this.bgmNoteIdx = 0;
    this.bgmNextBeat = 0;
    this.bgmLastBeatInt = -1;
    this.onResize();
  }
  onResize() {
    this.anchorX = Math.max(95, Math.min(220, width * 0.18));
    this.anchorY = Math.max(150, height * 0.34);
    this.groundY = height - 76;
    if (this.house) this.house.y = this.groundY;
  }
  start(giftKey = 'heavy') {
    sound.ensure();
    this.selectedGiftKey = giftKey;
    this.running = true;
    this.score = 0;
    this.streak = 0;
    this.bestStreak = 0;
    this.timeLeft = 60;
    this.activeGift = null;
    this.dragging = false;
    this.feverMode = false;
    this.bgmTime = 0;
    this.bgmBeatDur = 60 / 112;
    this.bgmNoteIdx = 0;
    this.bgmNextBeat = 0;
    this.bgmLastBeatInt = -1;
    this.randomizeWind();
    this.spawnHouse();

    document.getElementById('overlay-slingshot-start').classList.add('hidden');
    document.getElementById('overlay-result').classList.add('hidden');
    const windBadge = document.getElementById('wind-badge-container');
    if (windBadge) windBadge.classList.toggle('hidden', this.selectedGiftKey === 'heavy');
    this.updateHUD();
  }
  randomizeWind() {
    this.wind = Math.round((Math.random() * 8 - 4) * 10) / 10;
    if (Math.abs(this.wind) < 0.8) this.wind = this.wind >= 0 ? 1.5 : -1.5;
  }
  spawnHouse() {
    const minX = Math.max(this.anchorX + 210, width * 0.45);
    const maxX = Math.max(minX + 60, width - 100);
    const baseX = minX + Math.random() * (maxX - minX);
    this.house = {
      x: baseX,
      baseX,
      moveDir: Math.random() > 0.5 ? 1 : -1,
      moveSpeed: 75 + Math.random() * 55,
      moveRange: 85,
      w: 96,
      h: 95 + Math.random() * 55,
      roofColor: Math.random() > 0.5 ? '#991b1b' : '#1e3a8a'
    };
  }
  onPointerDown(x, y) {
    if (!this.running || this.activeGift) return;
    const dist = Math.hypot(x - this.anchorX, y - this.anchorY);
    if (dist < 110) {
      this.dragging = true;
      this.dragX = x;
      this.dragY = y;
    }
  }
  onPointerMove(x, y) {
    if (!this.dragging) return;
    const dx = x - this.anchorX;
    const dy = y - this.anchorY;
    const dist = Math.hypot(dx, dy);
    if (dist > this.maxPull) {
      this.dragX = this.anchorX + (dx / dist) * this.maxPull;
      this.dragY = this.anchorY + (dy / dist) * this.maxPull;
    } else {
      this.dragX = x;
      this.dragY = y;
    }
  }
  onPointerUp() {
    if (!this.dragging) return;
    this.dragging = false;
    const pullX = this.anchorX - this.dragX;
    const pullY = this.anchorY - this.dragY;
    if (Math.hypot(pullX, pullY) < 18) return;
    const giftType = GIFT_TYPES[this.selectedGiftKey];
    const powerScale = 9.2 / Math.sqrt(giftType.mass);
    this.activeGift = {
      x: this.anchorX,
      y: this.anchorY,
      vx: pullX * powerScale,
      vy: pullY * powerScale,
      rot: 0,
      type: giftType
    };
    sound.playThrow();
  }
  update(dt) {
    if (!this.running) return;
    this.bgmTime += dt / this.bgmBeatDur; // 박자 단위로 누적 (템포가 바뀌어도 건너뛰지 않음)
    const bgmBeat = this.bgmTime;
    const bgmBeatInt = Math.floor(bgmBeat);
    if (bgmBeatInt > this.bgmLastBeatInt) {
      this.bgmLastBeatInt = bgmBeatInt;
      sound.playLayeredBeat(bgmBeatInt, this.feverMode ? 2 : 1, this.bgmBeatDur);
    }
    if (bgmBeat >= this.bgmNextBeat) {
      const [note, dur] = JINGLE_BELLS_NOTES[this.bgmNoteIdx % JINGLE_BELLS_NOTES.length];
      sound.playJingleNote(note, dur * this.bgmBeatDur);
      this.bgmNextBeat += dur;
      this.bgmNoteIdx++;
    }

    this.timeLeft -= dt;
    // 20초대(남은 시간 29초 이하) 변곡점: 피버 타임 발동!
    if (!this.feverMode && this.timeLeft <= 29) {
      this.feverMode = true;
      this.bgmBeatDur = 60 / 128;
      sound.playStageUpFanfare();
      showStageUpBanner('🔥 FEVER TIME!', '점수 2배 · 움직이는 굴뚝 등장!');
    }
    if (this.feverMode && this.house) {
      this.house.x += this.house.moveDir * this.house.moveSpeed * dt;
      const minBound = Math.max(this.anchorX + 185, width * 0.36);
      const maxBound = width - 90;
      if (this.house.x < minBound || this.house.x < this.house.baseX - this.house.moveRange) {
        this.house.moveDir = 1;
      } else if (this.house.x > maxBound || this.house.x > this.house.baseX + this.house.moveRange) {
        this.house.moveDir = -1;
      }
    }

    if (this.timeLeft <= 0) {
      this.timeLeft = 0;
      this.finish();
      return;
    }

    if (this.activeGift) {
      const g = this.activeGift;
      const windAccel = this.wind * 46 * g.type.windFactor;
      g.vx += windAccel * dt;
      g.vy += this.gravity * dt;
      g.x += g.vx * dt;
      g.y += g.vy * dt;
      g.rot += dt * 7;

      if (this.house) {
        const chY = this.groundY - this.house.h - 52;
        const dx = Math.abs(g.x - this.house.x);
        const dy = Math.abs(g.y - chY);
        if (dx < 34 && dy < 28) {
          const feverMult = this.feverMode ? 2 : 1;
          const pts = Math.round((150 + this.streak * 30) * g.type.mult * feverMult);
          this.score += pts;
          this.streak++;
          this.bestStreak = Math.max(this.bestStreak, this.streak);
          screenShake = (g.type.key === 'light' || this.feverMode) ? 12 : 7;
          sound.playHit(true);
          spawnParticles(this.house.x, chY, this.feverMode ? '#fb923c' : (g.type.key === 'light' ? '#34d399' : '#fde047'), this.feverMode ? 36 : 30, 260);
          addPopText(this.house.x, chY - 36, this.feverMode ? `FEVER! +${pts}` : (this.streak >= 2 ? `HO HO! +${pts}` : `NICE! +${pts}`), this.feverMode ? '#fb923c' : '#fde047', 30);
          this.activeGift = null;
          this.randomizeWind();
          this.spawnHouse();
          this.updateHUD();
          return;
        }
      }
      if (g.y > this.groundY || g.x > width + 80 || g.x < -80) {
        this.streak = 0;
        sound.playMiss();
        addPopText(Math.min(width - 60, Math.max(60, g.x)), this.groundY - 40, '아깝다!', '#f87171', 26);
        this.activeGift = null;
        this.updateHUD();
      }
    }
    this.updateHUD();
  }
  updateHUD() {
    document.getElementById('sling-score').textContent = this.score;
    document.getElementById('sling-streak').textContent = this.streak;
    document.getElementById('sling-time').textContent = Math.ceil(this.timeLeft) + 's';
    const arrow = document.getElementById('wind-badge-arrow');
    const text = document.getElementById('wind-badge-text');
    if (arrow && text) {
      arrow.textContent = this.wind >= 0 ? '➔' : '⬅';
      text.textContent = `${Math.abs(this.wind).toFixed(1)} m/s`;
    }
  }
  finish() {
    this.running = false;
    document.getElementById('result-emoji').textContent = '🎁';
    document.getElementById('result-title').textContent = '타임 업! 배달 완료';
    document.getElementById('result-score').textContent = this.score;
    document.getElementById('result-sub-label').textContent = '최대 연속 골인';
    document.getElementById('result-sub-val').textContent = this.bestStreak;
    document.getElementById('overlay-result').classList.remove('hidden');
  }
  drawWindsock(time) {
    const px = this.anchorX + 65;
    const py = 95;
    ctx.save();
    ctx.strokeStyle = '#cbd5e1';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(px, py);
    ctx.lineTo(px, py + 48);
    ctx.stroke();

    const dir = this.wind >= 0 ? 1 : -1;
    const len = 24 + Math.abs(this.wind) * 9;
    const wave = Math.sin(time * (8 + Math.abs(this.wind) * 2)) * 4;
    ctx.fillStyle = '#ef4444';
    ctx.beginPath();
    ctx.moveTo(px, py);
    ctx.lineTo(px + dir * len, py + 6 + wave);
    ctx.lineTo(px + dir * len, py + 16 + wave);
    ctx.lineTo(px, py + 18);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }
  draw(time) {
    const isEasyMode = this.selectedGiftKey === 'heavy';
    drawNightBackground(time, isEasyMode ? 0 : this.wind, time * 120, !isEasyMode);
    ctx.fillStyle = '#f1f5f9';
    ctx.fillRect(0, this.groundY, width, height - this.groundY);

    if (this.house) {
      drawHouse(this.house.x, this.groundY, this.house.w, this.house.h, this.house.roofColor, 'normal', time);
    }
    if (!isEasyMode) this.drawWindsock(time);
    drawSantaSleigh(this.anchorX - 38, this.anchorY + 10, Math.min(0.95, width / 700), -0.05, time);

    const giftType = GIFT_TYPES[this.selectedGiftKey];
    if (this.dragging && !this.activeGift) {
      const pullX = this.anchorX - this.dragX;
      const pullY = this.anchorY - this.dragY;
      const powerScale = 9.2 / Math.sqrt(giftType.mass);
      const vx = pullX * powerScale;
      const vy = pullY * powerScale;
      const windAccel = this.wind * 46 * giftType.windFactor;

      ctx.strokeStyle = 'rgba(253, 224, 71, 0.8)';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(this.anchorX, this.anchorY);
      ctx.lineTo(this.dragX, this.dragY);
      ctx.stroke();

      for (let i = 1; i <= 14; i++) {
        const t = i * 0.055;
        const px = this.anchorX + vx * t + 0.5 * windAccel * t * t;
        const py = this.anchorY + vy * t + 0.5 * this.gravity * t * t;
        ctx.fillStyle = `rgba(255, 255, 255, ${1 - i / 16})`;
        ctx.beginPath();
        ctx.arc(px, py, 4, 0, Math.PI * 2);
        ctx.fill();
      }
      drawGiftBox(this.dragX, this.dragY, 26, giftType.color, giftType.ribbon);
    } else if (!this.activeGift) {
      drawGiftBox(this.anchorX, this.anchorY, 26, giftType.color, giftType.ribbon);
    }

    if (this.activeGift) {
      const g = this.activeGift;
      drawGiftBox(g.x, g.y, 26, g.type.color, g.type.ribbon, g.rot);
    }
  }
}

/*************************************************************************
 * 6. 게임 루프 및 이벤트 바인딩
 *************************************************************************/
const rhythmGame = new RhythmGame();
const slingshotGame = new SlingshotGame();

function switchMode(mode) {
  currentMode = mode;
  rhythmGame.running = false;
  slingshotGame.running = false;
  document.getElementById('overlay-result').classList.add('hidden');
  document.getElementById('overlay-stage4').classList.add('hidden');
  document.getElementById('rhythm-action-bar').classList.add('hidden');

  const tabR = document.getElementById('tab-rhythm');
  const tabS = document.getElementById('tab-slingshot');
  if (mode === 'rhythm') {
    tabR.className = 'px-3 sm:px-4 py-1.5 rounded-xl text-xs sm:text-sm font-bold transition-all bg-rose-600 text-white shadow-md';
    tabS.className = 'px-3 sm:px-4 py-1.5 rounded-xl text-xs sm:text-sm font-bold transition-all text-slate-300 hover:text-white';
    document.getElementById('hud-rhythm').classList.remove('hidden');
    document.getElementById('hud-slingshot').classList.add('hidden');
    document.getElementById('overlay-rhythm-start').classList.remove('hidden');
    document.getElementById('overlay-slingshot-start').classList.add('hidden');
  } else {
    tabS.className = 'px-3 sm:px-4 py-1.5 rounded-xl text-xs sm:text-sm font-bold transition-all bg-emerald-600 text-white shadow-md';
    tabR.className = 'px-3 sm:px-4 py-1.5 rounded-xl text-xs sm:text-sm font-bold transition-all text-slate-300 hover:text-white';
    document.getElementById('hud-rhythm').classList.add('hidden');
    document.getElementById('hud-slingshot').classList.remove('hidden');
    document.getElementById('overlay-rhythm-start').classList.add('hidden');
    document.getElementById('overlay-slingshot-start').classList.remove('hidden');
  }
}

document.getElementById('tab-rhythm').addEventListener('click', () => switchMode('rhythm'));
document.getElementById('tab-slingshot').addEventListener('click', () => switchMode('slingshot'));
document.getElementById('btn-rhythm-start').addEventListener('click', () => rhythmGame.start());
document.getElementById('btn-stage4-go').addEventListener('click', () => rhythmGame.startStage4());
document.getElementById('btn-stage4-stop').addEventListener('click', () => rhythmGame.endAfterStage3());
document.getElementById('btn-drop-gift').addEventListener('pointerdown', () => rhythmGame.dropGift());
document.getElementById('btn-start-rookie').addEventListener('click', () => slingshotGame.start('heavy'));
document.getElementById('btn-start-veteran').addEventListener('click', () => slingshotGame.start('light'));
document.getElementById('btn-result-retry').addEventListener('click', () => {
  if (currentMode === 'rhythm') rhythmGame.start();
  else slingshotGame.start(slingshotGame.selectedGiftKey);
});

window.addEventListener('keydown', (e) => {
  if (e.code === 'Space' && currentMode === 'rhythm' && rhythmGame.running) {
    e.preventDefault();
    if (!e.repeat) rhythmGame.dropGift();
  }
});

function getPointerPos(e) {
  const rect = canvas.getBoundingClientRect();
  const clientX = e.touches ? e.touches[0].clientX : e.clientX;
  const clientY = e.touches ? e.touches[0].clientY : e.clientY;
  return { x: clientX - rect.left, y: clientY - rect.top };
}

canvas.addEventListener('pointerdown', (e) => {
  const p = getPointerPos(e);
  if (currentMode === 'rhythm' && rhythmGame.running) rhythmGame.dropGift();
  if (currentMode === 'slingshot') slingshotGame.onPointerDown(p.x, p.y);
});
window.addEventListener('pointermove', (e) => {
  if (currentMode === 'slingshot') {
    const p = getPointerPos(e);
    slingshotGame.onPointerMove(p.x, p.y);
  }
});
window.addEventListener('pointerup', () => {
  if (currentMode === 'slingshot') slingshotGame.onPointerUp();
});

window.addEventListener('resize', resize);
// 다른 탭으로 가면 음악 시계를 멈춰서, 돌아왔을 때 한꺼번에 MISS 나지 않게 함
document.addEventListener('visibilitychange', () => {
  if (!sound.ctx) return;
  if (document.hidden) sound.ctx.suspend();
  else sound.ctx.resume();
});

let lastTime = 0;
function gameLoop(ts) {
  const dt = Math.min(0.05, (ts - lastTime) / 1000 || 0.016);
  lastTime = ts;
  const time = ts / 1000;

  if (currentMode === 'rhythm') rhythmGame.update(dt);
  else slingshotGame.update(dt);

  ctx.save();
  if (screenShake > 0.2) {
    ctx.translate((Math.random() - 0.5) * screenShake, (Math.random() - 0.5) * screenShake);
    screenShake *= 0.85;
  }

  if (currentMode === 'rhythm') rhythmGame.draw(time);
  else slingshotGame.draw(time);

  // 파티클
  for (const p of particles) {
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.vy += 320 * dt;
    p.life -= p.decay * dt;
    ctx.globalAlpha = Math.max(0, p.life);
    ctx.fillStyle = p.color;
    ctx.beginPath();
    ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
  particles = particles.filter(p => p.life > 0);

  // 팝업 텍스트
  ctx.textAlign = 'center';
  for (const pt of popTexts) {
    pt.y += pt.vy * dt;
    pt.life -= dt * 1.1;
    ctx.globalAlpha = Math.max(0, pt.life);
    ctx.font = `900 ${pt.size}px 'Jua', sans-serif`;
    ctx.fillStyle = pt.color;
    ctx.fillText(pt.text, pt.x, pt.y);
  }
  ctx.globalAlpha = 1;
  popTexts = popTexts.filter(pt => pt.life > 0);
  ctx.restore();

  requestAnimationFrame(gameLoop);
}

window.onload = function () {
  initEnvironment();
  resize();
  requestAnimationFrame(gameLoop);
};
