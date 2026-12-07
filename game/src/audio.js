// Synthesized sound: no audio files, everything is WebAudio oscillators and filtered noise —
// a crowd bed that swells with the play, kicks, passes, whistles, the post's ping, goal horns.

export function createAudio() {
  let ctx = null;
  let master = null;
  let crowdGain = null;
  let muted = false;

  function ensure() {
    if (ctx) {
      if (ctx.state === 'suspended') ctx.resume();
      return true;
    }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return false;
    ctx = new AC();
    master = ctx.createGain();
    master.gain.value = muted ? 0 : 0.55;
    master.connect(ctx.destination);
    startCrowdBed();
    return true;
  }

  function noiseBuffer(seconds = 2) {
    const buf = ctx.createBuffer(1, ctx.sampleRate * seconds, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    return buf;
  }

  function startCrowdBed() {
    const src = ctx.createBufferSource();
    src.buffer = noiseBuffer(3);
    src.loop = true;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 520;
    crowdGain = ctx.createGain();
    crowdGain.gain.value = 0.035;
    src.connect(filter).connect(crowdGain).connect(master);
    src.start();
  }

  function thump(freqFrom, freqTo, dur, gainPeak, type = 'sine') {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    const t = ctx.currentTime;
    osc.type = type;
    osc.frequency.setValueAtTime(freqFrom, t);
    osc.frequency.exponentialRampToValueAtTime(Math.max(20, freqTo), t + dur);
    gain.gain.setValueAtTime(gainPeak, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + dur);
    osc.connect(gain).connect(master);
    osc.start(t);
    osc.stop(t + dur + 0.02);
  }

  function noiseBurst(dur, gainPeak, filterFreq, type = 'bandpass') {
    const src = ctx.createBufferSource();
    src.buffer = noiseBuffer(1);
    const filter = ctx.createBiquadFilter();
    filter.type = type;
    filter.frequency.value = filterFreq;
    const gain = ctx.createGain();
    const t = ctx.currentTime;
    gain.gain.setValueAtTime(gainPeak, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + dur);
    src.connect(filter).connect(gain).connect(master);
    src.start(t);
    src.stop(t + dur + 0.02);
  }

  function whistle(kind) {
    const blasts = kind === 'fulltime' ? 3 : 1;
    for (let i = 0; i < blasts; i++) {
      const t = ctx.currentTime + i * 0.32;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'square';
      osc.frequency.value = 2150;
      const lfo = ctx.createOscillator();
      const lfoGain = ctx.createGain();
      lfo.frequency.value = 38;
      lfoGain.gain.value = 160;
      lfo.connect(lfoGain).connect(osc.frequency);
      const dur = kind === 'fulltime' && i === 2 ? 0.5 : 0.16;
      gain.gain.setValueAtTime(0.0001, t);
      gain.gain.exponentialRampToValueAtTime(0.08, t + 0.02);
      gain.gain.setValueAtTime(0.08, t + dur - 0.03);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      osc.connect(gain).connect(master);
      osc.start(t);
      lfo.start(t);
      osc.stop(t + dur + 0.02);
      lfo.stop(t + dur + 0.02);
    }
  }

  function cheer(big) {
    noiseBurst(big ? 1.6 : 0.7, big ? 0.3 : 0.14, 900, 'bandpass');
    if (big) {
      thump(233, 233, 0.9, 0.1, 'sawtooth');
      thump(349, 349, 0.9, 0.06, 'sawtooth');
    }
  }

  return {
    unlock() {
      ensure();
    },
    setMuted(m) {
      muted = m;
      if (master) master.gain.value = m ? 0 : 0.55;
    },
    setCrowd(level) {
      if (crowdGain) crowdGain.gain.setTargetAtTime(0.02 + level * 0.09, ctx.currentTime, 0.4);
    },
    play(event) {
      if (!ctx || muted) return;
      switch (event.type) {
        case 'pass':
          noiseBurst(0.05, 0.12, 1800);
          break;
        case 'lob':
          thump(180, 70, 0.12, 0.2);
          break;
        case 'shot':
          thump(150, 45, 0.16, 0.32);
          break;
        case 'tackle':
          noiseBurst(0.09, 0.16, 700);
          break;
        case 'post':
          thump(1560, 1500, 0.5, 0.14, 'triangle');
          thump(2340, 2300, 0.3, 0.06, 'triangle');
          break;
        case 'save':
        case 'block':
          thump(110, 55, 0.12, 0.22);
          cheer(false);
          break;
        case 'goal':
          whistle('goal');
          cheer(true);
          break;
        case 'whistle':
          whistle(event.kind);
          break;
        case 'corner':
        case 'throwin':
        case 'goalkick':
          noiseBurst(0.06, 0.05, 1200);
          break;
        case 'bounce':
          thump(95, 60, 0.06, 0.08);
          break;
        case 'ui':
          thump(660, 660, 0.05, 0.06, 'triangle');
          break;
        default:
          break;
      }
    },
  };
}
