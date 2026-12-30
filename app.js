(() => {
  'use strict';

  /* =========================================================
     STATE — Authentic 2013 MINI Cooper Clubman (R55 LCI) LHD
     ========================================================= */
  const MOOD_PRESETS = [
    { id: 'amber',  label: '香檳暖橘' },
    { id: 'blue',   label: '冰川藍' },
    { id: 'green',  label: '英倫綠' },
    { id: 'red',    label: '辣椒紅' },
    { id: 'purple', label: '魅惑紫' },
    { id: 'pink',   label: '櫻花粉' },
    { id: 'cyan',   label: '極光青' },
    { id: 'gold',   label: '皇家金' },
    { id: 'off',    label: '關閉' }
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
    moodAuto: false,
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
    gasPressed: false,
    brakePressed: false,
    brakeStopped: false,
    revLevel: 0,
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
    state.gasPressed = false;
    state.brakePressed = false;
    state.steerAngle = 0;
    document.getElementById('pedal-brake')?.classList.remove('pressed');
    document.getElementById('pedal-gas')?.classList.remove('pressed');
    stopFanNodeNow();
    stopRadioNow();
    stopSprayNow();
    stopEngineHumNow();
    if (blinkerTimer) { clearInterval(blinkerTimer); blinkerTimer = null; }
    if (parkBeepTimer) { clearInterval(parkBeepTimer); parkBeepTimer = null; }
    if (moodAutoTimer) { clearInterval(moodAutoTimer); moodAutoTimer = null; }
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
    syncMoodAutoTimer();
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
    const revving = state.engineOn && (state.gasPressed || state.revLevel > 0.04);
    const moving = state.engineOn && (state.gear === 'D' || state.gear === 'R') && spd > 0.6;
    const active = (moving || revving) && !state.muted && !isPageHidden && !document.hidden;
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
    const speedFrac = Math.min(1, spd / 95);
    const throttleBoost = state.gasPressed ? 1 : state.revLevel;
    const freq = state.gear === 'R'
      ? 58 + speedFrac * 34 + throttleBoost * 22
      : (state.gear === 'P' || state.gear === 'N')
        ? 64 + state.revLevel * 86
        : 64 + speedFrac * 74 + throttleBoost * 28;
    const cutoff = state.gear === 'R'
      ? 170 + speedFrac * 120 + throttleBoost * 90
      : 190 + speedFrac * 320 + throttleBoost * 220;
    const gain = state.gear === 'R'
      ? 0.024 + throttleBoost * 0.016
      : 0.02 + speedFrac * 0.024 + throttleBoost * 0.024;
    engineHumNode.frequency.setTargetAtTime(freq, ctx.currentTime, 0.1);
    engineHumFilter.frequency.setTargetAtTime(cutoff, ctx.currentTime, 0.1);
    engineHumGain.gain.setTargetAtTime(gain, ctx.currentTime, 0.1);
  }

  function playBrakeSound(strength = 1) {
    if (state.muted || isPageHidden || document.hidden) return;
    const ctx = ensureAudio();
    if (!ctx || !masterOut) return;
    const dur = 0.22;
    const buf = ctx.createBuffer(1, Math.floor(ctx.sampleRate * dur), ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < data.length; i++) {
      const env = Math.pow(1 - i / data.length, 1.4);
      data[i] = (Math.random() * 2 - 1) * env;
    }
    const src = ctx.createBufferSource();
    src.buffer = buf;
    const flt = ctx.createBiquadFilter();
    flt.type = 'bandpass';
    flt.frequency.setValueAtTime(520 + strength * 260, ctx.currentTime);
    flt.frequency.exponentialRampToValueAtTime(190, ctx.currentTime + dur);
    flt.Q.value = 2.2;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.06 * Math.min(1, strength), ctx.currentTime);
    g.gain.exponentialRampToValueAtTime(0.0008, ctx.currentTime + dur);
    src.connect(flt);
    flt.connect(g);
    g.connect(masterOut);
    src.start();
  }

  let moodAutoTimer = null;
  let moodHue = 28;

  function syncMoodAutoTimer() {
    const cockpit = document.getElementById('cockpit-root');
    const active = state.engineOn && state.moodAuto && !isPageHidden && !document.hidden;
    if (active && !moodAutoTimer) {
      const applyHue = () => {
        if (!cockpit) return;
        const h = Math.round(moodHue % 360);
        cockpit.style.setProperty('--mood-color', `hsl(${h}, 96%, 60%)`);
        cockpit.style.setProperty('--mood-soft', `hsla(${h}, 96%, 60%, 0.28)`);
      };
      applyHue();
      moodAutoTimer = setInterval(() => {
        if (!state.engineOn || !state.moodAuto || isPageHidden || document.hidden) return;
        moodHue = (moodHue + 2.2) % 360;
        applyHue();
      }, 45);
    } else if (!active && moodAutoTimer) {
      clearInterval(moodAutoTimer);
      moodAutoTimer = null;
      if (cockpit && !state.moodAuto) {
        cockpit.style.removeProperty('--mood-color');
        cockpit.style.removeProperty('--mood-soft');
      }
    } else if (!state.moodAuto && cockpit) {
      cockpit.style.removeProperty('--mood-color');
      cockpit.style.removeProperty('--mood-soft');
    }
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
    } else {
      if (!needBlink) blinkerPhase = false;
      applyBlinkVisual();
    }
  }

  function applyBlinkVisual() {
    const leftOn = blinkerPhase && (state.hazardOn || (state.engineOn && state.signal === 'L'));
    const rightOn = blinkerPhase && (state.hazardOn || (state.engineOn && state.signal === 'R'));
    const hazOn = blinkerPhase && state.hazardOn;

    const bL = document.getElementById('blink-l');
    const bR = document.getElementById('blink-r');
    if (bL) bL.classList.toggle('active', leftOn);
    if (bR) bR.classList.toggle('active', rightOn);

    const sigL = document.getElementById('sig-l');
    const sigR = document.getElementById('sig-r');
    if (sigL) {
      sigL.classList.toggle('armed', state.engineOn && state.signal === 'L');
      sigL.classList.toggle('blink-lit', leftOn);
    }
    if (sigR) {
      sigR.classList.toggle('armed', state.engineOn && state.signal === 'R');
      sigR.classList.toggle('blink-lit', rightOn);
    }

    const hazBtn = document.getElementById('btn-hazard');
    if (hazBtn) {
      hazBtn.classList.toggle('armed', state.hazardOn);
      hazBtn.classList.toggle('blink-lit', hazOn);
    }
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
     TRUE 3D ARCADE COASTAL HIGHWAY DRIVING ENGINE (60FPS)
     - Genuine 3D perspective road projection with curves & hills
     - Real forward motion in D gear & true backward motion in R gear
     - Photorealistic Pepper White twin-stripe MINI hood overlay on top
     - Real 3D roadside cliffs, cypress/pine trees, continuous steel
       ocean guardrail, highway signs, lighthouse, sailboats & oncoming cars
     - Matching true 3D rear-view camera looking backward in R gear!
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

  // 3D World & Vehicle Physics State
  const SEG_LEN = 200;        // 5 meters per segment in world units
  const ROAD_W = 1400;        // 2-lane coastal highway width
  const CAM_H = 1020;         // MINI driver eye height
  const CAM_D = 0.84;         // natural 55-60 deg FOV focal factor
  const DRAW_SEGS = 92;       // ~460 meters forward draw distance
  const TRACK_SEGS = 360;     // 1.8 km seamless scenic Big Sur coastal loop
  const TRACK_LEN = TRACK_SEGS * SEG_LEN;

  let roadSpeed = 0;          // km/h (positive = D forward, negative = R reverse)
  let worldZ = 18 * SEG_LEN;  // true continuous position along 3D highway
  let playerX = 0.44;         // lateral position (-1..+1, +0.44 = center of LHD right lane)
  let skyOffset = 0;          // parallax backdrop horizontal offset from curves
  let smoothedSteer = 0;
  let rainBlend = 0;          // smooth 0..1 weather transition for sky/wet asphalt
  let lastFrameTime = performance.now();

  let wiperAngle = 0;
  let wiperDir = 1;
  let wiperMoving = false;
  let wiperPauseFrames = 0;
  let lastSwishSide = -1;

  // Deterministic pseudo-random helper for consistent rich coastal scenery
  function hashNoise(n) {
    const s = Math.sin(n * 127.1 + 311.7) * 43758.5453;
    return s - Math.floor(s);
  }

  // Build 360-segment scenic Big Sur coastal highway loop (smooth curves, hills & props)
  const trackSegments = [];
  (function buildCoastalTrack() {
    const ease = (t) => 0.5 - 0.5 * Math.cos(Math.PI * Math.max(0, Math.min(1, t)));
    for (let i = 0; i < TRACK_SEGS; i++) {
      // Smooth coastal sweeping curves (looping seamlessly at 0 and TRACK_SEGS)
      let curve = 0;
      if (i >= 24 && i < 82) {
        const t = (i - 24) / 58;
        curve = 2.1 * Math.sin(Math.PI * t); // sweeping right around coastal cliff
      } else if (i >= 104 && i < 164) {
        const t = (i - 104) / 60;
        curve = -2.3 * Math.sin(Math.PI * t); // sweeping left overlooking Pacific Ocean
      } else if (i >= 190 && i < 245) {
        const t = (i - 190) / 55;
        curve = 1.85 * Math.sin(Math.PI * t); // gentle right headland curve
      } else if (i >= 270 && i < 332) {
        const t = (i - 270) / 62;
        curve = -1.75 * Math.sin(Math.PI * t); // sweeping left return toward straight
      }

      // Smooth rolling coastal elevation hills (periodic over TRACK_SEGS so loop seam is zero)
      const a = (i / TRACK_SEGS) * Math.PI * 2;
      const y = Math.sin(a * 2) * 520 + Math.sin(a * 5 + 0.8) * 240;

      const props = [];
      const r1 = hashNoise(i * 3.1 + 1);
      const r2 = hashNoise(i * 7.7 + 19);

      // Left mountain / coastal cliff scenery
      if (i % 3 === 0) {
        props.push({
          side: -1,
          offset: -1.42 - r1 * 0.65,
          type: r2 < 0.48 ? 'cypress' : (r2 < 0.82 ? 'pine' : 'bush'),
          scale: 0.82 + r1 * 0.55
        });
      }
      if (i % 4 === 1) {
        props.push({
          side: -1,
          offset: -1.24 - r2 * 0.35,
          type: r1 < 0.62 ? 'rock' : 'bush',
          scale: 0.78 + r2 * 0.52
        });
      }
      // Curve chevron warning signs on outer edge of curves
      if (Math.abs(curve) > 1.35 && i % 6 === 0) {
        props.push({
          side: curve > 0 ? -1 : 1,
          offset: curve > 0 ? -1.16 : 1.18,
          type: curve > 0 ? 'chevron_r' : 'chevron_l',
          scale: 0.92
        });
      }
      // Periodic scenic highway signs on right/left
      if (i === 14 || i === 184) {
        props.push({ side: 1, offset: 1.24, type: 'sign_hwy', scale: 1.0 });
      }
      if (i === 95 || i === 260) {
        props.push({ side: 1, offset: 1.22, type: 'sign_50', scale: 0.96 });
      }
      // White coastal milepost reflector every 5 segments on ocean edge
      if (i % 5 === 2) {
        props.push({ side: 1, offset: 1.13, type: 'milepost', scale: 0.85 });
      }
      // Extra scenic cypress/bush clustered further up the left coastal hillside
      if (i % 11 === 5) {
        props.push({ side: -1, offset: -2.15 - r1 * 0.55, type: r2 < 0.55 ? 'cypress' : 'pine', scale: 0.9 + r1 * 0.35 });
      }
      // Iconic red-and-white coastal lighthouse on rocky ocean headland (twice per loop)
      if (i === 52 || i === 225) {
        props.push({ side: 1, offset: 2.35, type: 'lighthouse', scale: 1.35 });
      }

      trackSegments.push({
        index: i,
        curve,
        y,
        props,
        // Gentle alternating asphalt bands every 2 segments for clear speed perception
        band: Math.floor(i / 2) % 2,
        dash: (i % 3) !== 2
      });
    }
    // Precompute smooth y_next for each segment
    for (let i = 0; i < TRACK_SEGS; i++) {
      trackSegments[i].y2 = trackSegments[(i + 1) % TRACK_SEGS].y;
    }
    void ease;
  })();

  // Friendly oncoming scenic cars cruising smoothly in the opposite (left) lane
  const trafficCars = [
    { z: 32 * SEG_LEN, offset: -0.47, speed: -34, body: '#e63946', roof: '#ffffff', style: 'coupe' },
    { z: 96 * SEG_LEN, offset: -0.49, speed: -30, body: '#f4b400', roof: '#f4b400', style: 'bug' },
    { z: 158 * SEG_LEN, offset: -0.46, speed: -28, body: '#2b9cd8', roof: '#f4f1ea', style: 'van' },
    { z: 220 * SEG_LEN, offset: -0.48, speed: -36, body: '#1f7a4c', roof: '#f7f4ec', style: 'coupe' },
    { z: 280 * SEG_LEN, offset: -0.47, speed: -32, body: '#d8dee6', roof: '#c4ccd6', style: 'suv' },
    { z: 332 * SEG_LEN, offset: -0.48, speed: -29, body: '#ff7b29', roof: '#1e2024', style: 'coupe' }
  ];

  // Scenic sky clouds & soaring seagulls
  const skyClouds = [
    { u: 0.12, v: 0.28, s: 1.05 },
    { u: 0.34, v: 0.18, s: 0.85 },
    { u: 0.58, v: 0.32, s: 1.25 },
    { u: 0.79, v: 0.21, s: 0.92 },
    { u: 0.94, v: 0.35, s: 0.78 }
  ];
  const seagulls = [
    { u: 0.68, v: 0.38, phase: 0.0, spd: 0.012 },
    { u: 0.74, v: 0.29, phase: 2.1, spd: 0.015 },
    { u: 0.82, v: 0.44, phase: 4.0, spd: 0.010 }
  ];

  function lerpNum(a, b, t) { return a + (b - a) * t; }
  function lerpRgb(c1, c2, t) {
    const r = Math.round(lerpNum(c1[0], c2[0], t));
    const g = Math.round(lerpNum(c1[1], c2[1], t));
    const b = Math.round(lerpNum(c1[2], c2[2], t));
    return `rgb(${r},${g},${b})`;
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

  /* ---- Scenic Sky, Mountains & Shimmering Pacific Ocean Backdrop ---- */
  function drawCoastalBackdrop(ctx, W, H, horizonY, parallaxX, isRear, timeSec) {
    const rb = rainBlend;
    // 1. Sky gradient (Sunny California blue <-> Overcast rainy coastal sky)
    const skyGrad = ctx.createLinearGradient(0, 0, 0, horizonY + 4);
    skyGrad.addColorStop(0, lerpRgb([58, 128, 212], [68, 86, 106], rb));
    skyGrad.addColorStop(0.58, lerpRgb([118, 178, 232], [108, 124, 140], rb));
    skyGrad.addColorStop(1, lerpRgb([196, 224, 242], [148, 160, 172], rb));
    ctx.fillStyle = skyGrad;
    ctx.fillRect(0, 0, W, Math.max(1, horizonY + 3));

    // 2. Warm coastal sun glow (fades during rain)
    const sunDir = isRear ? 0.22 : 0.78;
    const sunX = (((sunDir - parallaxX * 0.14) % 1.4) + 1.4) % 1.4 - 0.2;
    if (rb < 0.92) {
      const sx = sunX * W;
      const sy = horizonY * 0.42;
      const sunR = Math.max(18, H * 0.26);
      const sg = ctx.createRadialGradient(sx, sy, 2, sx, sy, sunR);
      sg.addColorStop(0, `rgba(255, 250, 224, ${0.88 * (1 - rb)})`);
      sg.addColorStop(0.32, `rgba(255, 236, 185, ${0.34 * (1 - rb)})`);
      sg.addColorStop(1, 'rgba(255, 236, 185, 0)');
      ctx.fillStyle = sg;
      ctx.beginPath();
      ctx.arc(sx, sy, sunR, 0, Math.PI * 2);
      ctx.fill();
    }

    // 3. Soft drifting cumulus clouds
    ctx.fillStyle = lerpRgb([255, 255, 255], [176, 188, 200], rb);
    ctx.globalAlpha = lerpNum(0.72, 0.52, rb);
    for (let i = 0; i < skyClouds.length; i++) {
      const c = skyClouds[i];
      const u = (((c.u - parallaxX * 0.08 + timeSec * 0.002) % 1.3) + 1.3) % 1.3 - 0.15;
      const cx = u * W;
      const cy = c.v * horizonY;
      const r = Math.max(6, H * 0.065 * c.s);
      ctx.beginPath();
      ctx.ellipse(cx, cy, r * 2.3, r * 0.72, 0, 0, Math.PI * 2);
      ctx.ellipse(cx - r * 1.1, cy + r * 0.12, r * 1.3, r * 0.56, 0, 0, Math.PI * 2);
      ctx.ellipse(cx + r * 1.15, cy + r * 0.14, r * 1.2, r * 0.5, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;

    // 4. Shimmering Pacific Ocean (Right side in front view, Left side in rear view!)
    const oceanBaseY = Math.floor(horizonY);
    const oceanH = H - oceanBaseY;
    const oceanGrad = ctx.createLinearGradient(0, oceanBaseY, 0, H);
    oceanGrad.addColorStop(0, lerpRgb([46, 114, 168], [52, 74, 94], rb));
    oceanGrad.addColorStop(0.45, lerpRgb([28, 92, 142], [40, 58, 76], rb));
    oceanGrad.addColorStop(1, lerpRgb([22, 68, 110], [32, 46, 62], rb));
    ctx.fillStyle = oceanGrad;
    ctx.fillRect(0, oceanBaseY, W, oceanH);

    // Subtle ocean sunlit sparkles & white wave lines
    const oceanSideL = isRear ? 0 : W * 0.44;
    const oceanSideR = isRear ? W * 0.56 : W;
    ctx.fillStyle = `rgba(235, 248, 255, ${lerpNum(0.36, 0.16, rb)})`;
    for (let wIdx = 0; wIdx < 16; wIdx++) {
      const f = (wIdx + 0.5) / 16;
      const wy = oceanBaseY + Math.pow(f, 1.55) * (oceanH * 0.62);
      const wx = oceanSideL + (((wIdx * 0.29 + Math.sin(timeSec * 1.4 + wIdx) * 0.03 - parallaxX * 0.18) % 1 + 1) % 1) * (oceanSideR - oceanSideL);
      const ww = (8 + f * 26) * (W / 900);
      ctx.fillRect(wx, wy, ww, Math.max(1, 0.8 + f * 1.3));
    }

    // Two tiny white sailboats near the ocean horizon
    if (!isRear) {
      for (let b = 0; b < 2; b++) {
        const bu = 0.72 + b * 0.14 - parallaxX * 0.16 + Math.sin(timeSec * 0.25 + b) * 0.008;
        const bx = (((bu % 1.2) + 1.2) % 1.2 - 0.1) * W;
        const by = oceanBaseY + (b === 0 ? 5 : 10) * (H / 160);
        if (bx > W * 0.48 && bx < W * 0.96) {
          const bs = (b === 0 ? 5.5 : 8.0) * (H / 160);
          ctx.fillStyle = 'rgba(255, 253, 248, 0.92)';
          ctx.beginPath();
          ctx.moveTo(bx, by - bs);
          ctx.lineTo(bx + bs * 0.55, by);
          ctx.lineTo(bx, by);
          ctx.closePath();
          ctx.fill();
          ctx.fillStyle = '#31445a';
          ctx.fillRect(bx - bs * 0.35, by, bs * 1.0, Math.max(1.2, bs * 0.22));
        }
      }
    }

    // 5. Distant Layered Big Sur Mountain Ridges (Left side in front view, Right side in rear view!)
    const drawRidge = (shiftFactor, amp, color, sideBias) => {
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.moveTo(0, horizonY + 2);
      const steps = 28;
      for (let s = 0; s <= steps; s++) {
        const u = s / steps;
        const px = u * W;
        const worldU = u + parallaxX * shiftFactor;
        const hWave = (Math.sin(worldU * 7.2) * 0.5 + Math.sin(worldU * 14.5 + 1.4) * 0.3 + Math.cos(worldU * 23.0) * 0.2) * 0.5 + 0.5;
        // Taper ridge down cleanly toward the ocean side
        const mask = isRear
          ? Math.max(0, Math.min(1, (u - (0.34 - sideBias)) * 2.2))
          : Math.max(0, Math.min(1, ((0.66 + sideBias) - u) * 2.2));
        const py = horizonY + 2 - hWave * amp * mask;
        ctx.lineTo(px, py);
      }
      ctx.lineTo(W, horizonY + 2);
      ctx.closePath();
      ctx.fill();
    };
    drawRidge(0.18, horizonY * 0.85, lerpRgb([112, 144, 166], [88, 102, 116], rb), 0.1);
    drawRidge(0.32, horizonY * 0.64, lerpRgb([78, 114, 96], [64, 82, 78], rb), 0.0);

    // 6. Soaring coastal seagulls (sunny weather)
    if (rb < 0.7 && !isRear) {
      ctx.strokeStyle = `rgba(250, 252, 255, ${0.78 * (1 - rb)})`;
      ctx.lineWidth = Math.max(1, W / 700);
      for (let g = 0; g < seagulls.length; g++) {
        const bd = seagulls[g];
        const bx = (((bd.u + timeSec * bd.spd - parallaxX * 0.12) % 1.1) + 1.1) % 1.1 * W;
        const by = bd.v * horizonY + Math.sin(timeSec * 2.2 + bd.phase) * 3;
        const flap = Math.sin(timeSec * 5.8 + bd.phase) * 2.6;
        const span = Math.max(3.5, W * 0.0065);
        ctx.beginPath();
        ctx.moveTo(bx - span, by - flap);
        ctx.quadraticCurveTo(bx - span * 0.4, by - 2.2, bx, by);
        ctx.quadraticCurveTo(bx + span * 0.4, by - 2.2, bx + span, by - flap);
        ctx.stroke();
      }
    }
  }

  /* ---- Helper: Draw Filled Quad (Trapezoid) ---- */
  function fillQuad(ctx, x1, y1, x2, y2, x3, y3, x4, y4, color) {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.lineTo(x3, y3);
    ctx.lineTo(x4, y4);
    ctx.closePath();
    ctx.fill();
  }

  /* ---- 3D Roadside Prop Renderer (True Physical Meter Scaling!) ---- */
  function drawRoadsideProp(ctx, prop, sx, sy, scale, W, H, fogAlpha) {
    // True vertical meters-to-pixels conversion: CAM_H (1020) = ~1.35m eye height => 1m ≈ 750 world units
    const meterPx = scale * H * 375;
    if (meterPx < 1.2) return;
    const m = meterPx * prop.scale;
    ctx.save();
    ctx.globalAlpha = Math.max(0.1, 1 - fogAlpha * 0.72);

    if (prop.type === 'cypress') {
      // ~3.6m tall Monterey Cypress
      const h = m * 3.4;
      const trunkW = Math.max(1.4, h * 0.085);
      const trunkH = h * 0.42;
      ctx.fillStyle = 'rgba(18, 24, 18, 0.34)';
      ctx.beginPath();
      ctx.ellipse(sx, sy, h * 0.34, Math.max(1.2, h * 0.065), 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#4e3928';
      ctx.fillRect(sx - trunkW * 0.5, sy - trunkH, trunkW, trunkH);
      const tiers = [
        { dx: 0, dy: -h * 0.50, rx: h * 0.38, ry: h * 0.19, col: '#224a30' },
        { dx: -h * 0.15, dy: -h * 0.66, rx: h * 0.31, ry: h * 0.18, col: '#2d5d3b' },
        { dx: h * 0.14, dy: -h * 0.62, rx: h * 0.28, ry: h * 0.16, col: '#275234' },
        { dx: -h * 0.03, dy: -h * 0.82, rx: h * 0.26, ry: h * 0.14, col: '#3d744c' }
      ];
      for (let t = 0; t < tiers.length; t++) {
        ctx.fillStyle = tiers[t].col;
        ctx.beginPath();
        ctx.ellipse(sx + tiers[t].dx, sy + tiers[t].dy, tiers[t].rx, tiers[t].ry, 0, 0, Math.PI * 2);
        ctx.fill();
      }
    } else if (prop.type === 'pine') {
      // ~4.0m tall Coastal Pine
      const h = m * 3.8;
      const trunkW = Math.max(1.2, h * 0.075);
      ctx.fillStyle = '#483424';
      ctx.fillRect(sx - trunkW * 0.5, sy - h * 0.26, trunkW, h * 0.26);
      const cols = ['#1c412b', '#255336', '#316844'];
      for (let t = 0; t < 3; t++) {
        const yBot = sy - h * (0.22 + t * 0.24);
        const yTop = sy - h * (0.60 + t * 0.22);
        const halfW = h * (0.30 - t * 0.072);
        ctx.fillStyle = cols[t];
        ctx.beginPath();
        ctx.moveTo(sx, yTop);
        ctx.lineTo(sx - halfW, yBot);
        ctx.lineTo(sx + halfW, yBot);
        ctx.closePath();
        ctx.fill();
      }
    } else if (prop.type === 'bush') {
      // ~0.95m coastal sage & California poppy bush
      const h = m * 1.15;
      ctx.fillStyle = '#385c37';
      ctx.beginPath();
      ctx.ellipse(sx, sy - h * 0.22, h * 0.56, h * 0.28, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#507b45';
      ctx.beginPath();
      ctx.ellipse(sx - h * 0.15, sy - h * 0.30, h * 0.32, h * 0.20, 0, 0, Math.PI * 2);
      ctx.fill();
      if (h > 10) {
        ctx.fillStyle = '#ffaa22';
        const dot = Math.max(1.4, h * 0.08);
        ctx.fillRect(sx - h * 0.18, sy - h * 0.34, dot, dot);
        ctx.fillRect(sx + h * 0.12, sy - h * 0.24, dot, dot);
      }
    } else if (prop.type === 'rock') {
      // ~1.05m faceted coastal sandstone boulder
      const h = m * 1.25;
      ctx.fillStyle = '#7e6c57';
      ctx.beginPath();
      ctx.moveTo(sx - h * 0.62, sy);
      ctx.lineTo(sx - h * 0.42, sy - h * 0.54);
      ctx.lineTo(sx + h * 0.05, sy - h * 0.68);
      ctx.lineTo(sx + h * 0.48, sy - h * 0.40);
      ctx.lineTo(sx + h * 0.58, sy);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#a08c73';
      ctx.beginPath();
      ctx.moveTo(sx - h * 0.42, sy - h * 0.54);
      ctx.lineTo(sx + h * 0.05, sy - h * 0.68);
      ctx.lineTo(sx + h * 0.15, sy - h * 0.22);
      ctx.lineTo(sx - h * 0.25, sy - h * 0.18);
      ctx.closePath();
      ctx.fill();
    } else if (prop.type === 'milepost') {
      // ~0.78m slim white reflective coastal milepost
      const ph = m * 0.85;
      const pw = Math.max(1.4, ph * 0.16);
      ctx.fillStyle = '#eceae4';
      ctx.fillRect(sx - pw * 0.5, sy - ph, pw, ph);
      ctx.fillStyle = '#ff8c1a';
      ctx.fillRect(sx - pw * 0.5, sy - ph * 0.82, pw, Math.max(1.2, ph * 0.22));
    } else if (prop.type === 'chevron_r' || prop.type === 'chevron_l') {
      // ~1.5m yellow-black curve chevron warning sign
      const h = m * 1.55;
      const postW = Math.max(1.1, h * 0.055);
      const signW = h * 0.34;
      const signH = h * 0.40;
      ctx.fillStyle = '#5a5f66';
      ctx.fillRect(sx - postW * 0.5, sy - h * 0.62, postW, h * 0.62);
      ctx.fillStyle = '#f5c018';
      ctx.fillRect(sx - signW * 0.5, sy - h * 0.96, signW, signH);
      ctx.strokeStyle = '#181818';
      ctx.lineWidth = Math.max(1.1, signW * 0.16);
      const dir = prop.type === 'chevron_r' ? 1 : -1;
      ctx.beginPath();
      ctx.moveTo(sx - dir * signW * 0.2, sy - h * 0.88);
      ctx.lineTo(sx + dir * signW * 0.22, sy - h * 0.76);
      ctx.lineTo(sx - dir * signW * 0.2, sy - h * 0.64);
      ctx.stroke();
    } else if (prop.type === 'sign_50') {
      // ~1.8m round 50 speed limit sign
      const h = m * 1.85;
      const postW = Math.max(1.2, h * 0.05);
      const r = h * 0.22;
      ctx.fillStyle = '#686d75';
      ctx.fillRect(sx - postW * 0.5, sy - h * 0.72, postW, h * 0.72);
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(sx, sy - h * 0.80, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#d92b2b';
      ctx.lineWidth = Math.max(1.2, r * 0.22);
      ctx.stroke();
      if (r > 4.5) {
        ctx.fillStyle = '#16181c';
        ctx.font = `900 ${Math.round(r * 1.08)}px system-ui, sans-serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('50', sx, sy - h * 0.79);
      }
    } else if (prop.type === 'sign_hwy') {
      // ~1.9m green Highway 1 scenic sign
      const h = m * 1.9;
      const postW = Math.max(1.1, h * 0.045);
      const bw = h * 0.64;
      const bh = h * 0.32;
      ctx.fillStyle = '#62676f';
      ctx.fillRect(sx - bw * 0.34, sy - h * 0.65, postW, h * 0.65);
      ctx.fillRect(sx + bw * 0.34 - postW, sy - h * 0.65, postW, h * 0.65);
      ctx.fillStyle = '#146b42';
      ctx.fillRect(sx - bw * 0.5, sy - h * 0.94, bw, bh);
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = Math.max(0.8, h * 0.02);
      ctx.strokeRect(sx - bw * 0.46, sy - h * 0.90, bw * 0.92, bh * 0.8);
      if (bh > 7) {
        ctx.fillStyle = '#ffffff';
        ctx.font = `800 ${Math.max(5.5, Math.round(bh * 0.48))}px system-ui, sans-serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('HWY 1', sx, sy - h * 0.78);
      }
    } else if (prop.type === 'lighthouse') {
      // ~5.5m iconic red-and-white coastal lighthouse on rocky ocean headland
      const lh = m * 5.2;
      const lw = lh * 0.24;
      // Rocky headland island + subtle surf foam
      ctx.fillStyle = 'rgba(230, 246, 255, 0.55)';
      ctx.beginPath();
      ctx.ellipse(sx, sy + lh * 0.04, lw * 2.1, Math.max(1.5, lh * 0.065), 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#6c5c4a';
      ctx.beginPath();
      ctx.moveTo(sx - lw * 1.85, sy + lh * 0.03);
      ctx.lineTo(sx - lw * 1.15, sy - lh * 0.12);
      ctx.lineTo(sx + lw * 0.95, sy - lh * 0.14);
      ctx.lineTo(sx + lw * 1.75, sy + lh * 0.03);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#476b43';
      ctx.beginPath();
      ctx.ellipse(sx, sy - lh * 0.09, lw * 1.05, Math.max(1.2, lh * 0.06), 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#f8f6f0';
      ctx.beginPath();
      ctx.moveTo(sx - lw * 0.55, sy - lh * 0.06);
      ctx.lineTo(sx - lw * 0.34, sy - lh * 0.82);
      ctx.lineTo(sx + lw * 0.34, sy - lh * 0.82);
      ctx.lineTo(sx + lw * 0.55, sy - lh * 0.06);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#d6332c';
      ctx.fillRect(sx - lw * 0.44, sy - lh * 0.56, lw * 0.88, lh * 0.16);
      ctx.fillRect(sx - lw * 0.50, sy - lh * 0.26, lw * 1.0, lh * 0.16);
      ctx.fillStyle = '#22262c';
      ctx.fillRect(sx - lw * 0.4, sy - lh * 0.86, lw * 0.8, lh * 0.06);
      ctx.fillStyle = '#ffea94';
      ctx.fillRect(sx - lw * 0.28, sy - lh * 0.95, lw * 0.56, lh * 0.09);
      ctx.fillStyle = '#c92a24';
      ctx.beginPath();
      ctx.moveTo(sx - lw * 0.36, sy - lh * 0.95);
      ctx.lineTo(sx, sy - lh * 1.08);
      ctx.lineTo(sx + lw * 0.36, sy - lh * 0.95);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();
  }

  /* ---- 3D Oncoming / Passing Scenic Car Renderer (True Lane Proportions!) ---- */
  function draw3DCar(ctx, car, sx, sy, scale, laneHalfW, H, isRear, fogAlpha) {
    // True real-world car proportions: car width ≈ 54% of one highway lane (~1.9m in 3.5m lane)
    const carW = laneHalfW * 0.56;
    if (carW < 3.5) return;
    const meterPx = scale * H * 375;
    const carH = Math.min(carW * 0.82, meterPx * (car.style === 'van' ? 1.72 : car.style === 'suv' ? 1.56 : 1.32));
    ctx.save();
    ctx.globalAlpha = Math.max(0.14, 1 - fogAlpha * 0.62);

    // Asphalt contact shadow
    ctx.fillStyle = 'rgba(10, 14, 18, 0.52)';
    ctx.beginPath();
    ctx.ellipse(sx, sy + carH * 0.03, carW * 0.54, Math.max(1.4, carH * 0.12), 0, 0, Math.PI * 2);
    ctx.fill();

    // Left & Right Tires
    const tw = carW * 0.16;
    const th = carH * 0.25;
    ctx.fillStyle = '#15171b';
    ctx.fillRect(sx - carW * 0.44, sy - th * 0.88, tw, th);
    ctx.fillRect(sx + carW * 0.44 - tw, sy - th * 0.88, tw, th);

    // Lower painted body
    const bodyY = sy - carH * 0.58;
    const bodyH = carH * 0.44;
    ctx.fillStyle = car.body;
    ctx.beginPath();
    ctx.roundRect(sx - carW * 0.48, bodyY, carW * 0.96, bodyH, Math.max(1.5, carW * 0.1));
    ctx.fill();

    // Cabin / Greenhouse roof
    const cabW = carW * (car.style === 'van' ? 0.84 : 0.72);
    const cabH = carH * 0.42;
    const cabY = bodyY - cabH * 0.82;
    ctx.fillStyle = car.roof;
    ctx.beginPath();
    ctx.roundRect(sx - cabW * 0.5, cabY, cabW, cabH, Math.max(1.5, carW * 0.14));
    ctx.fill();

    // Windshield / Rear window glass with subtle sky reflection
    ctx.fillStyle = '#1d2d3e';
    ctx.beginPath();
    ctx.roundRect(sx - cabW * 0.41, cabY + cabH * 0.16, cabW * 0.82, cabH * 0.62, Math.max(1, carW * 0.08));
    ctx.fill();
    ctx.fillStyle = 'rgba(190, 224, 250, 0.26)';
    ctx.fillRect(sx - cabW * 0.34, cabY + cabH * 0.22, cabW * 0.22, cabH * 0.45);

    // Front headlights (in front view) OR Red taillights (when seen from rear camera!)
    const lampR = Math.max(1.3, carW * 0.075);
    const lampY = bodyY + bodyH * 0.42;
    if (!isRear) {
      ctx.fillStyle = '#fff5cc';
      ctx.beginPath();
      ctx.arc(sx - carW * 0.34, lampY, lampR, 0, Math.PI * 2);
      ctx.arc(sx + carW * 0.34, lampY, lampR, 0, Math.PI * 2);
      ctx.fill();
      if (rainBlend > 0.25) {
        ctx.fillStyle = `rgba(255, 240, 175, ${0.34 * rainBlend})`;
        ctx.beginPath();
        ctx.arc(sx - carW * 0.34, lampY, lampR * 2.4, 0, Math.PI * 2);
        ctx.arc(sx + carW * 0.34, lampY, lampR * 2.4, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.fillStyle = '#1e2024';
      ctx.fillRect(sx - carW * 0.16, bodyY + bodyH * 0.36, carW * 0.32, bodyH * 0.32);
    } else {
      ctx.fillStyle = '#ff3b30';
      ctx.fillRect(sx - carW * 0.42, lampY - lampR * 0.6, lampR * 1.9, lampR * 1.1);
      ctx.fillRect(sx + carW * 0.42 - lampR * 1.9, lampY - lampR * 0.6, lampR * 1.9, lampR * 1.1);
    }

    ctx.fillStyle = '#262930';
    ctx.fillRect(sx - carW * 0.46, sy - carH * 0.19, carW * 0.92, Math.max(1.3, carH * 0.1));
    ctx.restore();
  }

  /* ---- Core True-3D Perspective Road Renderer (Shared by Front Windshield & Rear Camera!) ---- */
  function render3DRoadScene(ctx, W, H, opts) {
    const isRear = !!opts.isRear;
    const baseHorizonY = H * (isRear ? 0.34 : 0.355);
    const dir = isRear ? -1 : 1;
    const timeSec = performance.now() * 0.001;
    const rb = rainBlend;

    // Normalize camera worldZ inside loop
    const camWorldZ = ((worldZ % TRACK_LEN) + TRACK_LEN) % TRACK_LEN;
    const baseIdx = Math.floor(camWorldZ / SEG_LEN) % TRACK_SEGS;
    const basePct = (camWorldZ % SEG_LEN) / SEG_LEN;
    const baseSeg = trackSegments[baseIdx];
    const nextSeg = trackSegments[(baseIdx + 1) % TRACK_SEGS];
    const playerY = lerpNum(baseSeg.y, nextSeg.y, basePct);

    // Subtle pitch offset from local hill slope
    const slope = (nextSeg.y - baseSeg.y) / SEG_LEN;
    const horizonY = baseHorizonY + (isRear ? -slope : slope) * H * 0.045;
    const camX = (isRear ? -playerX : playerX) * (ROAD_W * 0.5);
    const camY = playerY + (isRear ? CAM_H * 0.72 : CAM_H);

    // 1. Draw Sky, Clouds, Distant Big Sur Mountains, Pacific Ocean & Sailboats
    drawCoastalBackdrop(ctx, W, H, horizonY, isRear ? -skyOffset : skyOffset, isRear, timeSec);

    // 2. Project visible road segments forward (or backward for rear camera!)
    const drawCount = isRear ? 52 : DRAW_SEGS;
    const projected = [];
    let xAcc = 0;
    let dx = (isRear ? baseSeg.curve : -baseSeg.curve) * (isRear ? (1 - basePct) : basePct);
    let maxY = H + 20;

    for (let n = 0; n < drawCount; n++) {
      const segIdx = ((baseIdx + dir * n) % TRACK_SEGS + TRACK_SEGS) % TRACK_SEGS;
      const seg = trackSegments[segIdx];
      const z1 = (n === 0 ? 0.15 : n - (isRear ? (1 - basePct) : basePct)) * SEG_LEN;
      const z2 = (n + 1 - (isRear ? (1 - basePct) : basePct)) * SEG_LEN;

      const dz1 = Math.max(90, z1);
      const dz2 = Math.max(120, z2);

      const x1World = xAcc;
      xAcc += dx;
      dx += (isRear ? -seg.curve : seg.curve);
      const x2World = xAcc;

      const s1 = CAM_D / dz1;
      const s2 = CAM_D / dz2;

      const y1World = isRear ? seg.y2 : seg.y;
      const y2World = isRear ? seg.y : seg.y2;

      const sx1 = W * 0.5 + s1 * (x1World - camX) * (W * 0.5);
      const sy1 = horizonY - s1 * (y1World - camY) * (H * 0.5);
      const sw1 = s1 * (ROAD_W * 0.5) * (W * 0.5);

      const sx2 = W * 0.5 + s2 * (x2World - camX) * (W * 0.5);
      const sy2 = horizonY - s2 * (y2World - camY) * (H * 0.5);
      const sw2 = s2 * (ROAD_W * 0.5) * (W * 0.5);

      const clipY = maxY;
      const visible = sy2 < maxY && sy1 > horizonY - 4;
      if (sy2 < maxY) maxY = sy2;

      projected.push({
        seg,
        segIdx,
        n,
        dz1,
        s1,
        s2,
        sx1,
        sy1,
        sw1,
        sx2,
        sy2,
        sw2,
        clipY,
        visible
      });
    }

    // 3. Draw road segments back-to-front (far horizon -> near hood/bumper)
    for (let k = projected.length - 1; k >= 0; k--) {
      const p = projected[k];
      if (!p.visible) continue;
      const { seg, sx1, sy1, sw1, sx2, sy2, sw2, n, dz1 } = p;
      const alt = seg.band === 1;
      const fog = Math.min(1, Math.pow(n / drawCount, 1.7));

      // A. Left & Right Coastal Terrain Slopes (Mountain bluff vs Ocean cliff)
      const grassLeft = alt
        ? lerpRgb([86, 108, 68], [58, 74, 54], rb)
        : lerpRgb([74, 96, 60], [50, 64, 48], rb);
      const cliffRight = alt
        ? lerpRgb([118, 106, 82], [78, 76, 68], rb)
        : lerpRgb([106, 94, 72], [70, 68, 62], rb);

      if (!isRear) {
        fillQuad(ctx, 0, sy1, sx1 - sw1, sy1, sx2 - sw2, sy2, 0, sy2, grassLeft);
        fillQuad(ctx, sx1 + sw1, sy1, sx1 + sw1 * 1.52, sy1, sx2 + sw2 * 1.52, sy2, sx2 + sw2, sy2, cliffRight);
        fillQuad(
          ctx,
          sx1 + sw1 * 1.52, sy1, sx1 + sw1 * 1.66, sy1,
          sx2 + sw2 * 1.66, sy2, sx2 + sw2 * 1.52, sy2,
          `rgba(225, 244, 255, ${0.42 * (1 - fog)})`
        );
      } else {
        fillQuad(ctx, sx1 - sw1 * 1.52, sy1, sx1 - sw1, sy1, sx2 - sw2, sy2, sx2 - sw2 * 1.52, sy2, cliffRight);
        fillQuad(ctx, sx1 + sw1, sy1, W, sy1, W, sy2, sx2 + sw2, sy2, grassLeft);
      }

      // B. Gravel Road Shoulders
      const shCol = alt
        ? lerpRgb([144, 132, 110], [92, 90, 84], rb)
        : lerpRgb([130, 118, 98], [82, 82, 78], rb);
      fillQuad(ctx, sx1 - sw1 * 1.18, sy1, sx1 - sw1, sy1, sx2 - sw2, sy2, sx2 - sw2 * 1.18, sy2, shCol);
      fillQuad(ctx, sx1 + sw1, sy1, sx1 + sw1 * 1.18, sy1, sx2 + sw2 * 1.18, sy2, sx2 + sw2, sy2, shCol);

      // C. Weathered Coastal Asphalt Surface (turns glossy dark wet slate when raining!)
      const roadCol = alt
        ? lerpRgb([82, 86, 94], [52, 60, 72], rb)
        : lerpRgb([72, 76, 84], [46, 54, 65], rb);
      fillQuad(ctx, sx1 - sw1, sy1, sx1 + sw1, sy1, sx2 + sw2, sy2, sx2 - sw2, sy2, roadCol);

      // Subtle darker tire-track wear strips in both lanes
      const trackCol = rb > 0.35 ? 'rgba(180, 210, 240, 0.08)' : 'rgba(20, 24, 30, 0.13)';
      fillQuad(ctx, sx1 + sw1 * 0.24, sy1, sx1 + sw1 * 0.72, sy1, sx2 + sw2 * 0.72, sy2, sx2 + sw2 * 0.24, sy2, trackCol);
      fillQuad(ctx, sx1 - sw1 * 0.72, sy1, sx1 - sw1 * 0.24, sy1, sx2 - sw2 * 0.24, sy2, sx2 - sw2 * 0.72, sy2, trackCol);

      // D. Crisp White Edge Shoulder Lines
      const edgeW1 = Math.max(0.7, sw1 * 0.032);
      const edgeW2 = Math.max(0.5, sw2 * 0.032);
      const whiteCol = `rgba(244, 246, 248, ${0.88 * (1 - fog * 0.6)})`;
      fillQuad(ctx, sx1 - sw1 * 0.94, sy1, sx1 - sw1 * 0.94 + edgeW1, sy1, sx2 - sw2 * 0.94 + edgeW2, sy2, sx2 - sw2 * 0.94, sy2, whiteCol);
      fillQuad(ctx, sx1 + sw1 * 0.94 - edgeW1, sy1, sx1 + sw1 * 0.94, sy1, sx2 + sw2 * 0.94, sy2, sx2 + sw2 * 0.94 - edgeW2, sy2, whiteCol);

      // E. Iconic California Highway 1 Double Yellow Centerlines
      const yGap1 = sw1 * 0.024;
      const yGap2 = sw2 * 0.024;
      const yW1 = Math.max(0.7, sw1 * 0.026);
      const yW2 = Math.max(0.5, sw2 * 0.026);
      const yelCol = `rgba(248, 194, 46, ${0.94 * (1 - fog * 0.55)})`;
      fillQuad(ctx, sx1 - yGap1 - yW1, sy1, sx1 - yGap1, sy1, sx2 - yGap2, sy2, sx2 - yGap2 - yW2, sy2, yelCol);
      fillQuad(ctx, sx1 + yGap1, sy1, sx1 + yGap1 + yW1, sy1, sx2 + yGap2 + yW2, sy2, sx2 + yGap2, sy2, yelCol);

      // Reflective yellow cat's-eye stud between double lines every 2 segments
      if (alt && sw1 > 16) {
        ctx.fillStyle = `rgba(255, 232, 130, ${0.85 * (1 - fog)})`;
        ctx.beginPath();
        ctx.arc((sx1 + sx2) * 0.5, (sy1 + sy2) * 0.5, Math.max(0.9, sw1 * 0.012), 0, Math.PI * 2);
        ctx.fill();
      }

      // F. Continuous 3D Steel W-Beam Highway Guardrail along the Ocean Side (True 0.85m physical height!)
      const grSide = isRear ? -1 : 1;
      const gx1 = sx1 + grSide * sw1 * 1.10;
      const gx2 = sx2 + grSide * sw2 * 1.10;
      const m1 = p.s1 * H * 375;
      const m2 = p.s2 * H * 375;
      const railH1 = m1 * 0.72;
      const railH2 = m2 * 0.72;
      const postH1 = m1 * 0.84;
      if (sw1 > 6 && dz1 > 220) {
        const pw = Math.max(1.0, m1 * 0.10);
        ctx.fillStyle = '#4e545c';
        ctx.fillRect(gx1 - pw * 0.5, sy1 - postH1, pw, postH1);
        const beamCol = alt ? '#cfd6de' : '#b8c0ca';
        fillQuad(ctx, gx1, sy1 - railH1, gx1, sy1 - railH1 * 0.52, gx2, sy2 - railH2 * 0.52, gx2, sy2 - railH2, beamCol);
        ctx.strokeStyle = `rgba(255, 255, 255, ${0.48 * (1 - fog)})`;
        ctx.lineWidth = Math.max(0.6, m1 * 0.03);
        ctx.beginPath();
        ctx.moveTo(gx1, sy1 - railH1);
        ctx.lineTo(gx2, sy2 - railH2);
        ctx.stroke();
      }

      // G. Draw Roadside Props strictly ahead of the hood/bumper (dz1 >= 680 in front, >= 380 in rear)
      const minPropDz = isRear ? 380 : 680;
      if (seg.props.length > 0 && dz1 >= minPropDz) {
        ctx.save();
        ctx.beginPath();
        ctx.rect(0, 0, W, Math.max(0, p.clipY));
        ctx.clip();
        for (let pi = 0; pi < seg.props.length; pi++) {
          const prop = seg.props[pi];
          const off = isRear ? -prop.offset : prop.offset;
          const propX = sx1 + sw1 * off;
          drawRoadsideProp(ctx, prop, propX, sy1, p.s1, W, H, fog);
        }
        ctx.restore();
      }

      // H. Draw Friendly Oncoming Traffic Cars ahead of the hood/bumper
      if (dz1 >= minPropDz) {
        for (let ci = 0; ci < trafficCars.length; ci++) {
          const car = trafficCars[ci];
          const carSegIdx = Math.floor((((car.z % TRACK_LEN) + TRACK_LEN) % TRACK_LEN) / SEG_LEN) % TRACK_SEGS;
          if (carSegIdx === p.segIdx) {
            const carPct = ((((car.z % TRACK_LEN) + TRACK_LEN) % TRACK_LEN) % SEG_LEN) / SEG_LEN;
            const tLerp = isRear ? (1 - carPct) : carPct;
            const cx = lerpNum(sx1, sx2, tLerp) + lerpNum(sw1, sw2, tLerp) * (isRear ? -car.offset : car.offset);
            const cy = lerpNum(sy1, sy2, tLerp);
            const cs = lerpNum(p.s1, p.s2, tLerp);
            const csw = lerpNum(sw1, sw2, tLerp);
            ctx.save();
            ctx.beginPath();
            ctx.rect(0, 0, W, Math.max(0, p.clipY));
            ctx.clip();
            draw3DCar(ctx, car, cx, cy, cs, csw, H, isRear, fog);
            ctx.restore();
          }
        }
      }
    }

    // 4. Subtle distant atmospheric mist right along the horizon line for photorealistic depth
    const mistGrad = ctx.createLinearGradient(0, horizonY - 8, 0, horizonY + 14);
    mistGrad.addColorStop(0, 'rgba(205, 224, 240, 0)');
    mistGrad.addColorStop(0.45, `rgba(${rb > 0.5 ? '145,160,175' : '212,230,244'}, ${lerpNum(0.32, 0.42, rb)})`);
    mistGrad.addColorStop(1, 'rgba(205, 224, 240, 0)');
    ctx.fillStyle = mistGrad;
    ctx.fillRect(0, horizonY - 8, W, 22);
  }

  function drawInfiniteRoad() {
    const now = performance.now();
    const dt = Math.min(0.05, Math.max(0.001, (now - lastFrameTime) * 0.001));
    lastFrameTime = now;

    // True Brake & Gas Pedal + Automatic Transmission Driving Physics:
    // - D gear idle cruise: ~32 km/h | Hold Gas: accelerates strongly up to 95 km/h!
    // - R gear idle creep: ~12 km/h  | Hold Gas: accelerates backward up to 30 km/h!
    // - Hold Brake: brakes firmly to 0 km/h and holds stopped (Auto-Hold) until Gas or gear change!
    // - P/N gear + Gas (engine ON): revs engine RPM & exhaust sound while parked!
    const inDrive = state.engineOn && state.gear === 'D';
    const inReverse = state.engineOn && state.gear === 'R';
    const isMovingGear = inDrive || inReverse;

    if (state.brakePressed) {
      // Strong, realistic hydraulic braking deceleration to 0 km/h
      const decel = Math.max(48, Math.abs(roadSpeed) * 2.4) * dt;
      if (Math.abs(roadSpeed) <= decel + 1.2) {
        roadSpeed = 0;
        if (isMovingGear) state.brakeStopped = true;
      } else {
        roadSpeed -= Math.sign(roadSpeed) * decel;
      }
      state.revLevel += (0 - state.revLevel) * Math.min(1, dt * 8);
    } else if (state.gasPressed && state.engineOn) {
      state.brakeStopped = false;
      state.revLevel += (1 - state.revLevel) * Math.min(1, dt * 5.5);
      if (inDrive) {
        // Punchy MINI acceleration up to 95 km/h
        const maxD = 95;
        const accel = (26 + (maxD - Math.max(0, roadSpeed)) * 0.55) * dt;
        roadSpeed = Math.min(maxD, Math.max(0, roadSpeed) + accel);
      } else if (inReverse) {
        const maxR = -30;
        const accel = (16 + (Math.abs(maxR) - Math.abs(Math.min(0, roadSpeed))) * 0.65) * dt;
        roadSpeed = Math.max(maxR, Math.min(0, roadSpeed) - accel);
      } else {
        // P / N gear: car stays stationary while engine revs!
        roadSpeed += (0 - roadSpeed) * Math.min(1, dt * 4.5);
        if (Math.abs(roadSpeed) < 0.2) roadSpeed = 0;
      }
    } else {
      state.revLevel += (0 - state.revLevel) * Math.min(1, dt * 5.0);
      if (!isMovingGear || state.brakeStopped) {
        // Parked, Neutral, Engine Off, or Brake-Stopped -> stay cleanly at 0 km/h
        roadSpeed += (0 - roadSpeed) * Math.min(1, dt * 4.2);
        if (Math.abs(roadSpeed) < 0.2) roadSpeed = 0;
      } else if (inDrive) {
        // Automatic idle cruise (32 km/h); gently coasts down if faster after releasing gas
        const cruiseD = 32;
        const rate = roadSpeed > cruiseD ? 0.62 : 1.45;
        roadSpeed += (cruiseD - roadSpeed) * Math.min(1, dt * rate);
      } else if (inReverse) {
        // Automatic reverse creep (-12 km/h)
        const cruiseR = -12;
        const rate = Math.abs(roadSpeed) > Math.abs(cruiseR) ? 0.95 : 1.65;
        roadSpeed += (cruiseR - roadSpeed) * Math.min(1, dt * rate);
      }
    }

    // Smooth weather blend (sunny <-> rainy overcast)
    rainBlend += ((state.rainOn ? 1 : 0) - rainBlend) * Math.min(1, dt * 2.2);

    // Advance true 3D highway position (40 world units = 1 meter -> 50 km/h = 13.89 m/s = 555.6 units/sec)
    const metersPerSec = roadSpeed / 3.6;
    const dz = metersPerSec * 40 * dt;
    worldZ = ((worldZ + dz) % TRACK_LEN + TRACK_LEN) % TRACK_LEN;

    // Advance friendly oncoming traffic along the coastal loop
    for (let i = 0; i < trafficCars.length; i++) {
      const car = trafficCars[i];
      car.z = ((car.z + (car.speed / 3.6) * 40 * dt) % TRACK_LEN + TRACK_LEN) % TRACK_LEN;
    }

    // Real steering physics + physical rotating MINI steering wheel + curve centrifugal feedback
    smoothedSteer += (state.steerAngle - smoothedSteer) * Math.min(1, dt * 11);
    if (Math.abs(state.steerAngle) < 0.1 && Math.abs(smoothedSteer) < 0.08) smoothedSteer = 0;

    // Physically rotate the real photorealistic steering wheel rotor (±45° road angle -> ±126° real wheel spin!)
    const wheelRotor = document.getElementById('steering-wheel-rotor');
    if (wheelRotor) {
      const visualWheelDeg = smoothedSteer * 2.8;
      wheelRotor.style.transform = `rotate(${visualWheelDeg.toFixed(2)}deg)`;
    }
    const vehAngleEl = document.getElementById('veh-angle');
    if (vehAngleEl) vehAngleEl.textContent = `${Math.round(smoothedSteer)}°`;
    const navArrowEl = document.getElementById('nav-arrow');
    if (navArrowEl) navArrowEl.setAttribute('transform', `translate(150, 68) rotate(${(smoothedSteer * 0.7).toFixed(1)})`);

    const curSegIdx = Math.floor(worldZ / SEG_LEN) % TRACK_SEGS;
    const curCurve = trackSegments[curSegIdx].curve;
    const speedFracMove = roadSpeed / 50;

    if (Math.abs(roadSpeed) > 0.5) {
      playerX += (smoothedSteer / 45) * 1.18 * Math.min(1.6, Math.abs(speedFracMove)) * dt * (roadSpeed >= 0 ? 1 : -0.7);
      playerX -= curCurve * 0.045 * speedFracMove * dt;
      if (Math.abs(state.steerAngle) < 2) {
        playerX += (0.44 - playerX) * Math.min(1, dt * 0.85);
      }
      playerX = Math.max(-0.74, Math.min(0.84, playerX));
      skyOffset += curCurve * 0.0024 * (dz / SEG_LEN);
    }

    updateEngineHumAudio();

    // Update live speedometer, tachometer & digital LCDs
    const kmh = Math.round(Math.abs(roadSpeed));
    const tachSpdEl = document.getElementById('tach-speed-lcd');
    if (tachSpdEl) {
      tachSpdEl.innerHTML = `${kmh} <small>km/h</small>`;
      tachSpdEl.classList.toggle('braking', state.brakePressed || (state.brakeStopped && isMovingGear));
    }
    const badgeEl = document.getElementById('speedo-pointer-badge');
    if (badgeEl) badgeEl.textContent = `${kmh} km/h`;
    const speedFrac = Math.min(240, Math.abs(roadSpeed)) / 240;
    const arcEl = document.getElementById('speedo-arc-progress');
    if (arcEl) {
      const arcFill = speedFrac * 410;
      arcEl.setAttribute('stroke-dasharray', `${arcFill.toFixed(1)} 430`);
    }
    const needleGrp = document.getElementById('speedo-needle-group');
    if (needleGrp) {
      const needleDeg = -135 + speedFrac * 270;
      needleGrp.setAttribute('transform', `rotate(${needleDeg.toFixed(2)} 100 100)`);
    }

    // Realistic dynamic RPM needle (simulates 1st -> 2nd -> 3rd -> 4th gear upshifts + throttle revving!)
    const rpmNeedle = document.getElementById('needle-rpm');
    if (rpmNeedle && state.engineOn) {
      let rpmDeg = -84;
      if (state.gear === 'D') {
        const s = Math.abs(roadSpeed);
        const gearBand = s < 22 ? (s / 22)
          : s < 45 ? ((s - 22) / 23)
            : s < 70 ? ((s - 45) / 25)
              : ((s - 70) / 30);
        const gasBump = state.gasPressed ? 24 : 0;
        rpmDeg = -78 + Math.min(1, gearBand) * 68 + gasBump + Math.sin(now * 0.009) * 1.4;
      } else if (state.gear === 'R') {
        rpmDeg = -78 + (Math.abs(roadSpeed) / 30) * 56 + (state.gasPressed ? 14 : 0);
      } else {
        // P / N gear revving when pressing Gas pedal!
        rpmDeg = -84 + state.revLevel * 102 + (state.revLevel > 0.05 ? Math.sin(now * 0.028) * 2.2 : 0);
      }
      rpmNeedle.style.transform = `rotate(${Math.min(54, rpmDeg).toFixed(1)}deg)`;
    }

    const homeGearEl = document.getElementById('home-gear');
    if (homeGearEl) {
      if (state.brakePressed && isMovingGear) {
        homeGearEl.textContent = kmh > 0 ? `煞車 · ${kmh} km/h` : `${state.gear} · 已煞停`;
      } else if (state.brakeStopped && isMovingGear) {
        homeGearEl.textContent = `${state.gear} · 已煞停`;
      } else {
        homeGearEl.textContent = kmh > 0 ? `${state.gear} · ${kmh} km/h` : `${state.gear} 檔`;
      }
    }
    if (!state.washerActive && state.wiperMode === 0) {
      const subEl = document.getElementById('cluster-sub');
      if (subEl) {
        if (state.brakePressed) subEl.textContent = '煞車';
        else if (state.brakeStopped && isMovingGear) subEl.textContent = '煞停';
        else if (state.gasPressed && state.engineOn) subEl.textContent = '加速';
        else subEl.textContent = (state.climatePower && state.engineOn) ? `${state.cabinTemp}°C` : 'MINI';
      }
    }

    // Subtle suspension bob, braking nose-dive & steering lean on the photorealistic MINI Pepper White hood overlay!
    const hoodImg = document.getElementById('windshield-img');
    const moveAmt = Math.min(1, Math.abs(roadSpeed) / 45);
    if (hoodImg) {
      const bobY = moveAmt * Math.sin(worldZ * 0.012) * 1.15
        + (state.brakePressed && moveAmt > 0.1 ? 1.8 : 0)
        - (state.gasPressed && inDrive ? 1.2 : 0);
      const swayX = -smoothedSteer * 0.09 + moveAmt * Math.sin(worldZ * 0.004) * 0.7;
      hoodImg.style.transform = `translate(${swayX.toFixed(2)}px, ${bobY.toFixed(2)}px) rotate(${(smoothedSteer * 0.028).toFixed(2)}deg)`;
    }

    if (cw > 10 && ch > 10) {
      rctx.clearRect(0, 0, cw, ch);
      render3DRoadScene(rctx, cw, ch, { isRear: false });
    }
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
        labelEl.textContent = `R 檔 ${Math.round(Math.abs(roadSpeed))} km/h`;
      } else {
        labelEl.textContent = state.engineOn ? `後方 · ${state.gear} 檔` : '待機中';
      }
    }

    cctx.clearRect(0, 0, camW, camH);
    render3DRoadScene(cctx, camW, camH, { isRear: true });

    cctx.fillStyle = 'rgba(10, 14, 20, 0.16)';
    cctx.fillRect(0, 0, camW, camH);

    // Pepper White MINI rear bumper lip visible at very bottom of backup camera
    cctx.fillStyle = '#e5dfd1';
    cctx.beginPath();
    cctx.ellipse(camW * 0.5, camH + camH * 0.16, camW * 0.58, camH * 0.24, 0, Math.PI, Math.PI * 2);
    cctx.fill();
    cctx.strokeStyle = 'rgba(180, 152, 114, 0.72)';
    cctx.lineWidth = 1.6;
    cctx.stroke();

    // Dynamic Steering-Responsive Parking Guide Rails
    const bend = smoothedSteer * (camW * 0.0085);
    const botL = camW * 0.24;
    const botR = camW * 0.76;
    const topL = camW * 0.38 + bend;
    const topR = camW * 0.62 + bend;
    const topY = camH * 0.32;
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
        { a: 0.0, b: 0.32, col: '#ff3b30', w: 2.8 },
        { a: 0.34, b: 0.66, col: '#ff9a2e', w: 2.3 },
        { a: 0.68, b: 1.0, col: '#22d37a', w: 2.0 }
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
      cctx.lineWidth = 1.8;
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
    vig.addColorStop(1, 'rgba(0,0,0,0.44)');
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
      const nozzles = [cw * 0.37, cw * 0.63];
      nozzles.forEach((nx, idx) => {
        const targetX = idx === 0 ? cw * 0.31 : cw * 0.69;
        const targetY = ch * 0.28;
        const origY = ch * 0.77;
        const grad = wctx.createLinearGradient(nx, origY, targetX, targetY);
        grad.addColorStop(0, 'rgba(205, 244, 255, 0.9)');
        grad.addColorStop(0.45, 'rgba(165, 232, 255, 0.48)');
        grad.addColorStop(1, 'rgba(255, 255, 255, 0.0)');
        wctx.fillStyle = grad;
        wctx.beginPath();
        wctx.moveTo(nx - 3, origY);
        wctx.lineTo(targetX - cw * 0.11, targetY);
        wctx.lineTo(targetX + cw * 0.11, targetY);
        wctx.lineTo(nx + 3, origY);
        wctx.closePath();
        wctx.fill();

        for (let k = 0; k < 5; k++) {
          sprayParticles.push({
            x: nx + (Math.random() - 0.5) * 8,
            y: origY,
            vx: (targetX - nx) / 14 + (Math.random() - 0.5) * 4.5,
            vy: (targetY - origY) / 14 + (Math.random() - 0.5) * 2.2,
            life: 14 + Math.random() * 10
          });
        }
      });
    }

    sprayParticles = sprayParticles.filter((p) => {
      p.x += p.vx;
      p.y += p.vy;
      p.vy += 0.22;
      p.life--;
      wctx.fillStyle = `rgba(220, 246, 255, ${Math.max(0, p.life / 24)})`;
      wctx.beginPath();
      wctx.arc(p.x, p.y, 1.9 + Math.random() * 1.5, 0, Math.PI * 2);
      wctx.fill();
      return p.life > 0;
    });

    if (state.rainOn) {
      wctx.strokeStyle = 'rgba(215, 238, 255, 0.48)';
      wctx.lineWidth = 1.3;
      for (let i = 0; i < 26; i++) {
        const rx = Math.random() * cw;
        const ry = Math.random() * ch * 0.80;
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

    const p1x = cw * 0.36, p2x = cw * 0.64, py = ch * 0.80;
    const armLen = Math.min(cw * 0.25, ch * 0.70);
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
      return d.y < ch * 0.72;
    });

    if (wiperAngle > 0.005) {
      drawWiperBlade(p1x, py, armLen, wiperAngle);
      drawWiperBlade(p2x, py, armLen, wiperAngle);
    }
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

    document.querySelectorAll('.gear-pill').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.gear === state.gear);
    });
    document.getElementById('cluster-gear').textContent = state.gear;

    // R55 Single Tachometer Needle (0..8 x1000 RPM)
    const rpmDeg = state.engineOn
      ? (state.gear === 'D' ? -16 : state.gear === 'R' ? -52 : -84)
      : -122;
    document.getElementById('needle-rpm').style.transform = `rotate(${rpmDeg}deg)`;

    const wsImg = document.getElementById('windshield-img');
    if (Math.abs(roadSpeed) < 0.2) {
      wsImg.style.transform = `scale(1) rotate(${(state.steerAngle * 0.03).toFixed(2)}deg)`;
    }
    document.getElementById('sunglasses-tint').classList.toggle('on', state.sunglassesOn);
    document.getElementById('flashlight-beam').classList.toggle('on', state.flashlightOn);

    // R55 Single-Zone Auto Climate Control
    const on = state.engineOn && state.climatePower;
    const tempLcd = document.getElementById('lcd-temp');
    tempLcd.textContent = on ? `${state.cabinTemp}°C` : '--°';
    tempLcd.classList.toggle('off', !on);

    document.getElementById('lcd-auto').classList.toggle('auto-on', on && state.autoMode);
    document.getElementById('lcd-ac').classList.toggle('ac-on', on && state.acOn);
    document.getElementById('btn-auto').classList.toggle('active', on && state.autoMode);
    document.getElementById('btn-ac').classList.toggle('on-blue', on && state.acOn);
    document.getElementById('btn-rain').classList.toggle('on-blue', state.rainOn);

    document.querySelectorAll('#fan-bars .fan-bar').forEach((b, idx) => {
      b.classList.toggle('lit', on && idx < state.fanLevel);
    });
    const coolFlow = on && state.fanLevel > 0;
    document.getElementById('ac-breeze-bar').classList.toggle('on', coolFlow);
    document.getElementById('passenger-vent-tag').classList.toggle('on', coolFlow);
    document.getElementById('passenger-vent-tag').textContent = `❄ ${state.cabinTemp}°C · ${state.fanLevel}格`;
    updateFanAudio();

    // Mood Light Button (8 solid colors + long-press auto-rainbow!)
    const mood = MOOD_PRESETS[state.moodIndex];
    const moodBtn = document.getElementById('btn-mood');
    if (cockpit && state.moodAuto) {
      cockpit.classList.remove('mood-off');
    }
    moodBtn.classList.toggle('active', state.moodAuto || mood.id !== 'off');
    moodBtn.classList.toggle('mood-auto', state.engineOn && state.moodAuto);
    moodBtn.querySelector('span').textContent = state.moodAuto
      ? '🌈 多彩'
      : (mood.id === 'off' ? '💡 關' : `💡 ${mood.label.slice(0, 2)}`);
    syncMoodAutoTimer();

    // Clubman Vehicle Status Diagram
    const diag = document.getElementById('mini-diagram-box');
    diag.classList.toggle('doors-open', state.splitDoorsOpen);
    document.getElementById('veh-doors').textContent = state.splitDoorsOpen ? '尾門開' : '尾門關';
    document.getElementById('veh-angle').textContent = `${Math.round(state.steerAngle)}°`;

    syncBlinkerTimer();
    syncReverseBeep();
    syncRadioTimer();

    const wiperNames = ['雨刷: 關', '雨刷: 慢', '雨刷: 快'];
    document.getElementById('stalk-status').textContent = state.washerActive ? '噴水中!' : wiperNames[state.wiperMode];
    document.getElementById('stalk-down').classList.toggle('active', state.engineOn && state.wiperMode > 0);
    document.getElementById('cluster-sub').textContent =
      state.washerActive ? 'WASH' : state.wiperMode > 0 ? `W${state.wiperMode}` : (on ? `${state.cabinTemp}°C` : 'MINI');

    document.getElementById('upper-secret-box').classList.toggle('open', state.upperBoxOpen);
    document.getElementById('panel-right').classList.toggle('gb-open', state.gloveboxOpen);
    document.getElementById('gb-sun').classList.toggle('active', state.sunglassesOn);
    document.getElementById('gb-flash').classList.toggle('active', state.flashlightOn);

    document.getElementById('home-ac').textContent = on ? `${state.cabinTemp}°C·${state.fanLevel}格` : '已關閉';
    document.getElementById('home-gear').textContent = `${state.gear} 檔`;
    document.getElementById('home-doors').textContent = state.splitDoorsOpen ? '對開尾門已開' : 'Hyde Park · 就緒';
    document.getElementById('home-engine').textContent = state.engineOn ? '已啟動' : '未點火';
    document.getElementById('nav-arrow').setAttribute('transform', `translate(150, 68) rotate(${state.steerAngle * 0.7})`);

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
    showToast(`🔑 請先按方向盤右側「START ENGINE」發動引擎，才能${actionLabel}！`);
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
    if (state.moodAuto) {
      state.moodAuto = false;
      const mood = MOOD_PRESETS[state.moodIndex];
      if (mood.id === 'off') state.moodIndex = 0;
      playClick(920, 0.05, 0.18);
      showToast(`✨ 切回單色氛圍燈：${MOOD_PRESETS[state.moodIndex].label}（長按開啟多彩）`);
      render();
      return;
    }
    state.moodIndex = (state.moodIndex + 1) % MOOD_PRESETS.length;
    const mood = MOOD_PRESETS[state.moodIndex];
    playClick(mood.id === 'off' ? 440 : 980, 0.05, 0.18);
    showToast(mood.id === 'off' ? '💡 車室氛圍燈已關閉（長按可開多彩）' : `✨ MINI 車室氛圍燈：${mood.label}（長按多彩變換）`);
    render();
  }

  function toggleMoodAuto() {
    if (!requireEngine('開啟多彩氛圍燈')) return;
    state.moodAuto = !state.moodAuto;
    if (state.moodAuto) {
      if (MOOD_PRESETS[state.moodIndex].id === 'off') state.moodIndex = 0;
      playChime([523.25, 659.25, 783.99, 1046.5], 0.16);
      showToast('🌈 氣氛燈多彩自動變換啟動！（短按可切回單色）');
    } else {
      playClick(640, 0.05, 0.16);
      showToast(`✨ 已切回單色氛圍燈：${MOOD_PRESETS[state.moodIndex].label}`);
    }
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
    showToast('💦 前擋風玻璃噴水＋雨刷清潔！');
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
      showToast('🌧 雨刷慢速擺動');
    } else if (state.wiperMode === 2) {
      state.washerActive = false;
      playClick(760 + state.wiperMode * 160, 0.06, 0.2);
      wiperMoving = true;
      wiperPauseFrames = 0;
      showToast('🌧 雨刷快速擺動');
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
      showToast('雨刷已停止');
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
        showToast('🚗 MINI Hyde Park 引擎啟動！出發兜風囉');
      } else {
        state.gear = 'P';
        state.climatePower = false;
        state.autoMode = false;
        state.acOn = false;
        state.fanLevel = 0;
        state.recirc = false;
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
        state.gasPressed = false;
        state.brakePressed = false;
        state.brakeStopped = false;
        state.revLevel = 0;
        document.getElementById('pedal-brake')?.classList.remove('pressed');
        document.getElementById('pedal-gas')?.classList.remove('pressed');
        stopFanNodeNow();
        stopRadioNow();
        stopSprayNow();
        stopEngineHumNow();
        playClick(300, 0.16, 0.24);
        showToast('引擎已熄火，所有系統已關閉並切回 P 檔');
      }
      render();
    });

    // Hazard Warning Button
    document.getElementById('btn-hazard').addEventListener('click', () => {
      state.hazardOn = !state.hazardOn;
      playClick(760, 0.06, 0.2);
      showToast(state.hazardOn ? '⚠ 雙黃警示燈開啟' : '雙黃警示燈關閉');
      render();
    });

    // R55 Single-Zone Auto Climate Control
    document.getElementById('btn-auto').addEventListener('click', () => {
      if (!requireEngine('開啟空調')) return;
      state.autoStartedClimateByAC = false;
      if (state.autoMode && state.climatePower && state.cabinTemp === 23 && state.fanLevel === 2) {
        state.climatePower = false;
        state.autoMode = false;
        state.acOn = false;
        state.fanLevel = 0;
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
        if (!state.acOn && state.autoStartedClimateByAC && !state.autoMode) {
          state.climatePower = false;
          state.fanLevel = 0;
          state.autoStartedClimateByAC = false;
          stopFanNodeNow();
        }
      }
      showToast(state.acOn ? '❄ A/C 冷氣開啟' : 'A/C 冷氣關閉');
      render();
    });

    document.getElementById('btn-rain').addEventListener('click', () => {
      state.rainOn = !state.rainOn;
      playClick(680, 0.06, 0.18);
      showToast(state.rainOn ? '🌧 開始下雨了！發動後可按雨刷清潔' : '☀ 天氣放晴囉');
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
      state.fanLevel = Math.min(7, state.fanLevel + 1);
      playClick(960, 0.05, 0.18);
      showToast(`風量：${state.fanLevel} 格`);
      render();
    });

    document.getElementById('mini-diagram-box').addEventListener('click', toggleSplitDoors);

    // Gears (P / R / N / D) + Mood Light (short tap: cycle colors; long press: auto rainbow)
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
        state.brakeStopped = false;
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
          showToast(`已切換到 D 前進檔，按油門可加速、按煞車可停車！${doorNote}`);
        } else if (state.gear === 'N') {
          showToast('已切換到 N 空檔');
        } else {
          showToast('已切回 P 駐車檔');
        }
        render();
      });
    });

    const moodBtnEl = document.getElementById('btn-mood');
    let moodHoldTimer = null;
    let moodLongTriggered = false;
    const clearMoodHold = () => {
      if (moodHoldTimer) {
        clearTimeout(moodHoldTimer);
        moodHoldTimer = null;
      }
    };
    moodBtnEl.addEventListener('pointerdown', () => {
      clearMoodHold();
      moodLongTriggered = false;
      moodHoldTimer = setTimeout(() => {
        moodHoldTimer = null;
        moodLongTriggered = true;
        toggleMoodAuto();
      }, 480);
    });
    ['pointerup', 'pointercancel', 'pointerleave'].forEach((ev) => {
      moodBtnEl.addEventListener(ev, clearMoodHold);
    });
    moodBtnEl.addEventListener('contextmenu', (e) => e.preventDefault());
    moodBtnEl.addEventListener('click', () => {
      if (moodLongTriggered) {
        moodLongTriggered = false;
        return;
      }
      cycleMoodLight();
    });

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

    const sigLBtn = document.getElementById('sig-l');
    const sigRBtn = document.getElementById('sig-r');
    const hornBtn = document.getElementById('horn-btn');
    [sigLBtn, sigRBtn, hornBtn].forEach((el) => {
      el?.addEventListener('pointerdown', (e) => e.stopPropagation());
    });

    sigLBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      if (!requireEngine('開啟左轉燈')) return;
      state.signal = state.signal === 'L' ? null : 'L';
      if (!state.signal && !state.hazardOn) playClick(460, 0.04, 0.12);
      showToast(state.signal === 'L' ? '◀ 左轉方向燈' : '左轉方向燈關閉');
      render();
    });
    sigRBtn.addEventListener('click', (e) => {
      e.stopPropagation();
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

    // Real Rotating MINI Steering Wheel (true tangential rim rotation + smooth center drag + caster return!)
    const wheel = document.getElementById('steering-wheel');
    let wheelPointerId = null;
    let prevPtrX = 0;
    let prevPtrY = 0;
    let visualWheelDragDeg = 0;

    wheel.addEventListener('pointerdown', (e) => {
      if (e.target.closest('#horn-btn, #sig-l, #sig-r')) return;
      wheelPointerId = e.pointerId;
      prevPtrX = e.clientX;
      prevPtrY = e.clientY;
      visualWheelDragDeg = smoothedSteer * 2.8;
      wheel.setPointerCapture?.(e.pointerId);
    });
    wheel.addEventListener('pointermove', (e) => {
      if (wheelPointerId !== e.pointerId) return;
      const rect = wheel.getBoundingClientRect();
      const cx = rect.left + rect.width * 0.5;
      const cy = rect.top + rect.height * 0.5;
      const r = Math.max(24, rect.width * 0.5);
      const dx = e.clientX - prevPtrX;
      const dy = e.clientY - prevPtrY;
      prevPtrX = e.clientX;
      prevPtrY = e.clientY;

      const rx = e.clientX - cx;
      const ry = e.clientY - cy;
      const dist = Math.hypot(rx, ry);
      let dDeg = 0;
      if (dist > r * 0.28) {
        // Clockwise unit tangent at current rim touch point: (-ry/dist, rx/dist)
        const tx = -ry / dist;
        const ty = rx / dist;
        const tangDist = dx * tx + dy * ty;
        dDeg = (tangDist / Math.max(dist, r * 0.52)) * (180 / Math.PI) * 1.15;
      } else {
        // Smooth horizontal fallback near the hub center
        dDeg = (dx / r) * 115;
      }
      visualWheelDragDeg = Math.max(-126, Math.min(126, visualWheelDragDeg + dDeg));
      state.steerAngle = visualWheelDragDeg / 2.8;
    });
    const endWheel = (e) => {
      if (wheelPointerId === null) return;
      if (e && e.pointerId !== undefined && e.pointerId !== wheelPointerId) return;
      wheelPointerId = null;
      state.steerAngle = 0;
    };
    wheel.addEventListener('pointerup', endWheel);
    wheel.addEventListener('pointercancel', endWheel);

    // Interactive Multi-Touch Footwell Pedals: Brake (煞車) & Gas (油門)
    const brakeBtn = document.getElementById('pedal-brake');
    const gasBtn = document.getElementById('pedal-gas');

    const setBrakeState = (pressed, fromUser = true) => {
      if (state.brakePressed === pressed) return;
      state.brakePressed = pressed;
      brakeBtn?.classList.toggle('pressed', pressed);
      if (pressed && fromUser) {
        if (Math.abs(roadSpeed) > 3) {
          playBrakeSound(Math.min(1, Math.abs(roadSpeed) / 55));
          showToast('🛑 煞車減速停車中...');
        } else if (state.engineOn && (state.gear === 'D' || state.gear === 'R')) {
          state.brakeStopped = true;
          playClick(340, 0.05, 0.16);
          showToast('🛑 已踩住煞車停車（按油門可再出發）');
        } else {
          playClick(340, 0.045, 0.14);
        }
      }
    };

    const setGasState = (pressed, fromUser = true) => {
      if (state.gasPressed === pressed) return;
      if (pressed && !state.engineOn) {
        if (fromUser) requireEngine('踩油門加速');
        return;
      }
      state.gasPressed = pressed;
      gasBtn?.classList.toggle('pressed', pressed);
      if (pressed && fromUser) {
        state.brakeStopped = false;
        if (state.gear === 'D') {
          showToast('🚀 油門加速前進中！');
        } else if (state.gear === 'R') {
          showToast('🔄 油門加速倒車中！');
        } else {
          showToast('💨 空檔催油門！轟隆隆～（打 D 檔就能開動）');
        }
      }
    };

    if (brakeBtn) {
      let brakePointerId = null;
      brakeBtn.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        e.stopPropagation();
        brakePointerId = e.pointerId;
        brakeBtn.setPointerCapture?.(e.pointerId);
        setBrakeState(true, true);
      });
      const releaseBrake = (e) => {
        if (brakePointerId !== null && e && e.pointerId !== brakePointerId) return;
        brakePointerId = null;
        setBrakeState(false, false);
      };
      brakeBtn.addEventListener('pointerup', releaseBrake);
      brakeBtn.addEventListener('pointercancel', releaseBrake);
      brakeBtn.addEventListener('contextmenu', (e) => e.preventDefault());
    }

    if (gasBtn) {
      let gasPointerId = null;
      gasBtn.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        e.stopPropagation();
        gasPointerId = e.pointerId;
        gasBtn.setPointerCapture?.(e.pointerId);
        setGasState(true, true);
      });
      const releaseGas = (e) => {
        if (gasPointerId !== null && e && e.pointerId !== gasPointerId) return;
        gasPointerId = null;
        setGasState(false, false);
      };
      gasBtn.addEventListener('pointerup', releaseGas);
      gasBtn.addEventListener('pointercancel', releaseGas);
      gasBtn.addEventListener('contextmenu', (e) => e.preventDefault());
    }

    window.addEventListener('keydown', (e) => {
      if (e.key === 'ArrowLeft' || e.key === 'a' || e.key === 'A') {
        state.steerAngle = -38;
      } else if (e.key === 'ArrowRight' || e.key === 'd' || e.key === 'D') {
        state.steerAngle = 38;
      } else if (e.key === 'ArrowUp' || e.key === 'w' || e.key === 'W') {
        if (!e.repeat) setGasState(true, true);
      } else if (e.key === 'ArrowDown' || e.key === ' ') {
        if (e.key === ' ') e.preventDefault();
        if (!e.repeat) setBrakeState(true, true);
      }
    });
    window.addEventListener('keyup', (e) => {
      if (e.key === 'ArrowLeft' || e.key === 'a' || e.key === 'A' || e.key === 'ArrowRight' || e.key === 'd' || e.key === 'D') {
        state.steerAngle = 0;
      } else if (e.key === 'ArrowUp' || e.key === 'w' || e.key === 'W') {
        setGasState(false, false);
      } else if (e.key === 'ArrowDown' || e.key === ' ') {
        setBrakeState(false, false);
      }
    });

    hornBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      playHorn();
      showToast('📢 叭叭！（MINI 雙音喇叭）');
    });

    // Upper Secret Glovebox (open via Pepper White panel OR real chrome oval push button!)
    const toggleUpperBox = (forceState) => {
      state.upperBoxOpen = typeof forceState === 'boolean' ? forceState : !state.upperBoxOpen;
      playGloveboxSound(state.upperBoxOpen);
      showToast(state.upperBoxOpen ? '✨ 上層手套箱已打開！點裡面小寶物看看' : '上層手套箱已關妥');
      render();
    };
    document.getElementById('upper-open-btn').addEventListener('click', () => toggleUpperBox(true));
    document.getElementById('upper-close-btn').addEventListener('click', () => toggleUpperBox(false));
    document.getElementById('upper-push-btn').addEventListener('click', () => toggleUpperBox());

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

    // Lower Main Glovebox
    document.getElementById('glovebox-open-btn').addEventListener('click', () => {
      state.gloveboxOpen = true;
      playGloveboxSound(true);
      showToast('下層手套箱已打開！點裡面的寶貝看看');
      render();
    });
    document.getElementById('glovebox-close-btn').addEventListener('click', () => {
      state.gloveboxOpen = false;
      playGloveboxSound(false);
      showToast('下層手套箱已關上');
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
      let swReloading = false;
      navigator.serviceWorker.addEventListener('controllerchange', () => {
        if (swReloading) return;
        swReloading = true;
        window.location.reload();
      });
      navigator.serviceWorker.register('./sw.js', { updateViaCache: 'none' })
        .then((reg) => { reg.update().catch(() => {}); })
        .catch(() => {});
    }
  }

  bindEvents();
  render();
  requestAnimationFrame(() => {
    resizeCanvas();
    tickWindshield();
  });
})();
