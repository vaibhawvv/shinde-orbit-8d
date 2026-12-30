(() => {
  const DEFAULTS = { on: false, seconds: 10, width: 70, reverb: 20, bass: true, height: 20, low: 2, mid: 0, high: 1 };
  let settings = { ...DEFAULTS };
  let ctx = null;
  const graphs = new WeakMap(); // one audio graph per <video>
  let current = null;

  const videos = () => [...document.querySelectorAll('video')];
  const activeVideo = () => videos().find(v => !v.paused) || videos()[0];
  const set = (param, value) => param.setTargetAtTime(value, ctx.currentTime, 0.05);

  function impulse(seconds) {
    const len = Math.floor(ctx.sampleRate * seconds);
    const buf = ctx.createBuffer(2, len, ctx.sampleRate);
    for (let c = 0; c < 2; c++) {
      const data = buf.getChannelData(c);
      for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 3);
    }
    return buf;
  }

  function filter(type) {
    const f = ctx.createBiquadFilter();
    f.type = type; f.frequency.value = 150; f.Q.value = Math.SQRT1_2;
    return f;
  }

  function build(video) {
    const source = ctx.createMediaElementSource(video);
    const g = { video, source, bypass: ctx.createGain(), input: ctx.createGain(), oscs: [], radii: [], heights: [] };
    source.connect(g.bypass).connect(ctx.destination);
    source.connect(g.input);

    const limiter = ctx.createDynamicsCompressor();
    limiter.threshold.value = -3; limiter.knee.value = 0;
    limiter.ratio.value = 20; limiter.attack.value = 0.003; limiter.release.value = 0.2;
    g.out = ctx.createGain();
    limiter.connect(g.out).connect(ctx.destination);

    // Three-band custom EQ, applied before the 3D stage.
    const band = (type, hz) => {
      const f = ctx.createBiquadFilter();
      f.type = type; f.frequency.value = hz; f.Q.value = 0.8;
      return f;
    };
    g.low = band('lowshelf', 110);
    g.mid = band('peaking', 2000);
    g.high = band('highshelf', 8000);
    g.input.connect(g.low).connect(g.mid).connect(g.high);

    // Bass stays in the centre; everything above 150 Hz moves.
    const low1 = filter('lowpass'), low2 = filter('lowpass');
    const high1 = filter('highpass'), high2 = filter('highpass');
    g.high.connect(low1).connect(low2);
    g.high.connect(high1).connect(high2);
    g.bassCentre = ctx.createGain();
    g.bassMove = ctx.createGain();
    low2.connect(g.bassCentre).connect(limiter);
    const moving = ctx.createGain();
    high2.connect(moving);
    low2.connect(g.bassMove).connect(moving);

    const split = ctx.createChannelSplitter(2);
    const stereo = ctx.createGain();
    stereo.channelCount = 2; stereo.channelCountMode = 'explicit';
    moving.connect(stereo).connect(split);

    const start = ctx.currentTime + 0.02;
    const orbit = (param, real, imag, radii = g.radii) => {
      const osc = ctx.createOscillator();
      osc.setPeriodicWave(ctx.createPeriodicWave(
        new Float32Array([0, real]), new Float32Array([0, imag]),
        { disableNormalization: true }));
      osc.frequency.value = 1 / settings.seconds;
      const radius = ctx.createGain();
      radius.gain.value = 0;
      osc.connect(radius).connect(param);
      osc.start(start);
      g.oscs.push(osc); radii.push(radius);
    };

    // Left and right channels orbit 60 degrees apart, so stereo width survives.
    [-Math.PI / 6, Math.PI / 6].forEach((phase, channel) => {
      const panner = ctx.createPanner();
      panner.panningModel = 'HRTF';
      panner.rolloffFactor = 0;
      panner.positionX.value = 0;
      panner.positionY.value = 0;
      panner.positionZ.value = 0;
      split.connect(panner, channel);
      panner.connect(limiter);
      orbit(panner.positionX, Math.sin(phase), Math.cos(phase));
      orbit(panner.positionZ, -Math.cos(phase), Math.sin(phase));
      orbit(panner.positionY, Math.sin(phase), Math.cos(phase), g.heights);
    });

    const reverb = ctx.createConvolver();
    reverb.buffer = impulse(2);
    g.wet = ctx.createGain();
    const preDelay = ctx.createDelay(0.1);
    preDelay.delayTime.value = 0.025;
    high2.connect(preDelay).connect(reverb).connect(g.wet).connect(limiter);

    // Soft early wall reflections help the sound feel outside your head.
    const merger = ctx.createChannelMerger(2);
    [0.011, 0.017].forEach((time, channel) => {
      const delay = ctx.createDelay(0.1), damp = ctx.createBiquadFilter(), level = ctx.createGain();
      delay.delayTime.value = time;
      damp.type = 'lowpass'; damp.frequency.value = 5000;
      level.gain.value = 0.35;
      high2.connect(delay).connect(damp).connect(level).connect(merger, 0, channel);
    });
    merger.connect(g.wet);
    return g;
  }

  function update(g) {
    const on = settings.on;
    set(g.bypass.gain, on ? 0 : 1);
    set(g.input.gain, on ? 1 : 0);
    set(g.out.gain, on ? 0.85 : 0);
    for (const key of ['low', 'mid', 'high']) set(g[key].gain, settings[key]);
    g.heights.forEach(r => set(r.gain, settings.height / 100));
    g.oscs.forEach(o => set(o.frequency, 1 / settings.seconds));
    g.radii.forEach(r => set(r.gain, 0.2 + settings.width / 100 * 2));
    set(g.wet.gain, settings.reverb / 100 * 0.6);
    set(g.bassCentre.gain, settings.bass ? 1 : 0);
    set(g.bassMove.gain, settings.bass ? 0 : 1);
  }

  async function apply() {
    const video = activeVideo();
    if (!video) return;
    if (!settings.on && !graphs.has(video)) return; // leave audio untouched
    ctx = ctx || new AudioContext({ latencyHint: 'playback' });
    if (ctx.state !== 'running') {
      // Never hook the video before audio is allowed, or it would go silent.
      await Promise.race([ctx.resume(), new Promise(r => setTimeout(r, 300))]);
      if (ctx.state !== 'running') return;
    }
    if (!graphs.has(video)) graphs.set(video, build(video));
    current = graphs.get(video);
    videos().forEach(v => graphs.has(v) && update(graphs.get(v)));
  }

  const run = () => apply().catch(err => console.warn('Orbit 8D:', err));

  chrome.storage.sync.get(DEFAULTS, s => { settings = s; run(); });
  chrome.storage.onChanged.addListener(changes => {
    for (const key in changes) settings[key] = changes[key].newValue;
    run();
  });
  document.addEventListener('playing', run, true);
  document.addEventListener('click', run, true);
  document.addEventListener('keydown', run, true);

  let panel = null;
  const closePanel = () => { if (panel) panel.remove(); panel = null; };
  function togglePanel() {
    if (panel) return closePanel();
    panel = document.createElement('iframe');
    panel.src = chrome.runtime.getURL('popup.html');
    panel.title = 'Shinde Orbit 8D v2';
    panel.style.cssText = 'position:fixed;top:70px;right:16px;width:316px;' +
      'height:min(700px,calc(100vh - 86px));border:1px solid rgba(255,255,255,.3);' +
      'border-radius:20px;background:transparent;color-scheme:normal;z-index:2147483647;' +
      'backdrop-filter:blur(14px) saturate(1.4);box-shadow:0 12px 40px rgba(0,0,0,.35);';
    document.documentElement.append(panel);
  }
  window.addEventListener('message', e => {
    if (panel && e.source === panel.contentWindow && e.data === 'orbit-close') closePanel();
  });

  chrome.runtime.onMessage.addListener((msg, sender, reply) => {
    if (msg === 'toggle') return togglePanel();
    if (msg !== 'status') return;
    const video = activeVideo();
    reply({ video: !!video, ready: !!(video && current && current.video === video && ctx.state === 'running') });
  });
})();
