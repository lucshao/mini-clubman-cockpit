(() => {
  'use strict';

  /* =========================================================
     STATE — Authentic 2013 MINI Cooper Clubman (R55 LCI) LHD
     ========================================================= */
  const MOOD_PRESETS = [
    { id: 'amber', label: '香檳暖橘' },
    { id: 'blue',  label: '冰川藍' },
    { id: 'green', label: '英倫綠' },
    { id: 'red',   label: '辣椒紅' },
    { id: 'off',   label: '關閉' }
  ];

  const state = {
    muted: false,
    engineOn: false,
    gear: 'P',
    sportMode: false,
    splitDoorsOpen: false,
    doorsLocked: false,
    fogLightOn: false,
    windowLeftOpen: false,
    windowRightOpen: false,
    moodIndex: 0,
    acOn: false,
    climatePower: false,
    autoMode: false,
    cabinTemp: 23,
    fanLevel: 0,
    recirc: false,
    frontDefrost: false,
    rearDefrost: false,
    prevClimateBeforeDefrost: null,
    autoStartedClimateByAC: false,
    hazardOn: false,
    signal: null,
    rainOn: false,
    wiperMode: 0,
    washerActive: false,
    autoWipeCount: 0,
    upperBoxOpen: false,
    gloveboxOpen: false,
    sunglassesOn: false,
    flashlightOn: false,
    steerAngle: 0,
    radioPlaying: false,
    radioTrack: 0,
    screenTab: 'home'
  };

  const TRACKS = [
    { name: '海德公園兜風曲', sub: 'FM 98.7 · MINI Harman Kardon', notes: [261.6, 329.6, 392.0, 523.3, 392.0, 329.6] },
    { name: '倫敦小星星冒險', sub: '兒童電台 · 歡樂旋律', notes: [261.6, 261.6, 392.0, 392.0, 440.0, 440.0, 392.0] },
    { name: '牛津街午後漫步', sub: 'FM 102.3 · 英倫輕爵士', notes: [293.7, 349.2, 440.0, 523.3, 440.0, 349.2] }
  ];

  /* =========================================================
     HIGH-CLARITY WEB AUDIO API + HTML5 WAV DUAL ENGINE
     - Tuned for iPhone speakers
     - Full background / exit cleanup & iOS audioSession release
     ========================================================= */
  let audioCtx = null;
  let masterOut = null;
  let audioUnlocked = false;
  let isPageHidden = false;
  let fanGain = null;
  let fanNode = null;
  let radioGain = null;
  let radioTimer = null;
  let spraySource = null;
  let sprayGain = null;
  let engineHumNode = null;
  let engineHumGain = null;
  let engineHumFilter = null;
  let blinkerTimer = null;
  let blinkerPhase = false;
  let parkBeepTimer = null;

  function setAudioSessionType(type) {
    try {
      if (navigator.audioSession && 'type' in navigator.audioSession) {
        navigator.audioSession.type = type;
      }
    } catch (_) {}
  }

  function stopHtmlSfx() {
    try {
      const el = document.getElementById('sfx-player');
      if (el) { el.pause(); el.currentTime = 0; }
    } catch (_) {}
  }

  function stopFanNodeNow() {
    if (fanGain && audioCtx) {
      try {
        fanGain.gain.cancelScheduledValues(audioCtx.currentTime);
        fanGain.gain.setValueAtTime(0, audioCtx.currentTime);
      } catch (_) {}
    }
    if (fanNode) {
      try { fanNode.stop(); } catch (_) {}
      try { fanNode.disconnect(); } catch (_) {}
      fanNode = null;
    }
    if (fanGain) {
      try { fanGain.disconnect(); } catch (_) {}
      fanGain = null;
    }
  }

  function stopRadioNow() {
    if (radioTimer) { clearInterval(radioTimer); radioTimer = null; }
    if (radioGain && audioCtx) {
      try {
        radioGain.gain.cancelScheduledValues(audioCtx.currentTime);
        radioGain.gain.setValueAtTime(0, audioCtx.currentTime);
      } catch (_) {}
    }
    if (radioGain) {
      try { radioGain.disconnect(); } catch (_) {}
      radioGain = null;
    }
  }

  function stopSprayNow() {
    if (sprayGain && audioCtx) {
      try {
        sprayGain.gain.cancelScheduledValues(audioCtx.currentTime);
        sprayGain.gain.setValueAtTime(0, audioCtx.currentTime);
      } catch (_) {}
    }
    if (spraySource) {
      try { spraySource.stop(); } catch (_) {}
      try { spraySource.disconnect(); } catch (_) {}
      spraySource = null;
    }
    if (sprayGain) {
      try { sprayGain.disconnect(); } catch (_) {}
      sprayGain = null;
    }
    stopHtmlSfx();
  }

  function stopEngineHumNow() {
    if (engineHumGain && audioCtx) {
      try {
        engineHumGain.gain.cancelScheduledValues(audioCtx.currentTime);
        engineHumGain.gain.setValueAtTime(0, audioCtx.currentTime);
      } catch (_) {}
    }
    if (engineHumNode) {
      try { engineHumNode.stop(); } catch (_) {}
      try { engineHumNode.disconnect(); } catch (_) {}
      engineHumNode = null;
    }
    if (engineHumFilter) {
      try { engineHumFilter.disconnect(); } catch (_) {}
      engineHumFilter = null;
    }
    if (engineHumGain) {
      try { engineHumGain.disconnect(); } catch (_) {}
      engineHumGain = null;
    }
  }

  function stopAllBackgroundAudio() {
    isPageHidden = true;
    stopFanNodeNow();
    stopRadioNow();
    stopSprayNow();
    stopEngineHumNow();
    if (blinkerTimer) { clearInterval(blinkerTimer); blinkerTimer = null; }
    if (parkBeepTimer) { clearInterval(parkBeepTimer); parkBeepTimer = null; }
    stopHtmlSfx();
    if (audioCtx && audioCtx.state === 'running') {
      try { audioCtx.suspend().catch(() => {}); } catch (_) {}
    }
    setAudioSessionType('auto');
  }

  function resumeForegroundAudio() {
    if (document.hidden) return;
    isPageHidden = false;
    setAudioSessionType('playback');
    if (audioCtx && audioCtx.state === 'suspended') {
      try { audioCtx.resume().catch(() => {}); } catch (_) {}
    }
    updateFanAudio();
    syncBlinkerTimer();
    syncRadioTimer();
    syncReverseBeep();
    updateEngineHumAudio();
  }

  document.addEventListener('visibilitychange', () => {
    if (document.hidden) stopAllBackgroundAudio();
    else resumeForegroundAudio();
  });
  window.addEventListener('pagehide', stopAllBackgroundAudio);
  window.addEventListener('freeze', stopAllBackgroundAudio);
  window.addEventListener('blur', stopAllBackgroundAudio);
  window.addEventListener('beforeunload', stopAllBackgroundAudio);
  window.addEventListener('pageshow', resumeForegroundAudio);
  window.addEventListener('focus', resumeForegroundAudio);

  setAudioSessionType('playback');

  const wavCache = {};
  const wavBlobCache = {};
  function encodeWavBuffer(samples, sampleRate = 22050) {
    const numSamples = samples.length;
    const buffer = new ArrayBuffer(44 + numSamples * 2);
    const view = new DataView(buffer);
    const writeStr = (off, str) => {
      for (let i = 0; i < str.length; i++) view.setUint8(off + i, str.charCodeAt(i));
    };
    writeStr(0, 'RIFF');
    view.setUint32(4, 36 + numSamples * 2, true);
    writeStr(8, 'WAVE');
    writeStr(12, 'fmt ');
    view.setUint32(16, 16, true);
    view.setUint16(20, 1, true);
    view.setUint16(22, 1, true);
    view.setUint32(24, sampleRate, true);
    view.setUint32(28, sampleRate * 2, true);
    view.setUint16(32, 2, true);
    view.setUint16(34, 16, true);
    writeStr(36, 'data');
    view.setUint32(40, numSamples * 2, true);
    for (let i = 0; i < numSamples; i++) {
      const s = Math.max(-1, Math.min(1, samples[i]));
      view.setInt16(44 + i * 2, s < 0 ? s * 0x8000 : s * 0x7FFF, true);
    }
    return buffer;
  }

  function encodeWavDataUri(buffer) {
    const bytes = new Uint8Array(buffer);
    let bin = '';
    const chunk = 0x8000;
    for (let i = 0; i < bytes.length; i += chunk) {
      bin += String.fromCharCode.apply(null, bytes.subarray(i, i + chunk));
    }
    return 'data:audio/wav;base64,' + btoa(bin);
  }

  function buildWavClip(name) {
    if (wavCache[name]) return wavBlobCache[name] || wavCache[name];
    const sr = 22050;
    let samples;
    if (name === 'chime') {
      const notes = [523.25, 659.25, 783.99, 1046.5];
      samples = new Float32Array(Math.floor(sr * 0.72));
      notes.forEach((f, idx) => {
        const start = Math.floor(idx * 0.09 * sr);
        const len = Math.floor(0.42 * sr);
        for (let i = 0; i < len && start + i < samples.length; i++) {
          const t = i / sr;
          const env = Math.min(1, t * 90) * Math.exp(-t * 7.5);
          samples[start + i] += (Math.sin(2 * Math.PI * f * t) * 0.42 + Math.sin(4 * Math.PI * f * t) * 0.14) * env;
        }
      });
    } else if (name === 'horn') {
      samples = new Float32Array(Math.floor(sr * 0.38));
      for (let i = 0; i < samples.length; i++) {
        const t = i / sr;
        const env = Math.min(1, t * 85) * (t > 0.27 ? Math.max(0, (0.38 - t) / 0.11) : 1);
        const s = Math.sin(2 * Math.PI * 400.0 * t) + 0.55 * Math.sin(2 * Math.PI * 800.0 * t)
                + Math.sin(2 * Math.PI * 500.0 * t) + 0.48 * Math.sin(2 * Math.PI * 1000.0 * t);
        samples[i] = Math.tanh(s * 0.52) * 0.74 * env;
      }
    } else if (name === 'spray') {
      samples = new Float32Array(Math.floor(sr * 0.95));
      let lp = 0;
      for (let i = 0; i < samples.length; i++) {
        const t = i / sr;
        const env = Math.min(1, t * 30) * (t > 0.72 ? Math.max(0, (0.95 - t) / 0.23) : 1);
        const w = Math.random() * 2 - 1;
        const hp = w - lp;
        lp = lp * 0.7 + w * 0.3;
        samples[i] = (hp * 0.65 + w * 0.2) * env * 0.55;
      }
    } else if (name === 'engine') {
      samples = new Float32Array(Math.floor(sr * 0.92));
      let phase = 0;
      for (let i = 0; i < samples.length; i++) {
        const t = i / sr;
        const f = t < 0.34 ? 95 + t * 340 : 210 - (t - 0.34) * 165;
        phase += (2 * Math.PI * f) / sr;
        const env = Math.min(1, t * 16) * Math.exp(-Math.max(0, t - 0.32) * 3.1);
        const raw = Math.sin(phase) * 0.5 + Math.sin(phase * 2) * 0.36 + Math.sin(phase * 3) * 0.24;
        samples[i] = Math.tanh(raw * 1.4) * 0.62 * env;
      }
    } else if (name === 'click') {
      samples = new Float32Array(Math.floor(sr * 0.055));
      for (let i = 0; i < samples.length; i++) {
        const t = i / sr;
        samples[i] = Math.sin(2 * Math.PI * (1120 - t * 9200) * t) * Math.exp(-t * 85) * 0.65;
      }
    } else if (name === 'squeak') {
      samples = new Float32Array(Math.floor(sr * 0.22));
      let phase = 0;
      for (let i = 0; i < samples.length; i++) {
        const t = i / sr;
        const f = t < 0.1 ? 760 + t * 6200 : 1380 - (t - 0.1) * 4200;
        phase += (2 * Math.PI * f) / sr;
        samples[i] = Math.sin(phase) * Math.sin(Math.PI * t / 0.22) * 0.55;
      }
    } else {
      return null;
    }
    const buf = encodeWavBuffer(samples, sr);
    try { wavBlobCache[name] = URL.createObjectURL(new Blob([buf], { type: 'audio/wav' })); } catch (_) {}
    wavCache[name] = encodeWavDataUri(buf);
    return wavBlobCache[name] || wavCache[name];
  }

  function playHtmlWav(name, volume = 1.0) {
    if (state.muted || isPageHidden || document.hidden) return Promise.resolve('muted');
    try {
      setAudioSessionType('playback');
      buildWavClip(name);
      const blobUrl = wavBlobCache[name];
      const dataUrl = wavCache[name];
      const el = document.getElementById('sfx-player') || new Audio();
      const trySrc = (url, label) => {
        if (!url) return Promise.resolve(`ERR:no_${label}`);
        el.src = url;
        el.volume = Math.max(0, Math.min(1, volume));
        el.playsInline = true;
        try { el.load(); } catch (_) {}
        const p = el.play();
        if (p && typeof p.then === 'function') {
          return p.then(() => `OK(${label})`).catch((err) => `ERR:${err?.name || 'play'}`);
        }
        return Promise.resolve(`OK(${label})`);
      };
      return trySrc(blobUrl, 'blob').then((res) => {
        if (res.startsWith('OK')) return res;
        return trySrc(dataUrl, 'data').then((res2) => res2.startsWith('OK') ? res2 : res);
      });
    } catch (err) {
      return Promise.resolve(`ERR:${err?.name || 'throw'}`);
    }
  }

  function ensureAudio() {
    if (isPageHidden || document.hidden) return null;
    setAudioSessionType('playback');
    if (!audioCtx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      audioCtx = new AC();
      const comp = audioCtx.createDynamicsCompressor();
      comp.threshold.value = -14;
      comp.knee.value = 18;
      comp.ratio.value = 4;
      comp.attack.value = 0.005;
      comp.release.value = 0.12;
      masterOut = audioCtx.createGain();
      masterOut.gain.value = 0.95;
      masterOut.connect(comp);
      comp.connect(audioCtx.destination);
    }
    if (audioCtx.state === 'suspended') {
      audioCtx.resume().catch(() => {});
    }
    if (!audioUnlocked && audioCtx) {
      try {
        const silent = audioCtx.createBuffer(1, 1, 22050);
        const s = audioCtx.createBufferSource();
        s.buffer = silent;
        s.connect(audioCtx.destination);
        s.start(0);
        audioUnlocked = true;
      } catch (_) {}
    }
    return audioCtx;
  }

  ['touchstart', 'pointerdown', 'mousedown', 'click', 'keydown'].forEach((ev) => {
    window.addEventListener(ev, () => {
      ensureAudio();
    }, { passive: true });
  });

  function makeNoiseBuffer(ctx, seconds = 1.5, bright = false) {
    const length = Math.floor(ctx.sampleRate * seconds);
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    if (bright) {
      for (let i = 0; i < length; i++) data[i] = Math.random() * 2 - 1;
    } else {
      let lastOut = 0;
      for (let i = 0; i < length; i++) {
        const white = Math.random() * 2 - 1;
        data[i] = (lastOut + 0.08 * white) / 1.08;
        lastOut = data[i];
        data[i] *= 3.2;
      }
    }
    return buffer;
  }

  function playClick(freq = 1080, dur = 0.055, vol = 0.22) {
    if (state.muted) return;
    playHtmlWav('click', 0.65);
    const ctx = ensureAudio();
    if (!ctx || !masterOut) return;
    const now = ctx.currentTime;
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = 'triangle';
    o.frequency.setValueAtTime(freq, now);
    o.frequency.exponentialRampToValueAtTime(freq * 0.42, now + dur);
    g.gain.setValueAtTime(vol, now);
    g.gain.exponentialRampToValueAtTime(0.0001, now + dur);
    o.connect(g); g.connect(masterOut);
    o.start(now); o.stop(now + dur + 0.01);
  }

  function playToggleSnap(on) {
    playClick(on ? 1280 : 780, 0.045, 0.24);
  }

  function playDoorLock(locked) {
    playClick(locked ? 310 : 420, 0.07, 0.28);
    setTimeout(() => playClick(locked ? 210 : 620, 0.075, 0.26), 95);
  }

  function playWindowMotor(opening) {
    if (state.muted) return;
    const ctx = ensureAudio();
    if (!ctx || !masterOut) return;
    const now = ctx.currentTime;
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = 'sawtooth';
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = 540;
    filter.Q.value = 1.6;
    o.frequency.setValueAtTime(opening ? 340 : 250, now);
    o.frequency.linearRampToValueAtTime(opening ? 240 : 370, now + 0.34);
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(0.11, now + 0.04);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 0.36);
    o.connect(filter); filter.connect(g); g.connect(masterOut);
    o.start(now); o.stop(now + 0.38);
  }

  function playChime(freqs = [659.25, 880, 1174.66], vol = 0.18) {
    if (state.muted) return;
    playHtmlWav('chime', 0.9);
    const ctx = ensureAudio();
    if (!ctx || !masterOut) return;
    freqs.forEach((f, idx) => {
      const t = ctx.currentTime + idx * 0.085;
      const o = ctx.createOscillator();
      const o2 = ctx.createOscillator();
      const g = ctx.createGain();
      o.type = 'sine';
      o2.type = 'triangle';
      o.frequency.setValueAtTime(f, t);
      o2.frequency.setValueAtTime(f * 2, t);
      g.gain.setValueAtTime(0.001, t);
      g.gain.linearRampToValueAtTime(vol, t + 0.012);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.34);
      const subG = ctx.createGain();
      subG.gain.value = 0.22;
      o.connect(g);
      o2.connect(subG); subG.connect(g);
      g.connect(masterOut);
      o.start(t); o2.start(t);
      o.stop(t + 0.36); o2.stop(t + 0.36);
    });
  }

  function playEngineStart() {
    if (state.muted) return;
    playHtmlWav('engine', 0.95);
    const ctx = ensureAudio();
    if (!ctx || !masterOut) return;
    const now = ctx.currentTime;
    [108, 216, 324].forEach((base, idx) => {
      const o = ctx.createOscillator();
      const g = ctx.createGain();
      const filter = ctx.createBiquadFilter();
      o.type = idx === 0 ? 'sawtooth' : 'triangle';
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(980, now);
      o.frequency.setValueAtTime(base * 0.65, now);
      o.frequency.linearRampToValueAtTime(base * 1.12, now + 0.14);
      o.frequency.exponentialRampToValueAtTime(base * 1.9, now + 0.38);
      o.frequency.exponentialRampToValueAtTime(base * 0.94, now + 0.92);
      const peak = idx === 0 ? 0.18 : 0.1;
      g.gain.setValueAtTime(0.001, now);
      g.gain.linearRampToValueAtTime(peak, now + 0.11);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.98);
      o.connect(filter); filter.connect(g); g.connect(masterOut);
      o.start(now); o.stop(now + 1.02);
    });
    setTimeout(() => playChime([659.25, 880, 1318.5], 0.16), 320);
  }

  function playHorn() {
    if (state.muted) return;
    playHtmlWav('horn', 1.0);
    const ctx = ensureAudio();
    if (!ctx || !masterOut) return;
    const now = ctx.currentTime;
    [400.0, 500.0, 800.0].forEach((f, idx) => {
      const o = ctx.createOscillator();
      const filter = ctx.createBiquadFilter();
      const g = ctx.createGain();
      o.type = 'sawtooth';
      o.frequency.setValueAtTime(f, now);
      filter.type = 'bandpass';
      filter.frequency.value = idx === 2 ? 1350 : 940;
      filter.Q.value = 1.1;
      const peak = idx === 2 ? 0.08 : 0.2;
      g.gain.setValueAtTime(0.001, now);
      g.gain.linearRampToValueAtTime(peak, now + 0.02);
      g.gain.setValueAtTime(peak * 0.92, now + 0.25);
      g.gain.exponentialRampToValueAtTime(0.0001, now + 0.38);
      o.connect(filter); filter.connect(g); g.connect(masterOut);
      o.start(now); o.stop(now + 0.4);
    });
  }

  function playSpraySound(duration = 1.1) {
    if (state.muted) return;
    stopSprayNow();
    playHtmlWav('spray', 0.95);
    const ctx = ensureAudio();
    if (!ctx || !masterOut) return;
    const now = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = makeNoiseBuffer(ctx, duration + 0.1, true);
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(2600, now);
    filter.Q.value = 0.65;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(0.28, now + 0.05);
    g.gain.setValueAtTime(0.24, now + duration - 0.18);
    g.gain.exponentialRampToValueAtTime(0.0001, now + duration);
    src.connect(filter); filter.connect(g); g.connect(masterOut);
    spraySource = src;
    sprayGain = g;
    src.onended = () => {
      if (spraySource === src) { spraySource = null; sprayGain = null; }
    };
    src.start(now); src.stop(now + duration + 0.05);
  }

  function playLockedChime() {
    if (state.muted) return;
    const ctx = ensureAudio();
    if (!ctx || !masterOut) return;
    [320, 240].forEach((f, idx) => {
      const t = ctx.currentTime + idx * 0.11;
      const o = ctx.createOscillator();
      const g = ctx.createGain();
      o.type = 'triangle';
      o.frequency.setValueAtTime(f, t);
      g.gain.setValueAtTime(0.001, t);
      g.gain.linearRampToValueAtTime(0.18, t + 0.012);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.09);
      o.connect(g); g.connect(masterOut);
      o.start(t); o.stop(t + 0.1);
    });
  }

  function playWiperSwish() {
    if (state.muted) return;
    const ctx = ensureAudio();
    if (!ctx || !masterOut) return;
    const now = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = makeNoiseBuffer(ctx, 0.34, true);
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(680, now);
    filter.frequency.linearRampToValueAtTime(1250, now + 0.16);
    filter.Q.value = 2.2;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(0.14, now + 0.06);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 0.3);
    src.connect(filter); filter.connect(g); g.connect(masterOut);
    src.start(now); src.stop(now + 0.32);
  }

  function playSplitDoorSound(opening) {
    if (state.muted) return;
    if (opening) {
      playClick(640, 0.055, 0.22);
      setTimeout(() => playClick(860, 0.07, 0.2), 110);
      setTimeout(() => playChime([587.33, 880], 0.12), 180);
    } else {
      playClick(260, 0.12, 0.28);
      setTimeout(() => playClick(190, 0.12, 0.24), 130);
    }
  }

  function playGloveboxSound(open) {
    if (state.muted) return;
    if (open) {
      playClick(780, 0.06, 0.24);
      setTimeout(() => playClick(310, 0.14, 0.22), 110);
    } else {
      playClick(220, 0.12, 0.28);
    }
  }

  function playSqueak() {
    if (state.muted) return;
    playHtmlWav('squeak', 0.9);
    const ctx = ensureAudio();
    if (!ctx || !masterOut) return;
    const now = ctx.currentTime;
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = 'sine';
    o.frequency.setValueAtTime(760, now);
    o.frequency.exponentialRampToValueAtTime(1380, now + 0.09);
    o.frequency.exponentialRampToValueAtTime(920, now + 0.19);
    g.gain.setValueAtTime(0.22, now);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 0.22);
    o.connect(g); g.connect(masterOut);
    o.start(now); o.stop(now + 0.24);
  }

  function updateFanAudio() {
    const active = state.engineOn && state.climatePower && state.fanLevel > 0 && !state.muted && !isPageHidden && !document.hidden;
    if (!active) { stopFanNodeNow(); return; }
    const ctx = ensureAudio();
    if (!ctx || !masterOut) return;
    if (!fanNode) {
      fanNode = ctx.createBufferSource();
      fanNode.buffer = makeNoiseBuffer(ctx, 2.0, false);
      fanNode.loop = true;
      const filter = ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.value = 620;
      filter.Q.value = 0.7;
      fanGain = ctx.createGain();
      fanGain.gain.value = 0.0001;
      fanNode.connect(filter);
      filter.connect(fanGain);
      fanGain.connect(masterOut);
      fanNode.start();
    }
    const level = 0.04 + state.fanLevel * 0.022;
    fanGain.gain.setTargetAtTime(level, ctx.currentTime, 0.12);
  }

  function updateEngineHumAudio() {
    const spd = Math.abs(roadSpeed);
    const active = state.engineOn && (state.gear === 'D' || state.gear === 'R') && spd > 0.6 && !state.muted && !isPageHidden && !document.hidden;
    if (!active) { stopEngineHumNow(); return; }
    const ctx = ensureAudio();
    if (!ctx || !masterOut) return;
    if (!engineHumNode) {
      engineHumNode = ctx.createOscillator();
      engineHumNode.type = 'sawtooth';
      engineHumNode.frequency.value = 68;
      engineHumFilter = ctx.createBiquadFilter();
      engineHumFilter.type = 'lowpass';
      engineHumFilter.frequency.value = 210;
      engineHumGain = ctx.createGain();
      engineHumGain.gain.value = 0.0001;
      engineHumNode.connect(engineHumFilter);
      engineHumFilter.connect(engineHumGain);
      engineHumGain.connect(masterOut);
      engineHumNode.start();
    }
    const frac = Math.min(1, spd / 82);
    const sportBoost = state.sportMode ? 14 : 0;
    const freq = state.gear === 'R' ? 58 + frac * 18 : 66 + frac * 58 + sportBoost;
    const cutoff = state.gear === 'R' ? 165 + frac * 70 : 185 + frac * 220 + (state.sportMode ? 75 : 0);
    const gain = state.gear === 'R' ? 0.022 : 0.019 + frac * (state.sportMode ? 0.028 : 0.021);
    engineHumNode.frequency.setTargetAtTime(freq, ctx.currentTime, 0.15);
    engineHumFilter.frequency.setTargetAtTime(cutoff, ctx.currentTime, 0.15);
    engineHumGain.gain.setTargetAtTime(gain, ctx.currentTime, 0.15);
  }

  function syncBlinkerTimer() {
    const needBlink = (state.hazardOn || (state.engineOn && state.signal !== null)) && !isPageHidden && !document.hidden;
    if (needBlink && !blinkerTimer) {
      blinkerPhase = true;
      applyBlinkVisual();
      playClick(1160, 0.035, 0.18);
      blinkerTimer = setInterval(() => {
        if (isPageHidden || document.hidden) return;
        blinkerPhase = !blinkerPhase;
        applyBlinkVisual();
        playClick(blinkerPhase ? 1160 : 840, 0.035, 0.18);
      }, 500);
    } else if (!needBlink && blinkerTimer) {
      clearInterval(blinkerTimer);
      blinkerTimer = null;
      blinkerPhase = false;
      applyBlinkVisual();
    } else if (!needBlink) {
      blinkerPhase = false;
      applyBlinkVisual();
    }
  }

  function applyBlinkVisual() {
    const bL = document.getElementById('blink-l');
    const bR = document.getElementById('blink-r');
    bL.classList.toggle('active', blinkerPhase && (state.hazardOn || (state.engineOn && state.signal === 'L')));
    bR.classList.toggle('active', blinkerPhase && (state.hazardOn || (state.engineOn && state.signal === 'R')));
  }

  function syncRadioTimer() {
    const active = state.engineOn && state.radioPlaying && !isPageHidden && !document.hidden;
    document.getElementById('eq-bars').classList.toggle('playing', active);
    if (active && !radioTimer) {
      let step = 0;
      const playStep = () => {
        if (!state.engineOn || !state.radioPlaying || isPageHidden || document.hidden) {
          stopRadioNow();
          return;
        }
        const notes = TRACKS[state.radioTrack].notes;
        const freq = notes[step % notes.length];
        step++;
        if (!state.muted) {
          const ctx = ensureAudio();
          if (ctx && masterOut) {
            if (!radioGain) {
              radioGain = ctx.createGain();
              radioGain.gain.value = 1;
              radioGain.connect(masterOut);
            }
            const now = ctx.currentTime;
            const o = ctx.createOscillator();
            const o2 = ctx.createOscillator();
            const g = ctx.createGain();
            o.type = 'triangle';
            o2.type = 'sine';
            o.frequency.setValueAtTime(freq, now);
            o2.frequency.setValueAtTime(freq * 2, now);
            const g2 = ctx.createGain(); g2.gain.value = 0.25;
            g.gain.setValueAtTime(0.001, now);
            g.gain.linearRampToValueAtTime(0.14, now + 0.02);
            g.gain.exponentialRampToValueAtTime(0.0001, now + 0.42);
            o.connect(g); o2.connect(g2); g2.connect(g); g.connect(radioGain);
            o.start(now); o2.start(now);
            o.stop(now + 0.44); o2.stop(now + 0.44);
          }
        }
      };
      playStep();
      radioTimer = setInterval(playStep, 460);
    } else if (!active) {
      stopRadioNow();
    }
  }

  function syncReverseBeep() {
    const active = state.engineOn && state.gear === 'R' && !state.muted && !isPageHidden && !document.hidden;
    if (active && !parkBeepTimer) {
      parkBeepTimer = setInterval(() => {
        if (state.engineOn && state.gear === 'R' && !isPageHidden && !document.hidden) {
          playClick(1480, 0.09, 0.14);
        }
      }, 950);
    } else if (!active && parkBeepTimer) {
      clearInterval(parkBeepTimer);
      parkBeepTimer = null;
    }
  }

  /* =========================================================
     TOAST FEEDBACK
     ========================================================= */
  let toastTimer = null;
  function showToast(msg) {
    const el = document.getElementById('hud-toast');
    el.textContent = msg;
    el.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.remove('show'), 2200);
  }

  /* =========================================================
     PANORAMIC WINDSHIELD CANVAS: ROAD OPTICAL FLOW, SPRAY, RAIN & WIPERS
     ========================================================= */
  const roadCanvas = document.getElementById('road-canvas');
  const rctx = roadCanvas.getContext('2d');
  const canvas = document.getElementById('windshield-canvas');
  const wctx = canvas.getContext('2d');
  const camCanvas = document.getElementById('camera-canvas');
  const cctx = camCanvas ? camCanvas.getContext('2d') : null;
  let cw = 960, ch = 220;
  let camW = 280, camH = 72;
  let droplets = [];
  let sprayParticles = [];
  let sprayFrames = 0;

  let roadSpeed = 0;
  let roadDist = 0;
  let zoomPhase = 0;
  let smoothedSteer = 0;

  let wiperAngle = 0;
  let wiperDir = 1;
  let wiperMoving = false;
  let wiperPauseFrames = 0;
  let lastSwishSide = -1;

  const OBJ_POS_Y = 0.71;

  function imgToCanvas(u, v) {
    const wsImg = document.getElementById('windshield-img');
    const natW = (wsImg && wsImg.naturalWidth) || 1280;
    const natH = (wsImg && wsImg.naturalHeight) || 720;
    const boxX = -0.02 * cw;
    const boxY = -0.04 * ch;
    const boxW = 1.04 * cw;
    const boxH = 1.08 * ch;
    const imgRatio = natW / natH;
    const boxRatio = boxW / boxH;
    let drawW, drawH, offX, offY;
    if (boxRatio > imgRatio) {
      drawW = boxW;
      drawH = boxW / imgRatio;
      offX = 0;
      offY = (boxH - drawH) * OBJ_POS_Y;
    } else {
      drawH = boxH;
      drawW = boxH * imgRatio;
      offX = (boxW - drawW) * 0.5;
      offY = 0;
    }
    return [boxX + offX + u * drawW, boxY + offY + v * drawH];
  }

  function getImgDrawBox(targetW, targetH) {
    const wsImg = document.getElementById('windshield-img');
    const natW = (wsImg && wsImg.naturalWidth) || 1280;
    const natH = (wsImg && wsImg.naturalHeight) || 720;
    const boxX = -0.02 * targetW;
    const boxY = -0.04 * targetH;
    const boxW = 1.04 * targetW;
    const boxH = 1.08 * targetH;
    const imgRatio = natW / natH;
    const boxRatio = boxW / boxH;
    let drawW, drawH, offX, offY;
    if (boxRatio > imgRatio) {
      drawW = boxW;
      drawH = boxW / imgRatio;
      offX = 0;
      offY = (boxH - drawH) * OBJ_POS_Y;
    } else {
      drawH = boxH;
      drawW = boxH * imgRatio;
      offX = (boxW - drawW) * 0.5;
      offY = 0;
    }
    return { x: boxX + offX, y: boxY + offY, w: drawW, h: drawH };
  }

  function resizeCanvas() {
    const rect = canvas.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    cw = rect.width;
    ch = rect.height;
    canvas.width = Math.round(cw * dpr);
    canvas.height = Math.round(ch * dpr);
    wctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    roadCanvas.width = Math.round(cw * dpr);
    roadCanvas.height = Math.round(ch * dpr);
    rctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    if (camCanvas) {
      const cr = camCanvas.getBoundingClientRect();
      if (cr.width && cr.height) {
        camW = cr.width;
        camH = cr.height;
        camCanvas.width = Math.round(camW * dpr);
        camCanvas.height = Math.round(camH * dpr);
        cctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      }
    }
  }
  window.addEventListener('resize', resizeCanvas);

  function drawZoomedPhotoLayer(ctx, img, box, pivotX, pivotY, scale, shiftX, alpha) {
    if (alpha <= 0.005) return;
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.translate(pivotX + shiftX, pivotY);
    ctx.scale(scale, scale);
    ctx.translate(-pivotX, -pivotY);
    ctx.drawImage(img, box.x, box.y, box.w, box.h);
    ctx.restore();
  }

  function drawInfiniteRoad() {
    const cruiseTarget = state.sportMode ? 82 : 65;
    const targetSpeed = (state.engineOn && state.gear === 'D')
      ? cruiseTarget
      : (state.engineOn && state.gear === 'R')
        ? -14
        : 0;

    roadSpeed += (targetSpeed - roadSpeed) * (targetSpeed === 0 ? 0.085 : (state.sportMode ? 0.068 : 0.048));
    if (Math.abs(roadSpeed) < 0.2 && targetSpeed === 0) roadSpeed = 0;

    updateEngineHumAudio();

    const kmh = Math.round(Math.abs(roadSpeed));
    // Update R55 Column Tachometer digital speed LCD + Giant 1:1 Center Speedometer rotating needle & 270° arc
    const tachSpdEl = document.getElementById('tach-speed-lcd');
    if (tachSpdEl) tachSpdEl.innerHTML = `${kmh} <small>km/h</small>`;
    const badgeEl = document.getElementById('speedo-pointer-badge');
    if (badgeEl) badgeEl.textContent = `${kmh} km/h`;
    const speedFrac = Math.min(240, Math.abs(roadSpeed)) / 240;
    const arcEl = document.getElementById('speedo-arc-progress');
    if (arcEl) {
      const arcFill = speedFrac * 641;
      arcEl.setAttribute('stroke-dasharray', `${arcFill.toFixed(1)} 660`);
    }
    const needleGrp = document.getElementById('speedo-needle-group');
    if (needleGrp) {
      const needleDeg = -135 + speedFrac * 270;
      needleGrp.setAttribute('transform', `rotate(${needleDeg.toFixed(2)} 160 160)`);
    }

    const homeGearEl = document.getElementById('home-gear');
    if (homeGearEl) {
      homeGearEl.textContent = kmh > 0 ? `${state.gear} · ${kmh} km/h` : `${state.gear} 檔`;
    }
    if (!state.washerActive && state.wiperMode === 0) {
      const subEl = document.getElementById('cluster-sub');
      if (subEl) {
        subEl.textContent = state.sportMode && state.engineOn
          ? 'SPORT'
          : (state.climatePower && state.engineOn ? `${state.cabinTemp}°C` : 'MINI');
      }
    }

    const wsImg = document.getElementById('windshield-img');
    const moveAmt = Math.min(1, Math.abs(roadSpeed) / 50);

    if (wsImg) {
      const bump = state.sportMode ? 1.25 : 0.85;
      const bobY = moveAmt * Math.sin(roadDist * 1.2) * bump;
      const swayX = moveAmt * Math.sin(roadDist * 0.42) * 1.1;
      const zoom = 1 + moveAmt * 0.012;
      wsImg.style.transform = `scale(${zoom}) translate(${swayX.toFixed(2)}px, ${bobY.toFixed(2)}px) rotate(${(state.steerAngle * 0.03).toFixed(2)}deg)`;
    }

    rctx.clearRect(0, 0, cw, ch);
    const sceneAlpha = Math.min(1, Math.abs(roadSpeed) / 7);
    if (sceneAlpha <= 0.01 || !wsImg || !wsImg.complete || !wsImg.naturalWidth) {
      roadCanvas.style.zIndex = '1';
      return;
    }
    roadCanvas.style.zIndex = '2';

    roadDist += roadSpeed * 0.048;
    zoomPhase += roadSpeed * 0.00019;
    smoothedSteer += (state.steerAngle - smoothedSteer) * 0.1;

    const u = ((zoomPhase % 1) + 1) % 1;
    const smooth = u * u * (3 - 2 * u);
    const pBack = 0.5 + u * 0.5;
    const pFront = u * 0.5;
    const scaleBack = Math.pow(1.62, pBack);
    const scaleFront = Math.pow(1.62, pFront);

    const steerShift = -smoothedSteer * cw * 0.0012;
    const baseBox = getImgDrawBox(cw, ch);
    const [vpImgX] = imgToCanvas(0.495, 0.340);
    const pivotX = vpImgX;
    const pivotY = 0;

    rctx.save();
    const [, hoodCenterY] = imgToCanvas(0.50, 0.634);
    const [hlDomeX, hlDomeY] = imgToCanvas(0.35, 0.674);
    const [hlFendX, hlFendY] = imgToCanvas(0.24, 0.676);
    const [hlOutX, hlOutY] = imgToCanvas(0.0, 0.875);
    const [hrDomeX, hrDomeY] = imgToCanvas(0.65, 0.674);
    const [hrFendX, hrFendY] = imgToCanvas(0.76, 0.676);
    const [hrOutX, hrOutY] = imgToCanvas(1.0, 0.880);

    rctx.beginPath();
    rctx.moveTo(0, 0);
    rctx.lineTo(cw, 0);
    rctx.lineTo(cw, hrOutY);
    rctx.quadraticCurveTo(cw * 0.89, hrFendY + (hrOutY - hrFendY) * 0.25, hrFendX, hrFendY);
    rctx.quadraticCurveTo(cw * 0.70, hrDomeY - 2, hrDomeX, hrDomeY);
    rctx.quadraticCurveTo(cw * 0.58, hoodCenterY, cw * 0.50, hoodCenterY);
    rctx.quadraticCurveTo(cw * 0.42, hoodCenterY, hlDomeX, hlDomeY);
    rctx.quadraticCurveTo(cw * 0.30, hlDomeY - 2, hlFendX, hlFendY);
    rctx.quadraticCurveTo(cw * 0.11, hlFendY + (hlOutY - hlFendY) * 0.25, hlOutX, hlOutY);
    rctx.closePath();
    rctx.clip();

    rctx.globalAlpha = sceneAlpha;
    const camBounceY = -moveAmt * Math.sin(roadDist * 1.2) * 1.0;

    rctx.save();
    rctx.translate(0, camBounceY);
    const panBack = steerShift * pBack;
    const panFront = steerShift * pFront;
    drawZoomedPhotoLayer(rctx, wsImg, baseBox, pivotX, pivotY, Math.max(1.04, scaleBack), panBack, 1.0);
    drawZoomedPhotoLayer(rctx, wsImg, baseBox, pivotX, pivotY, Math.max(1.04, scaleFront), panFront, smooth);
    rctx.restore();

    if (state.rainOn) {
      rctx.fillStyle = 'rgba(20, 36, 52, 0.18)';
      rctx.fillRect(0, 0, cw, ch);
    }

    const roadShift = ((roadDist * 0.085) % 1 + 1) % 1;
    const vpX = pivotX + steerShift * 0.4;
    const laneBotY = ch * 0.96;

    for (let s = 0; s < 3; s++) {
      const t = (roadShift + s / 3) % 1;
      const p = Math.pow(t, 2.25);
      const sy = p * laneBotY;
      const sh = 6 + p * 28;
      const grad = rctx.createLinearGradient(0, sy - sh, 0, sy + sh);
      grad.addColorStop(0, 'rgba(12, 18, 24, 0)');
      grad.addColorStop(0.5, `rgba(12, 18, 24, ${0.12 * sceneAlpha * Math.min(1, p * 2)})`);
      grad.addColorStop(1, 'rgba(12, 18, 24, 0)');
      rctx.fillStyle = grad;
      rctx.fillRect(0, sy - sh, cw, sh * 2);
    }

    const numMarks = 10;
    for (let i = 0; i < numMarks; i++) {
      const t = (((roadDist * 0.14 + i / numMarks) % 1) + 1) % 1;
      const p = Math.pow(t, 2.35);
      if (p < 0.05) continue;
      const pNext = Math.pow(Math.min(1, t + 0.025), 2.35);
      const y = p * laneBotY;
      const yN = pNext * laneBotY;
      const alpha = sceneAlpha * Math.min(1, p * 2.2) * (1 - Math.max(0, (p - 0.85) / 0.15));

      const yelX = vpX + (cw * 0.255 - vpX) * p;
      const rEdgeX = vpX + (cw * 0.715 - vpX) * p;
      const rEdgeXN = vpX + (cw * 0.715 - vpX) * pNext;
      const lEdgeX = vpX + (cw * -0.04 - vpX) * p;
      const lEdgeXN = vpX + (cw * -0.04 - vpX) * pNext;

      rctx.fillStyle = `rgba(255, 214, 92, ${0.72 * alpha})`;
      rctx.beginPath();
      rctx.arc(yelX, y, 0.9 + p * 2.8, 0, Math.PI * 2);
      rctx.fill();

      rctx.strokeStyle = `rgba(255, 255, 255, ${0.42 * alpha})`;
      rctx.lineWidth = 0.8 + p * 2.4;
      rctx.beginPath();
      rctx.moveTo(rEdgeX, y);
      rctx.lineTo(rEdgeXN, yN);
      rctx.moveTo(lEdgeX, y);
      rctx.lineTo(lEdgeXN, yN);
      rctx.stroke();
    }

    if (roadSpeed > 42) {
      const sAlpha = Math.min(0.26, (roadSpeed - 42) / 100);
      rctx.strokeStyle = `rgba(255, 255, 255, ${sAlpha})`;
      rctx.lineWidth = 1.3;
      for (let k = 0; k < 6; k++) {
        const t = (k / 6 + roadDist * 0.09) % 1;
        const side = k % 2 === 0 ? -1 : 1;
        const sy = ch * (0.14 + t * 0.7);
        const sx = side < 0 ? cw * (0.02 + t * 0.04) : cw * (0.98 - t * 0.04);
        rctx.beginPath();
        rctx.moveTo(sx, sy);
        rctx.lineTo(sx - side * (16 + t * 24), sy - 2 - t * 4);
        rctx.stroke();
      }
    }

    if (roadSpeed < -1) {
      const revGrad = rctx.createLinearGradient(0, ch * 0.5, 0, ch);
      revGrad.addColorStop(0, 'rgba(200, 235, 255, 0)');
      revGrad.addColorStop(1, `rgba(210, 240, 255, ${0.14 * sceneAlpha})`);
      rctx.fillStyle = revGrad;
      rctx.fillRect(0, ch * 0.5, cw, ch * 0.5);
    }

    rctx.restore();
  }

  function drawRearCamera() {
    if (!cctx || !camCanvas || state.screenTab !== 'camera') return;
    if (camW < 10 || camH < 10) {
      resizeCanvas();
      if (camW < 10 || camH < 10) return;
    }

    const labelEl = document.getElementById('cam-label');
    if (labelEl) {
      if (state.engineOn && state.gear === 'R') {
        labelEl.textContent = `倒車顯影 · R 檔 (${Math.round(Math.abs(roadSpeed))} km/h)`;
      } else {
        labelEl.textContent = state.engineOn ? `後方攝影機 · ${state.gear} 檔` : '後方攝影機 · 待機中';
      }
    }

    cctx.clearRect(0, 0, camW, camH);
    const wsImg = document.getElementById('windshield-img');

    if (wsImg && wsImg.complete && wsImg.naturalWidth) {
      const natW = wsImg.naturalWidth;
      const natH = wsImg.naturalHeight;
      const srcY = natH * 0.34;
      const srcH = natH * 0.26;
      const u = (((-zoomPhase) % 1) + 1) % 1;
      const smooth = u * u * (3 - 2 * u);
      const sBack = Math.pow(1.48, 0.5 + u * 0.5);
      const sFront = Math.pow(1.48, u * 0.5);
      const drawCamPhoto = (scale, alpha) => {
        cctx.save();
        cctx.globalAlpha = alpha;
        cctx.filter = 'brightness(0.76) contrast(1.1) saturate(0.75)';
        cctx.translate(camW * 0.5 - smoothedSteer * 0.25, camH * 0.14);
        cctx.scale(scale, scale);
        cctx.drawImage(wsImg, 0, srcY, natW, srcH, -camW * 0.5, -camH * 0.14, camW, camH);
        cctx.restore();
      };
      drawCamPhoto(sBack, 1.0);
      drawCamPhoto(sFront, smooth);
    } else {
      cctx.fillStyle = '#1b2028';
      cctx.fillRect(0, 0, camW, camH);
    }

    cctx.fillStyle = 'rgba(12, 16, 22, 0.28)';
    cctx.fillRect(0, 0, camW, camH);

    cctx.fillStyle = '#ded8ca';
    cctx.beginPath();
    cctx.ellipse(camW * 0.5, camH + camH * 0.16, camW * 0.58, camH * 0.24, 0, Math.PI, Math.PI * 2);
    cctx.fill();
    cctx.strokeStyle = 'rgba(180, 152, 114, 0.65)';
    cctx.lineWidth = 1.6;
    cctx.stroke();

    const bend = state.steerAngle * (camW * 0.0085);
    const botL = camW * 0.24;
    const botR = camW * 0.76;
    const topL = camW * 0.38 + bend;
    const topR = camW * 0.62 + bend;
    const topY = camH * 0.24;
    const botY = camH * 0.94;

    const ptOnCurve = (x0, x1, t) => {
      const cx = (x0 + x1) * 0.5 + bend * 0.35;
      const u = 1 - t;
      return [
        u * u * x0 + 2 * u * t * cx + t * t * x1,
        u * u * botY + 2 * u * t * ((botY + topY) * 0.5) + t * t * topY
      ];
    };

    const drawRail = (x0, x1) => {
      const segs = [
        { a: 0.0, b: 0.32, col: '#ff3b30', w: 3 },
        { a: 0.34, b: 0.66, col: '#ff9a2e', w: 2.5 },
        { a: 0.68, b: 1.0, col: '#22d37a', w: 2.2 }
      ];
      segs.forEach((s) => {
        cctx.strokeStyle = s.col;
        cctx.lineWidth = s.w;
        cctx.beginPath();
        for (let k = 0; k <= 8; k++) {
          const [px, py] = ptOnCurve(x0, x1, s.a + (s.b - s.a) * (k / 8));
          if (k === 0) cctx.moveTo(px, py);
          else cctx.lineTo(px, py);
        }
        cctx.stroke();
      });
    };
    drawRail(botL, topL);
    drawRail(botR, topR);

    [
      { t: 0.32, col: '#ff3b30', dash: [] },
      { t: 0.66, col: '#ff9a2e', dash: [5, 4] },
      { t: 0.99, col: '#22d37a', dash: [] }
    ].forEach((bar) => {
      const [lx, ly] = ptOnCurve(botL, topL, bar.t);
      const [rx, ry] = ptOnCurve(botR, topR, bar.t);
      cctx.save();
      cctx.strokeStyle = bar.col;
      cctx.lineWidth = 2;
      cctx.setLineDash(bar.dash);
      cctx.beginPath();
      cctx.moveTo(lx, ly);
      cctx.lineTo(rx, ry);
      cctx.stroke();
      cctx.restore();
    });

    if (state.engineOn && state.gear === 'R') {
      const pulse = (performance.now() * 0.0024) % 1;
      [0, 0.33, 0.66].forEach((off, idx) => {
        const phase = (pulse + off) % 1;
        const r = 10 + phase * 26;
        cctx.strokeStyle = idx === 0 ? `rgba(255, 69, 58, ${0.88 * (1 - phase)})` : `rgba(255, 154, 46, ${0.78 * (1 - phase)})`;
        cctx.lineWidth = 2.2;
        cctx.beginPath();
        cctx.arc(camW * 0.5, camH * 0.98, r, Math.PI * 1.18, Math.PI * 1.82);
        cctx.stroke();
      });
    }

    const vig = cctx.createRadialGradient(camW * 0.5, camH * 0.5, camW * 0.25, camW * 0.5, camH * 0.5, camW * 0.62);
    vig.addColorStop(0, 'rgba(0,0,0,0)');
    vig.addColorStop(1, 'rgba(0,0,0,0.48)');
    cctx.fillStyle = vig;
    cctx.fillRect(0, 0, camW, camH);
  }

  function addWasherSpray() {
    sprayFrames = 64;
    for (let i = 0; i < 120; i++) {
      const fromLeft = i % 2 === 0;
      const baseX = fromLeft ? cw * 0.34 : cw * 0.66;
      droplets.push({
        x: baseX + (Math.random() - 0.5) * cw * 0.44,
        y: ch * (0.16 + Math.random() * 0.6),
        r: 2.0 + Math.random() * 5.2,
        alpha: 0.6 + Math.random() * 0.38,
        foam: Math.random() < 0.4,
        vy: 0.16 + Math.random() * 0.45
      });
    }
    state.washerActive = true;
    state.autoWipeCount = Math.max(state.autoWipeCount, 3);
    wiperMoving = true;
    playSpraySound(1.1);
  }

  function pointInSweptArc(px, py, cx, cy, R, angleFrac) {
    const dx = px - cx;
    const dy = py - cy;
    const dist = Math.hypot(dx, dy);
    if (dist > R * 1.03 || dist < R * 0.12) return false;
    const ang = Math.atan2(dy, dx);
    const bladeAng = -0.14 - angleFrac * 2.0;
    return Math.abs(ang - bladeAng) < 0.24;
  }

  function drawWiperBlade(pivotX, pivotY, armLen, frac) {
    const ang = -0.14 - frac * 2.0;
    const tipX = pivotX + Math.cos(ang) * armLen;
    const tipY = pivotY + Math.sin(ang) * armLen;

    wctx.save();
    wctx.strokeStyle = 'rgba(18, 22, 28, 0.96)';
    wctx.lineWidth = Math.max(4, ch * 0.024);
    wctx.lineCap = 'round';
    wctx.beginPath();
    wctx.moveTo(pivotX, pivotY);
    wctx.lineTo(tipX, tipY);
    wctx.stroke();

    wctx.strokeStyle = 'rgba(210, 218, 230, 0.36)';
    wctx.lineWidth = 1.4;
    wctx.beginPath();
    wctx.moveTo(pivotX, pivotY);
    wctx.lineTo(tipX, tipY);
    wctx.stroke();

    const bStartX = pivotX + Math.cos(ang) * armLen * 0.34;
    const bStartY = pivotY + Math.sin(ang) * armLen * 0.34;
    wctx.strokeStyle = '#090b0f';
    wctx.lineWidth = Math.max(5, ch * 0.03);
    wctx.beginPath();
    wctx.moveTo(bStartX, bStartY);
    wctx.lineTo(tipX, tipY);
    wctx.stroke();
    wctx.restore();
  }

  function tickWindshield() {
    drawInfiniteRoad();
    drawRearCamera();
    wctx.clearRect(0, 0, cw, ch);

    if (state.rainOn && Math.random() < 0.72) {
      droplets.push({
        x: Math.random() * cw,
        y: Math.random() * ch * 0.85,
        r: 1.6 + Math.random() * 2.9,
        alpha: 0.45 + Math.random() * 0.38,
        foam: false,
        vy: 1.15 + Math.random() * 1.45
      });
      if (droplets.length > 300) droplets.splice(0, 25);
    }

    if (sprayFrames > 0) {
      sprayFrames--;
      const nozzles = [cw * 0.36, cw * 0.64];
      nozzles.forEach((nx, idx) => {
        const targetX = idx === 0 ? cw * 0.3 : cw * 0.7;
        const targetY = ch * 0.28;
        const grad = wctx.createLinearGradient(nx, ch * 0.94, targetX, targetY);
        grad.addColorStop(0, 'rgba(205, 244, 255, 0.9)');
        grad.addColorStop(0.45, 'rgba(165, 232, 255, 0.48)');
        grad.addColorStop(1, 'rgba(255, 255, 255, 0.0)');
        wctx.fillStyle = grad;
        wctx.beginPath();
        wctx.moveTo(nx - 3, ch * 0.94);
        wctx.lineTo(targetX - cw * 0.12, targetY);
        wctx.lineTo(targetX + cw * 0.12, targetY);
        wctx.lineTo(nx + 3, ch * 0.94);
        wctx.closePath();
        wctx.fill();

        for (let k = 0; k < 5; k++) {
          sprayParticles.push({
            x: nx + (Math.random() - 0.5) * 8,
            y: ch * 0.92,
            vx: (targetX - nx) / 14 + (Math.random() - 0.5) * 4.8,
            vy: (targetY - ch * 0.92) / 14 + (Math.random() - 0.5) * 2.6,
            life: 14 + Math.random() * 10
          });
        }
      });
    }

    sprayParticles = sprayParticles.filter((p) => {
      p.x += p.vx;
      p.y += p.vy;
      p.vy += 0.25;
      p.life--;
      wctx.fillStyle = `rgba(220, 246, 255, ${Math.max(0, p.life / 24)})`;
      wctx.beginPath();
      wctx.arc(p.x, p.y, 1.9 + Math.random() * 1.5, 0, Math.PI * 2);
      wctx.fill();
      return p.life > 0;
    });

    if (state.rainOn) {
      wctx.strokeStyle = 'rgba(215, 238, 255, 0.44)';
      wctx.lineWidth = 1.3;
      for (let i = 0; i < 20; i++) {
        const rx = Math.random() * cw;
        const ry = Math.random() * ch;
        wctx.beginPath();
        wctx.moveTo(rx, ry);
        wctx.lineTo(rx - 4, ry + 18);
        wctx.stroke();
      }
    }

    const speed = state.wiperMode === 2 ? 0.068 : state.wiperMode === 1 ? 0.025 : 0.048;
    const isParking = state.wiperMode === 0 && state.autoWipeCount === 0;
    const shouldMove = state.wiperMode > 0 || state.autoWipeCount > 0 || wiperAngle > 0.001;
    if (shouldMove) {
      if (isParking) {
        wiperPauseFrames = 0;
        wiperDir = -1;
      }
      if (wiperPauseFrames > 0) {
        wiperPauseFrames--;
      } else {
        wiperAngle += wiperDir * speed;
        if (wiperAngle >= 1) {
          wiperAngle = 1;
          wiperDir = -1;
          if (!isParking && lastSwishSide !== 1) { playWiperSwish(); lastSwishSide = 1; }
        } else if (wiperAngle <= 0) {
          wiperAngle = 0;
          wiperDir = 1;
          lastSwishSide = 0;
          if (state.autoWipeCount > 0) {
            state.autoWipeCount--;
            if (state.autoWipeCount === 0) state.washerActive = false;
          }
          if (state.wiperMode === 0 && state.autoWipeCount === 0) {
            wiperMoving = false;
            wiperPauseFrames = 0;
            state.washerActive = false;
          } else if (state.wiperMode === 1 && state.autoWipeCount === 0) {
            wiperPauseFrames = 30;
          }
        }
      }
    } else {
      wiperAngle = 0;
      wiperDir = 1;
      wiperMoving = false;
      wiperPauseFrames = 0;
      state.washerActive = false;
    }

    const p1x = cw * 0.36, p2x = cw * 0.69, py = ch * 0.99;
    const armLen = Math.min(cw * 0.29, ch * 0.88);
    droplets = droplets.filter((d) => {
      d.y += d.vy;
      if (shouldMove && (pointInSweptArc(d.x, d.y, p1x, py, armLen, wiperAngle) ||
          pointInSweptArc(d.x, d.y, p2x, py, armLen, wiperAngle))) {
        return false;
      }
      wctx.fillStyle = d.foam
        ? `rgba(238, 250, 255, ${d.alpha * 0.82})`
        : `rgba(195, 232, 255, ${d.alpha * 0.72})`;
      wctx.beginPath();
      wctx.arc(d.x, d.y, d.r, 0, Math.PI * 2);
      wctx.fill();
      wctx.fillStyle = `rgba(255, 255, 255, ${d.alpha * 0.92})`;
      wctx.beginPath();
      wctx.arc(d.x - d.r * 0.3, d.y - d.r * 0.3, d.r * 0.3, 0, Math.PI * 2);
      wctx.fill();
      return d.y < ch + 10;
    });

    drawWiperBlade(p1x, py, armLen, wiperAngle);
    drawWiperBlade(p2x, py, armLen, wiperAngle);
    requestAnimationFrame(tickWindshield);
  }

  /* =========================================================
     UI RENDERING
     ========================================================= */
  function render() {
    const cockpit = document.getElementById('cockpit-root');
    if (cockpit) {
      cockpit.classList.toggle('engine-off', !state.engineOn);
      MOOD_PRESETS.forEach((m) => cockpit.classList.remove(`mood-${m.id}`));
      cockpit.classList.add(`mood-${MOOD_PRESETS[state.moodIndex].id}`);
    }

    document.getElementById('hud-engine-dot').classList.toggle('on', state.engineOn);
    document.getElementById('splitdoor-hud').classList.toggle('open', state.splitDoorsOpen);

    const btnEngine = document.getElementById('btn-engine');
    btnEngine.classList.toggle('running', state.engineOn);
    btnEngine.classList.toggle('start-invite', !state.engineOn);
    btnEngine.setAttribute('aria-label', state.engineOn ? 'ENGINE 運行中，點擊 STOP 熄火' : 'ENGINE 已熄火，點擊 START 發動');

    const shifter = document.getElementById('mini-shifter');
    shifter.classList.toggle('active', state.engineOn);
    shifter.textContent = state.gear;

    document.querySelectorAll('.gear-pill').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.gear === state.gear);
    });
    document.getElementById('cluster-gear').textContent = state.gear;

    // R55 Single Tachometer Needle (0..8 x1000 RPM)
    const rpmDeg = state.engineOn
      ? (state.gear === 'D' ? (state.sportMode ? 18 : -18) : state.gear === 'R' ? -52 : (state.sportMode ? -68 : -84))
      : -122;
    document.getElementById('needle-rpm').style.transform = `rotate(${rpmDeg}deg)`;

    const wsImg = document.getElementById('windshield-img');
    if (Math.abs(roadSpeed) < 0.2) {
      wsImg.style.transform = `scale(1) rotate(${(state.steerAngle * 0.03).toFixed(2)}deg)`;
    }
    document.getElementById('fog-beam').classList.toggle('on', state.engineOn && state.fogLightOn);
    document.getElementById('sport-tint').classList.toggle('on', state.engineOn && state.sportMode);
    document.getElementById('sunglasses-tint').classList.toggle('on', state.sunglassesOn);
    document.getElementById('flashlight-beam').classList.toggle('on', state.flashlightOn);
    document.getElementById('win-edge-l').classList.toggle('open', state.windowLeftOpen);
    document.getElementById('win-edge-r').classList.toggle('open', state.windowRightOpen);

    // R55 Single-Zone MINI-Wing Climate Control
    const on = state.engineOn && state.climatePower;
    const tempLcd = document.getElementById('lcd-temp');
    tempLcd.textContent = on ? `${state.cabinTemp}°C` : '--°';
    tempLcd.classList.toggle('off', !on);

    document.getElementById('lcd-auto').classList.toggle('auto-on', on && state.autoMode);
    document.getElementById('lcd-ac').classList.toggle('ac-on', on && state.acOn);
    document.getElementById('btn-auto').classList.toggle('active', on && state.autoMode);
    document.getElementById('btn-ac').classList.toggle('on-blue', on && state.acOn);
    document.getElementById('btn-recirc').classList.toggle('on-amber', state.engineOn && state.recirc);
    document.getElementById('btn-fdefrost').classList.toggle('on-amber', state.engineOn && state.frontDefrost);
    document.getElementById('btn-rdefrost').classList.toggle('on-amber', state.engineOn && state.rearDefrost);
    document.getElementById('btn-rain').classList.toggle('on-blue', state.rainOn);
    document.getElementById('btn-hazard').classList.toggle('blinking', state.hazardOn);

    document.querySelectorAll('#fan-bars .fan-bar').forEach((b, idx) => {
      b.classList.toggle('lit', on && idx < state.fanLevel);
    });
    const coolFlow = on && state.fanLevel > 0;
    document.getElementById('ac-breeze-bar').classList.toggle('on', coolFlow);
    document.getElementById('passenger-vent-tag').classList.toggle('on', coolFlow);
    document.getElementById('passenger-vent-tag').textContent = `❄ ${state.cabinTemp}°C · ${state.fanLevel}格`;
    updateFanAudio();

    // 5 Chrome Aircraft Toggle Switches
    document.getElementById('tog-win-l').classList.toggle('active-blue', state.windowLeftOpen);
    document.getElementById('tog-win-r').classList.toggle('active-blue', state.windowRightOpen);
    document.getElementById('tog-fog').classList.toggle('active', state.engineOn && state.fogLightOn);
    document.getElementById('tog-lock').classList.toggle('active', state.doorsLocked);
    document.getElementById('tog-barn').classList.toggle('active', state.splitDoorsOpen);

    // Center Speedo Tell-Tales
    document.getElementById('tell-fog').classList.toggle('on-green', state.engineOn && state.fogLightOn);
    document.getElementById('tell-lock').classList.toggle('on-amber', state.doorsLocked);

    // Lower Console SPORT + Mood Light
    document.getElementById('btn-sport').classList.toggle('active', state.engineOn && state.sportMode);
    const mood = MOOD_PRESETS[state.moodIndex];
    const moodBtn = document.getElementById('btn-mood');
    moodBtn.classList.toggle('active', mood.id !== 'off');
    moodBtn.textContent = mood.id === 'off' ? '氛圍燈:關' : `燈·${mood.label.slice(0, 2)}`;

    // Clubman Vehicle Status Diagram
    const diag = document.getElementById('mini-diagram-box');
    diag.classList.toggle('doors-open', state.splitDoorsOpen);
    diag.classList.toggle('fog-on', state.engineOn && state.fogLightOn);
    diag.classList.toggle('win-l-open', state.windowLeftOpen);
    diag.classList.toggle('win-r-open', state.windowRightOpen);
    document.getElementById('veh-mode').textContent = state.sportMode ? 'SPORT' : 'NORMAL';
    document.getElementById('veh-doors').textContent =
      state.splitDoorsOpen ? '尾門開' : (state.doorsLocked ? '已上鎖' : '尾門關');
    document.getElementById('veh-angle').textContent = `${Math.round(state.steerAngle)}°`;

    document.getElementById('sig-l').classList.toggle('active', state.engineOn && state.signal === 'L');
    document.getElementById('sig-r').classList.toggle('active', state.engineOn && state.signal === 'R');
    syncBlinkerTimer();
    syncReverseBeep();
    syncRadioTimer();

    const wiperNames = ['雨刷: 關', '雨刷: 慢', '雨刷: 快'];
    document.getElementById('stalk-status').textContent = state.washerActive ? '噴水清潔中!' : wiperNames[state.wiperMode];
    document.getElementById('stalk-down').classList.toggle('active', state.engineOn && state.wiperMode > 0);
    document.getElementById('cluster-sub').textContent =
      state.washerActive ? 'WASH' : state.wiperMode > 0 ? `WIPER ${state.wiperMode}` : (state.sportMode && state.engineOn ? 'SPORT' : (on ? `${state.cabinTemp}°C` : 'MINI'));

    document.getElementById('steering-wheel').style.transform = `rotate(${state.steerAngle}deg)`;
    document.getElementById('upper-secret-box').classList.toggle('open', state.upperBoxOpen);
    document.getElementById('panel-right').classList.toggle('gb-open', state.gloveboxOpen);
    document.getElementById('gb-sun').classList.toggle('active', state.sunglassesOn);
    document.getElementById('gb-flash').classList.toggle('active', state.flashlightOn);

    document.getElementById('home-ac').textContent = on ? `${state.cabinTemp}°C · ${state.fanLevel}格` : '已關閉';
    document.getElementById('home-gear').textContent = `${state.gear} 檔`;
    document.getElementById('home-doors').textContent = state.splitDoorsOpen ? '對開尾門已開' : (state.doorsLocked ? '中控已上鎖' : '尾門已關');
    document.getElementById('home-engine').textContent = state.engineOn ? (state.sportMode ? 'SPORT 啟動' : '已啟動') : '未點火';
    document.getElementById('nav-arrow').setAttribute('transform', `translate(150, 56) rotate(${state.steerAngle * 0.7})`);

    document.querySelectorAll('.screen-tab').forEach((t) => {
      t.classList.toggle('active', t.dataset.tab === state.screenTab);
    });
    document.querySelectorAll('.screen-pane').forEach((p) => {
      p.classList.toggle('active', p.id === `pane-${state.screenTab}`);
    });
    if (state.screenTab === 'camera') {
      requestAnimationFrame(resizeCanvas);
    }

    const tr = TRACKS[state.radioTrack];
    document.getElementById('radio-station').textContent = tr.name;
    document.getElementById('radio-sub').textContent = tr.sub;
    document.getElementById('radio-play').textContent = state.engineOn && state.radioPlaying ? '⏸' : '▶';
    document.getElementById('radio-play').classList.toggle('active', state.engineOn && state.radioPlaying);
  }

  /* =========================================================
     ACTIONS & EVENTS
     ========================================================= */
  function requireEngine(actionLabel) {
    if (state.engineOn) return true;
    playLockedChime();
    const btnEngine = document.getElementById('btn-engine');
    if (btnEngine) {
      btnEngine.classList.remove('hint-flash');
      void btnEngine.offsetWidth;
      btnEngine.classList.add('hint-flash');
      setTimeout(() => btnEngine.classList.remove('hint-flash'), 950);
    }
    showToast(`🔑 請先按方向盤旁「START ENGINE」發動引擎，才能${actionLabel}！`);
    return false;
  }

  function toggleSplitDoors() {
    if (state.engineOn && (state.gear === 'D' || state.gear === 'R')) {
      playLockedChime();
      showToast('⚠ 行駛中請先切回 P 檔，再打開對開尾門喔！');
      return;
    }
    state.splitDoorsOpen = !state.splitDoorsOpen;
    state.screenTab = 'clubman';
    playSplitDoorSound(state.splitDoorsOpen);
    showToast(state.splitDoorsOpen ? '🚪 Clubman 經典對開式尾門已打開！' : '🚪 對開式尾門已關妥');
    render();
  }

  function cycleMoodLight() {
    if (!requireEngine('切換車室氛圍燈')) return;
    state.moodIndex = (state.moodIndex + 1) % MOOD_PRESETS.length;
    const mood = MOOD_PRESETS[state.moodIndex];
    playClick(mood.id === 'off' ? 440 : 980, 0.05, 0.18);
    showToast(mood.id === 'off' ? '💡 車室氛圍燈已關閉' : `✨ MINI 車室氛圍燈：${mood.label}`);
    render();
  }

  function triggerWasherUp() {
    if (!requireEngine('噴水清潔')) return;
    const arm = document.getElementById('stalk-arm');
    const btnUp = document.getElementById('stalk-up');
    arm.classList.remove('flick-down');
    arm.classList.add('flick-up');
    btnUp.classList.add('flash');
    addWasherSpray();
    render();
    showToast('💦 撥桿往上！前擋風玻璃噴水＋雨刷清潔');
    setTimeout(() => {
      arm.classList.remove('flick-up');
      btnUp.classList.remove('flash');
    }, 360);
  }

  function triggerWiperDown() {
    if (!requireEngine('開雨刷')) return;
    const arm = document.getElementById('stalk-arm');
    arm.classList.remove('flick-up');
    arm.classList.add('flick-down');
    state.wiperMode = (state.wiperMode + 1) % 3;
    if (state.wiperMode === 1) {
      state.washerActive = false;
      playClick(760 + state.wiperMode * 160, 0.06, 0.2);
      wiperMoving = true;
      wiperPauseFrames = 0;
      showToast('撥桿往下（第 1 下）：🌧 雨刷慢刷');
    } else if (state.wiperMode === 2) {
      state.washerActive = false;
      playClick(760 + state.wiperMode * 160, 0.06, 0.2);
      wiperMoving = true;
      wiperPauseFrames = 0;
      showToast('撥桿往下（第 2 下）：🌧 雨刷快刷');
    } else {
      state.autoWipeCount = 0;
      state.washerActive = false;
      sprayFrames = 0;
      sprayParticles = [];
      wiperPauseFrames = 0;
      wiperMoving = false;
      if (wiperAngle > 0.001) wiperDir = -1;
      stopSprayNow();
      playClick(420, 0.05, 0.14);
      showToast('撥桿往下（第 3 下）：雨刷已停止');
    }
    render();
    setTimeout(() => arm.classList.remove('flick-down'), 260);
  }

  function bindEvents() {
    document.getElementById('rotate-dismiss').addEventListener('click', () => {
      document.body.classList.add('ignore-portrait');
      resizeCanvas();
    });

    // R55 START/STOP ENGINE Button
    document.getElementById('btn-engine').addEventListener('click', () => {
      state.engineOn = !state.engineOn;
      if (state.engineOn) {
        playEngineStart();
        showToast('🚗 MINI 引擎啟動！準備享受 Go-Kart 駕馭樂趣');
      } else {
        state.gear = 'P';
        state.sportMode = false;
        state.fogLightOn = false;
        state.climatePower = false;
        state.autoMode = false;
        state.acOn = false;
        state.fanLevel = 0;
        state.recirc = false;
        state.frontDefrost = false;
        state.rearDefrost = false;
        state.prevClimateBeforeDefrost = null;
        state.autoStartedClimateByAC = false;
        state.signal = null;
        state.wiperMode = 0;
        state.autoWipeCount = 0;
        state.washerActive = false;
        sprayFrames = 0;
        sprayParticles = [];
        wiperPauseFrames = 0;
        wiperMoving = false;
        if (wiperAngle > 0.001) wiperDir = -1;
        state.radioPlaying = false;
        state.steerAngle = 0;
        stopFanNodeNow();
        stopRadioNow();
        stopSprayNow();
        stopEngineHumNow();
        playClick(300, 0.16, 0.24);
        showToast('引擎已熄火，所有系統已關閉並切回 P 檔');
      }
      render();
    });

    // 12 o'clock Hazard Triangle Crown on Center Speedo
    document.getElementById('btn-hazard').addEventListener('click', () => {
      state.hazardOn = !state.hazardOn;
      playClick(760, 0.06, 0.2);
      showToast(state.hazardOn ? '⚠ 雙黃警示燈開啟' : '雙黃警示燈關閉');
      render();
    });

    // R55 Single-Zone MINI-Wing Auto Climate Control
    document.getElementById('btn-auto').addEventListener('click', () => {
      if (!requireEngine('開啟空調')) return;
      state.prevClimateBeforeDefrost = null;
      state.autoStartedClimateByAC = false;
      if (state.autoMode && state.climatePower && state.cabinTemp === 23 && state.fanLevel === 2) {
        state.climatePower = false;
        state.autoMode = false;
        state.acOn = false;
        state.fanLevel = 0;
        state.frontDefrost = false;
        stopFanNodeNow();
        playClick(460, 0.07, 0.16);
        showToast('空調已關閉');
      } else {
        state.climatePower = true;
        state.autoMode = true;
        state.acOn = true;
        state.cabinTemp = 23;
        state.fanLevel = 2;
        playChime([659.25, 880, 1174.66], 0.18);
        showToast('❄ AUTO 恆溫空調開啟：23°C · 風量 2 格');
      }
      render();
    });

    document.getElementById('temp-minus').addEventListener('click', () => {
      if (!requireEngine('調整溫度')) return;
      state.climatePower = true; state.autoMode = false;
      if (state.fanLevel === 0) state.fanLevel = 2;
      state.cabinTemp = Math.max(16, state.cabinTemp - 1);
      playClick(700, 0.045, 0.18); render();
    });
    document.getElementById('temp-plus').addEventListener('click', () => {
      if (!requireEngine('調整溫度')) return;
      state.climatePower = true; state.autoMode = false;
      if (state.fanLevel === 0) state.fanLevel = 2;
      state.cabinTemp = Math.min(28, state.cabinTemp + 1);
      playClick(940, 0.045, 0.18); render();
    });

    document.getElementById('btn-ac').addEventListener('click', () => {
      if (!requireEngine('開啟冷氣')) return;
      playClick(920, 0.055, 0.2);
      if (!state.climatePower) {
        state.climatePower = true;
        state.acOn = true;
        state.autoStartedClimateByAC = true;
        if (state.fanLevel === 0) state.fanLevel = 2;
      } else {
        state.acOn = !state.acOn;
        if (!state.acOn && state.autoStartedClimateByAC && !state.autoMode && !state.frontDefrost) {
          state.climatePower = false;
          state.fanLevel = 0;
          state.autoStartedClimateByAC = false;
          stopFanNodeNow();
        }
      }
      showToast(state.acOn ? '❄ A/C 冷氣開啟' : 'A/C 冷氣關閉');
      render();
    });

    document.getElementById('btn-recirc').addEventListener('click', () => {
      if (!requireEngine('切換循環')) return;
      state.recirc = !state.recirc;
      playClick(state.recirc ? 820 : 480, 0.05, 0.16);
      showToast(state.recirc ? '車內循環開啟' : '車外空氣循環（已切換）');
      render();
    });

    document.getElementById('btn-fdefrost').addEventListener('click', () => {
      if (!requireEngine('開啟前除霧')) return;
      state.frontDefrost = !state.frontDefrost;
      if (state.frontDefrost) {
        state.prevClimateBeforeDefrost = {
          climatePower: state.climatePower,
          fanLevel: state.fanLevel,
          autoMode: state.autoMode,
          acOn: state.acOn
        };
        state.climatePower = true;
        state.autoMode = false;
        if (state.fanLevel < 4) state.fanLevel = 4;
        playClick(860, 0.05, 0.18);
        showToast('前擋除霧開啟（風量提升至 4 格以上）');
      } else {
        const prev = state.prevClimateBeforeDefrost;
        state.prevClimateBeforeDefrost = null;
        if (prev) {
          state.climatePower = prev.climatePower;
          state.fanLevel = prev.fanLevel;
          state.autoMode = prev.autoMode;
          state.acOn = prev.acOn;
        } else {
          state.climatePower = false;
          state.fanLevel = 0;
          state.autoMode = false;
          state.acOn = false;
        }
        if (!state.climatePower || state.fanLevel === 0) stopFanNodeNow();
        stopHtmlSfx();
        playClick(440, 0.05, 0.14);
        showToast('前擋除霧關閉（風扇音效已停止）');
      }
      render();
    });

    document.getElementById('btn-rdefrost').addEventListener('click', () => {
      if (!requireEngine('開啟後除霧')) return;
      state.rearDefrost = !state.rearDefrost;
      if (!state.rearDefrost) {
        stopHtmlSfx();
        playClick(420, 0.05, 0.12);
        showToast('後擋除霧關閉');
      } else {
        playClick(800, 0.05, 0.18);
        showToast('後擋除霧開啟');
      }
      render();
    });

    document.getElementById('btn-rain').addEventListener('click', () => {
      state.rainOn = !state.rainOn;
      playClick(680, 0.06, 0.18);
      showToast(state.rainOn ? '🌧 開始下雨了！發動後可撥動雨刷' : '☀ 天氣放晴囉');
      render();
    });

    document.getElementById('btn-audio-short').addEventListener('click', () => {
      if (!requireEngine('開啟音響')) return;
      state.screenTab = 'radio';
      state.radioPlaying = !state.radioPlaying;
      syncRadioTimer();
      playClick(state.radioPlaying ? 960 : 480, 0.05, 0.16);
      showToast(state.radioPlaying ? '🎵 MINI 音響播放中' : '音響已停止');
      render();
    });

    document.getElementById('fan-minus').addEventListener('click', () => {
      if (!requireEngine('調整風量')) return;
      state.autoMode = false;
      state.prevClimateBeforeDefrost = null;
      state.fanLevel = Math.max(0, state.fanLevel - 1);
      if (state.fanLevel === 0) {
        state.climatePower = false;
        state.autoStartedClimateByAC = false;
        stopFanNodeNow();
      }
      playClick(640, 0.05, 0.16);
      showToast(state.fanLevel === 0 ? '風量已關閉' : `風量：${state.fanLevel} 格`);
      render();
    });
    document.getElementById('fan-plus').addEventListener('click', () => {
      if (!requireEngine('調整風量')) return;
      state.climatePower = true; state.autoMode = false;
      state.prevClimateBeforeDefrost = null;
      state.fanLevel = Math.min(7, state.fanLevel + 1);
      playClick(960, 0.05, 0.18);
      showToast(`風量：${state.fanLevel} 格`);
      render();
    });

    // 5 Iconic R55 Chrome Aircraft Toggle Switches
    document.getElementById('tog-win-l').addEventListener('click', () => {
      if (!requireEngine('操作電動窗')) return;
      state.windowLeftOpen = !state.windowLeftOpen;
      playToggleSnap(state.windowLeftOpen);
      playWindowMotor(state.windowLeftOpen);
      showToast(state.windowLeftOpen ? '🪟 撥桿往下：駕駛座車窗已降下' : '🪟 撥桿往上：駕駛座車窗已關上');
      render();
    });

    document.getElementById('tog-win-r').addEventListener('click', () => {
      if (!requireEngine('操作電動窗')) return;
      state.windowRightOpen = !state.windowRightOpen;
      playToggleSnap(state.windowRightOpen);
      playWindowMotor(state.windowRightOpen);
      showToast(state.windowRightOpen ? '🪟 撥桿往下：副駕車窗已降下' : '🪟 撥桿往上：副駕車窗已關上');
      render();
    });

    document.getElementById('tog-fog').addEventListener('click', () => {
      if (!requireEngine('開啟前霧燈')) return;
      state.fogLightOn = !state.fogLightOn;
      playToggleSnap(state.fogLightOn);
      showToast(state.fogLightOn ? '💡 前霧燈撥桿開啟！照亮前方路面' : '💡 前霧燈已關閉');
      render();
    });

    document.getElementById('tog-lock').addEventListener('click', () => {
      state.doorsLocked = !state.doorsLocked;
      playDoorLock(state.doorsLocked);
      showToast(state.doorsLocked ? '🔒 中控鎖已上鎖' : '🔓 中控鎖已解鎖');
      render();
    });

    document.getElementById('tog-barn').addEventListener('click', toggleSplitDoors);
    document.getElementById('mini-diagram-box').addEventListener('click', toggleSplitDoors);

    // Gears + SPORT + Mood Light
    document.querySelectorAll('.gear-pill').forEach((btn) => {
      btn.addEventListener('click', () => {
        const nextGear = btn.dataset.gear;
        if (!state.engineOn) {
          if (nextGear === 'P') {
            showToast('目前已在 P 駐車檔（未點火）');
            return;
          }
          requireEngine(`打入 ${nextGear} 檔開車`);
          return;
        }
        state.gear = nextGear;
        playClick(560, 0.07, 0.22);
        let doorNote = '';
        if ((state.gear === 'D' || state.gear === 'R') && state.splitDoorsOpen) {
          state.splitDoorsOpen = false;
          playSplitDoorSound(false);
          doorNote = '（已自動關妥對開尾門）';
        }
        if (state.gear === 'R') {
          state.screenTab = 'camera';
          showToast(`已切換到 R 倒車檔 · 倒車顯影啟動${doorNote}`);
        } else if (state.gear === 'D') {
          showToast(`已切換到 D 前進檔，出發兜風囉！${doorNote}`);
        } else if (state.gear === 'N') {
          showToast('已切換到 N 空檔');
        } else {
          showToast('已切回 P 駐車檔');
        }
        render();
      });
    });

    document.getElementById('btn-sport').addEventListener('click', () => {
      if (!requireEngine('切換 SPORT 模式')) return;
      state.sportMode = !state.sportMode;
      playChime(state.sportMode ? [587.33, 880, 1174.66] : [659.25, 523.25], 0.16);
      showToast(state.sportMode ? '🏁 MINI SPORT 運動模式啟動！提速與聲浪升級' : '已切回一般 NORMAL 駕駛模式');
      render();
    });

    document.getElementById('btn-mood').addEventListener('click', cycleMoodLight);
    document.getElementById('overhead-mood-btn').addEventListener('click', cycleMoodLight);

    document.querySelectorAll('.screen-tab').forEach((tab) => {
      tab.addEventListener('click', () => {
        state.screenTab = tab.dataset.tab;
        playClick(1080, 0.04, 0.18);
        render();
      });
    });

    document.getElementById('radio-play').addEventListener('click', () => {
      if (!requireEngine('播放音樂')) return;
      state.radioPlaying = !state.radioPlaying;
      syncRadioTimer();
      playClick(state.radioPlaying ? 880 : 480, 0.05, 0.16);
      showToast(state.radioPlaying ? '🎵 音樂播放中' : '音樂已暫停');
      render();
    });
    document.getElementById('radio-next').addEventListener('click', () => {
      if (!requireEngine('切換頻道')) return;
      state.radioTrack = (state.radioTrack + 1) % TRACKS.length;
      playClick(1020, 0.05, 0.18);
      render();
    });

    document.getElementById('sig-l').addEventListener('click', () => {
      if (!requireEngine('開啟左轉燈')) return;
      state.signal = state.signal === 'L' ? null : 'L';
      if (!state.signal && !state.hazardOn) playClick(460, 0.04, 0.12);
      showToast(state.signal === 'L' ? '◀ 左轉方向燈' : '左轉方向燈關閉');
      render();
    });
    document.getElementById('sig-r').addEventListener('click', () => {
      if (!requireEngine('開啟右轉燈')) return;
      state.signal = state.signal === 'R' ? null : 'R';
      if (!state.signal && !state.hazardOn) playClick(460, 0.04, 0.12);
      showToast(state.signal === 'R' ? '▶ 右轉方向燈' : '右轉方向燈關閉');
      render();
    });

    document.getElementById('stalk-up').addEventListener('click', triggerWasherUp);
    document.getElementById('stalk-down').addEventListener('click', triggerWiperDown);

    const stalkBox = document.getElementById('stalk-assembly');
    let stalkStartY = null;
    stalkBox.addEventListener('pointerdown', (e) => { stalkStartY = e.clientY; });
    stalkBox.addEventListener('pointermove', (e) => {
      if (stalkStartY === null) return;
      const dy = e.clientY - stalkStartY;
      if (dy < -24) { stalkStartY = null; triggerWasherUp(); }
      else if (dy > 24) { stalkStartY = null; triggerWiperDown(); }
    });
    ['pointerup', 'pointercancel', 'pointerleave'].forEach((ev) => {
      stalkBox.addEventListener(ev, () => { stalkStartY = null; });
    });

    const wheel = document.getElementById('steering-wheel');
    let dragStartX = null;
    let startAngle = 0;
    wheel.addEventListener('pointerdown', (e) => {
      if (e.target.closest('#horn-btn')) return;
      if (!requireEngine('轉動方向盤')) return;
      dragStartX = e.clientX;
      startAngle = state.steerAngle;
      wheel.setPointerCapture?.(e.pointerId);
    });
    wheel.addEventListener('pointermove', (e) => {
      if (dragStartX === null) return;
      const dx = e.clientX - dragStartX;
      state.steerAngle = Math.max(-45, Math.min(45, startAngle + dx * 0.65));
      wheel.style.transform = `rotate(${state.steerAngle}deg)`;
      document.getElementById('veh-angle').textContent = `${Math.round(state.steerAngle)}°`;
      document.getElementById('nav-arrow').setAttribute('transform', `translate(150, 56) rotate(${state.steerAngle * 0.7})`);
    });
    const endWheel = () => {
      if (dragStartX === null) return;
      dragStartX = null;
      state.steerAngle = 0;
      render();
    };
    wheel.addEventListener('pointerup', endWheel);
    wheel.addEventListener('pointercancel', endWheel);

    document.getElementById('horn-btn').addEventListener('click', (e) => {
      e.stopPropagation();
      playHorn();
      showToast('📢 叭叭！（MINI 雙音喇叭）');
    });

    // Authentic 2013 MINI R55 Openable Upper Secret Compartment (上層隱藏置物盒)
    document.getElementById('upper-open-btn').addEventListener('click', () => {
      state.upperBoxOpen = true;
      playGloveboxSound(true);
      showToast('✨ 發現 MINI 隱藏上層置物盒！點裡面小寶物看看');
      render();
    });
    document.getElementById('upper-close-btn').addEventListener('click', () => {
      state.upperBoxOpen = false;
      playGloveboxSound(false);
      showToast('上層置物盒已關妥');
      render();
    });
    document.getElementById('ub-key').addEventListener('click', () => {
      playDoorLock(false);
      setTimeout(() => playChime([880, 1174.66], 0.14), 120);
      showToast('🔑 找到 MINI 經典圓形備用鑰匙！');
    });
    document.getElementById('ub-candy').addEventListener('click', () => {
      playChime([523.25, 659.25, 783.99, 1046.5], 0.15);
      showToast('🍬 偷吃一顆倫敦水果糖，開車心情超好！');
    });
    document.getElementById('ub-cam').addEventListener('click', () => {
      playClick(1420, 0.04, 0.25);
      setTimeout(() => playClick(680, 0.05, 0.18), 75);
      const fl = document.getElementById('camera-flash');
      if (fl) {
        fl.classList.remove('snap');
        void fl.offsetWidth;
        fl.classList.add('snap');
      }
      showToast('📸 喀嚓！拍下海邊公路兜風紀念照！');
    });

    document.getElementById('glovebox-open-btn').addEventListener('click', () => {
      state.gloveboxOpen = true;
      playGloveboxSound(true);
      showToast('手套箱已打開！點裡面的寶貝看看');
      render();
    });
    document.getElementById('glovebox-close-btn').addEventListener('click', () => {
      state.gloveboxOpen = false;
      playGloveboxSound(false);
      showToast('手套箱已關上');
      render();
    });

    document.getElementById('gb-sun').addEventListener('click', () => {
      state.sunglassesOn = !state.sunglassesOn;
      playClick(1080, 0.05, 0.2);
      showToast(state.sunglassesOn ? '🕶 戴上太陽眼鏡，陽光變柔和囉' : '收起太陽眼鏡');
      render();
    });
    document.getElementById('gb-flash').addEventListener('click', () => {
      state.flashlightOn = !state.flashlightOn;
      playClick(760, 0.06, 0.22);
      showToast(state.flashlightOn ? '🔦 手電筒打開！照亮前方' : '手電筒關閉');
      render();
    });
    document.getElementById('gb-bear').addEventListener('click', () => {
      playSqueak();
      showToast('🧸 小熊：「哈囉 MINI 小司機！繫好安全帶出發囉！」');
    });
    document.getElementById('gb-tissue').addEventListener('click', () => {
      playSpraySound(0.26);
      const t = document.getElementById('floating-tissue');
      t.classList.remove('pop');
      void t.offsetWidth;
      t.classList.add('pop');
      showToast('🧻 抽了一張面紙');
    });
    document.getElementById('gb-map').addEventListener('click', () => {
      state.screenTab = 'nav';
      playChime([523.25, 783.99], 0.16);
      showToast('🗺 中控螢幕已切換到探險地圖');
      render();
    });

    const updateClock = () => {
      const now = new Date();
      document.getElementById('home-clock').textContent =
        `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
    };
    updateClock();
    setInterval(updateClock, 15000);

    if ('serviceWorker' in navigator && /^https?:/.test(location.protocol)) {
      navigator.serviceWorker.register('./sw.js').catch(() => {});
    }
  }

  function buildGiantSpeedoDial() {
    const layer = document.getElementById('speedo-ticks-layer');
    if (!layer) return;
    const ns = 'http://www.w3.org/2000/svg';
    const cx = 160, cy = 160;
    for (let kmh = 0; kmh <= 240; kmh += 10) {
      const deg = -135 + (kmh / 240) * 270;
      const rad = (deg - 90) * (Math.PI / 180);
      const isMajor = kmh % 20 === 0;
      const rOut = 141.5;
      const rIn = isMajor ? 134 : 137;
      const line = document.createElementNS(ns, 'line');
      line.setAttribute('x1', (cx + Math.cos(rad) * rIn).toFixed(1));
      line.setAttribute('y1', (cy + Math.sin(rad) * rIn).toFixed(1));
      line.setAttribute('x2', (cx + Math.cos(rad) * rOut).toFixed(1));
      line.setAttribute('y2', (cy + Math.sin(rad) * rOut).toFixed(1));
      line.setAttribute('stroke', isMajor ? '#f3e3cc' : 'rgba(235, 215, 188, 0.52)');
      line.setAttribute('stroke-width', isMajor ? '2.2' : '1.2');
      line.setAttribute('stroke-linecap', 'round');
      layer.appendChild(line);

      if (isMajor && kmh !== 120) {
        const rTxt = 125.5;
        const txt = document.createElementNS(ns, 'text');
        txt.setAttribute('x', (cx + Math.cos(rad) * rTxt).toFixed(1));
        txt.setAttribute('y', (cy + Math.sin(rad) * rTxt + 3.0).toFixed(1));
        txt.setAttribute('text-anchor', 'middle');
        txt.setAttribute('fill', kmh % 40 === 0 ? '#f8ebd8' : 'rgba(238, 220, 196, 0.72)');
        txt.setAttribute('font-size', kmh % 40 === 0 ? '8.8' : '7.0');
        txt.setAttribute('font-weight', '800');
        txt.setAttribute('font-family', 'system-ui, sans-serif');
        txt.textContent = String(kmh);
        layer.appendChild(txt);
      }
    }
  }

  buildGiantSpeedoDial();
  bindEvents();
  render();
  requestAnimationFrame(() => {
    resizeCanvas();
    tickWindshield();
  });
})();
