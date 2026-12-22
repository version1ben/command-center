/* The place behind the panels: 180 degree renders you look around in. */
const World = (() => {
  'use strict';
  const RAD = Math.PI / 180, calm = matchMedia('(prefers-reduced-motion: reduce)');
  // yaw/pitch: the middle of each scene's slow pan. sweep: how far it travels either side (null = corner to corner).
  // small: the same on narrow screens, aimed at the subject
  const VIEWS = {
    pool: { yaw: 0, pitch: -4, fov: 56, sweep: null, small: { yaw: 0, pitch: -4, fov: 70, sweep: null } },
    sleep: { yaw: 0, pitch: -8, fov: 56, sweep: 9, small: { yaw: -27, pitch: -17, fov: 70, sweep: 7 } },
    gym: { yaw: 54, pitch: -6, fov: 62, sweep: 5, small: { yaw: 12, pitch: -12, fov: 74, sweep: 16 } },
    code: { yaw: 11, pitch: -9, fov: 64, sweep: 4.5, small: { yaw: -21, pitch: -19, fov: 76, sweep: 6 } },
    shop: { yaw: 2, pitch: -12, fov: 60, sweep: 5, small: { yaw: -27, pitch: -29, fov: 70, sweep: 6 } },
  };
  const PAN = 75; // seconds from the far left to the far right of a full pan
  const canvas = document.getElementById('world');
  const gl = location.protocol === 'file:' ? null : canvas.getContext('webgl2', { antialias: false, alpha: false, powerPreference: 'high-performance' });
  let name = 'pool', onReady = () => {}, started = false;
  const begin = () => { if (!started) { started = true; onReady(); } };
  // The slow opening is for the first visit. After that the panels are there straight away
  const SEEN = 'command-center-seen'; let seen = false; try { seen = !!localStorage.getItem(SEEN); } catch {}
  const intro = !seen && !calm.matches; if (!intro) begin();

  // No WebGL, or opened straight from disk (browsers block textures there): a still view
  if (!gl) {
    canvas.remove(); const el = document.createElement('div'); el.id = 'still'; document.body.prepend(el);
    const go = n => { name = n; const v = VIEWS[n], small = innerWidth < 1000, y = small ? v.small.yaw : v.yaw, p = small ? v.small.pitch : v.pitch;
      el.style.backgroundImage = `url(scenes/${n}-m.jpg)`; el.style.backgroundPosition = `${50 + y / .9}% ${50 - p * 1.4}%`; };
    go('pool'); setTimeout(begin, 60);
    return { go, ready: f => { onReady = f; if (started) f(); }, free() {}, warm() {} };
  }

  const VS = `#version 300 es
  in vec2 p; out vec2 v; void main() { v = p; gl_Position = vec4(p, 0, 1); }`;
  const FS = `#version 300 es
  precision highp float; in vec2 v; out vec4 o;
  uniform sampler2D A, Am, B, Bm; uniform vec4 look, lookB; uniform vec3 head, headB; uniform float mixv, time, open, asp; uniform vec2 eye;
  const float PI = 3.14159265;
  float h(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
  float n(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(h(i), h(i + vec2(1, 0)), f.x), mix(h(i + vec2(0, 1)), h(i + vec2(1)), f.x), f.y); }
  vec2 uv(vec3 d) { return vec2(atan(d.x, -d.z) / PI + .5, .5 - asin(clamp(d.y, -1., 1.)) / (PI * .5)); }
  vec3 dir(vec4 l) { vec3 d = normalize(vec3(v.x * l.z * asp, v.y * l.z, -1)); float c = cos(l.y), s = sin(l.y); d = vec3(d.x, d.y * c - d.z * s, d.y * s + d.z * c); c = cos(l.x); s = sin(l.x); return vec3(d.x * c - d.z * s, d.y, d.x * s + d.z * c); }
  vec3 scene(sampler2D T, sampler2D M, vec4 l, float ey, vec3 hd) {
    vec3 d = dir(l), w = d;
    // lean your head and near things slide past far ones, using the baked depth
    for (int i = 0; i < 4; i++) w = normalize(d + hd * textureLod(M, uv(w), 0.).b * 2.);
    vec2 q = uv(w); vec3 m = textureLod(M, q, 0.).rgb; vec2 off = vec2(0); float glint = 0.;
    if (m.r + m.g > .4 && w.y < -.002) {
      float t = m.r > m.g ? ey / -w.y : 12. / -w.y; vec2 g = w.xz * t; float k = m.r > m.g ? 1.5 : .32;
      float a = n(g * vec2(k, k * 2.1) + vec2(time * .22, time * .34)) + .5 * n(g * vec2(k * 2.3, k * 4.4) - vec2(time * .31, -time * .42)) - .75;
      float b = n(g * vec2(k, k * 2.1) + 31. - vec2(time * .18, -time * .27)) - .5;
      float amp = m.r > m.g ? .0042 : .0022 * smoothstep(.0, .12, -w.y); off = vec2(b * .35, a) * amp;
      if (m.g > m.r) glint = a * .10 * smoothstep(.0, .06, -w.y);
      vec2 mm = textureLod(M, q + off, 0.).rg; if (mm.r + mm.g < .9) off = vec2(0);
    }
    vec2 dx = dFdx(q), dy = dFdy(q);
    return textureGrad(T, q + off, dx, dy).rgb * (1. + glint);
  }
  void main() {
    vec3 c = scene(A, Am, look, eye.x, head);
    if (mixv > 0.) { float r = length(v * vec2(asp, 1.)) / length(vec2(asp, 1.)); float k = smoothstep(0., .45, mixv * 1.45 - r); c = mix(c, scene(B, Bm, lookB, eye.y, headB), k); }
    float r = length(v * vec2(min(asp, 1.2), 1.) * vec2(.8, 1.05)); float e = smoothstep(0., .55, open * 2.4 - r);
    c *= e * mix(1., .86, smoothstep(.6, 1.7, length(v)));
    o = vec4(c + (h(gl_FragCoord.xy + fract(time)) - .5) / 255., 1);
  }`;
  const sh = (t, s) => { const x = gl.createShader(t); gl.shaderSource(x, s); gl.compileShader(x); if (!gl.getShaderParameter(x, gl.COMPILE_STATUS)) throw Error(gl.getShaderInfoLog(x)); return x; };
  const pr = gl.createProgram(); gl.attachShader(pr, sh(gl.VERTEX_SHADER, VS)); gl.attachShader(pr, sh(gl.FRAGMENT_SHADER, FS)); gl.linkProgram(pr); gl.useProgram(pr);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW); const loc = gl.getAttribLocation(pr, 'p'); gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
  const U = {}; ['A', 'Am', 'B', 'Bm', 'look', 'lookB', 'head', 'headB', 'mixv', 'time', 'open', 'asp', 'eye'].forEach(k => U[k] = gl.getUniformLocation(pr, k));
  ['A', 'Am', 'B', 'Bm'].forEach((k, i) => gl.uniform1i(U[k], i));
  const aniso = gl.getExtension('EXT_texture_filter_anisotropic'), EYE = { pool: 1.67, sleep: 1.55, gym: 1.5, shop: 1.29, code: 1.48 };
  const big = () => gl.getParameter(gl.MAX_TEXTURE_SIZE) >= 8192 && Math.max(screen.width, screen.height) >= 1000;

  async function tex(url, mips) {
    const r = await fetch(url); if (!r.ok) throw Error(url);
    const im = await createImageBitmap(await r.blob()); const t = gl.createTexture(); gl.activeTexture(gl.TEXTURE4); gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texStorage2D(gl.TEXTURE_2D, mips ? Math.floor(Math.log2(Math.max(im.width, im.height))) + 1 : 1, gl.RGBA8, im.width, im.height); gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, gl.RGBA, gl.UNSIGNED_BYTE, im); im.close();
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, mips ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR); if (mips) { gl.generateMipmap(gl.TEXTURE_2D); if (aniso) gl.texParameterf(gl.TEXTURE_2D, aniso.TEXTURE_MAX_ANISOTROPY_EXT, 4); } return t;
  }
  // The light version arrives first, then the full one replaces it. Only the scene in view stays at full size.
  const S = {};
  const pic = u => tex(`scenes/${u}.avif`, true).catch(() => tex(`scenes/${u.replace('-m', '')}-m.jpg`, true)); // older browsers get a JPEG
  const load = n => S[n] ||= (async () => { const [c, m] = await Promise.all([pic(`${n}-m`), tex(`scenes/${n}-map.png`)]); return { n, c, m, full: null, t: 0, yaw: 0, pitch: 0, fov: 56 }; })().catch(e => { delete S[n]; throw e; });
  async function sharpen(s) { if (s.full || s.busy || !big()) return; s.busy = true; try { const t = await tex(`scenes/${s.n}.avif`, true); if (cur === s || nxt === s) s.full = t; else gl.deleteTexture(t); } catch {} s.busy = false; }
  const soften = s => { if (s && s.full) { gl.deleteTexture(s.full); s.full = null; } };

  let cur = null, nxt = null, mixv = 0, open = 0, W = innerWidth, H = innerHeight, last = 0, raf = 0;
  let free = false, drag = { yaw: 0, pitch: 0 }; // free: panels away, pan the whole place
  const small = () => innerWidth < 1000, clamp = (x, m) => Math.max(-m, Math.min(m, x));
  function limits(fov) { const hh = Math.atan(Math.tan(fov * RAD / 2) * W / H) / RAD; return [Math.max(0, 88 - hh), Math.max(0, 44 - fov / 2)]; }
  // Each scene keeps its own clock, so it always begins at its left edge
  function pan(s, dt, snap) {
    const v = small() ? VIEWS[s.n].small : VIEWS[s.n], full = free || v.sweep === null, fov = free ? Math.max(62, Math.min(v.fov, 72)) : v.fov, [ly, lp] = limits(fov);
    const mid = full ? 0 : v.yaw, half = full ? ly : v.sweep, secs = Math.max(16, PAN * half / 48);
    s.t = snap ? 0 : s.t + dt / secs; const x = calm.matches ? 0 : -Math.cos(Math.PI * s.t);
    const yaw = clamp(mid + half * x + drag.yaw, ly), pitch = free || !small() || full ? clamp((free ? v.pitch * .6 : v.pitch) + drag.pitch, lp) : v.pitch;
    const k = snap || calm.matches ? 1 : 1 - Math.exp(-dt * 1.6);
    s.yaw += (yaw - s.yaw) * k; s.pitch += (pitch - s.pitch) * k; s.fov += (fov - s.fov) * k; if (snap) Object.assign(s, { yaw, pitch, fov });
  }
  const ease = x => x < .5 ? 4 * x * x * x : 1 - (-2 * x + 2) ** 3 / 2;
  // A slow pan looks the same at 30 frames a second and leaves the graphics chip half idle
  let sharp = 2, slow = 0;
  function frame(now) {
    raf = 0; if (document.hidden) return; kick();
    const gap = now - last, busy = nxt || open < 1 || grab; if (!busy && gap < 30) return;
    if (last && gap > (busy ? 40 : 52) && gap < 400) { if (++slow > 25 && sharp > 1) { sharp = Math.max(1, sharp - .25); slow = 0; } } else slow = Math.max(0, slow - .25); // struggling: ease the resolution down
    const dt = Math.min(.05, gap / 1000 || .016); last = now;
    const r = Math.min(devicePixelRatio || 1, sharp), w = Math.round(innerWidth * r), h = Math.round(innerHeight * r); W = innerWidth; H = innerHeight;
    if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; gl.viewport(0, 0, w, h); }
    if (!cur) return;
    open = calm.matches ? 1 : Math.min(1, open + dt / (intro ? 2.6 : .5)); pan(cur, dt); if (nxt) pan(nxt, dt);
    if (nxt) { mixv = calm.matches ? 1 : Math.min(1, mixv + dt / 1.25); if (mixv >= 1) { const old = cur; cur = nxt; nxt = null; mixv = 0; soften(old); sharpen(cur); } }
    const e = ease(mixv), b = nxt || cur, i0 = intro ? 1 + .22 * (1 - open) ** 3 : 1, bind = (u, t) => { gl.activeTexture(gl.TEXTURE0 + u); gl.bindTexture(gl.TEXTURE_2D, t); };
    bind(0, cur.full || cur.c); bind(1, cur.m); bind(2, b.full || b.c); bind(3, b.m);
    const look = (u, s, z) => gl.uniform4f(u, s.yaw * RAD, s.pitch * RAD, Math.tan(s.fov * RAD / 2) * z, 0); look(U.look, cur, i0 * (1 - .3 * e)); look(U.lookB, b, 1.16 - .16 * e);
    const lean = (u, s) => { const y = s.yaw * RAD, h = s.yaw * .0003; gl.uniform3f(u, h * Math.cos(y), 0, h * Math.sin(y)); }; lean(U.head, cur); lean(U.headB, b); gl.uniform2f(U.eye, EYE[cur.n], EYE[b.n]);
    gl.uniform1f(U.mixv, e); gl.uniform1f(U.time, calm.matches ? 0 : now / 1000 % 3600); gl.uniform1f(U.open, 1 - (1 - open) ** 2.2); gl.uniform1f(U.asp, w / h);
    gl.drawArrays(gl.TRIANGLES, 0, 3); if (open > .42) begin(); if (open === 1 && !seen) { seen = true; try { localStorage.setItem(SEEN, '1'); } catch {} }
  }
  function kick() { if (!raf) raf = requestAnimationFrame(frame); }
  document.addEventListener('visibilitychange', kick);
  async function go(n) {
    if (n !== name || !cur) drag.yaw = drag.pitch = 0; name = n;
    let s; try { s = await load(n); } catch { begin(); return; }
    if (name !== n) return;
    if (cur !== s && nxt !== s) pan(s, 0, true);
    if (!cur) { cur = s; sharpen(s); }
    else if (cur !== s) { if (nxt && nxt !== s) { soften(cur); cur = nxt; } if (cur !== s) { nxt = s; mixv = 0; } else nxt = null; }
    else nxt = null;
    kick();
  }
  // with the panels away you can also drag the view
  let grab = null;
  addEventListener('pointerdown', e => { if (!free || !cur || e.target.closest('button, input, select, label, .window, .menu, .log')) return; grab = { x: e.clientX, y: e.clientY, yaw: drag.yaw, pitch: drag.pitch }; document.body.classList.add('dragging'); });
  addEventListener('pointermove', e => { if (!grab) return; const k = cur.fov / innerHeight, [ly, lp] = limits(cur.fov); drag.yaw = clamp(grab.yaw - (e.clientX - grab.x) * k, ly * 2); drag.pitch = clamp(grab.pitch + (e.clientY - grab.y) * k, lp * 2); }, { passive: true });
  ['pointerup', 'pointercancel'].forEach(t => addEventListener(t, () => { grab = null; document.body.classList.remove('dragging'); }));
  setTimeout(begin, 8000); // never hold the panels back on a slow connection
  return {
    go, ready: f => { onReady = f; if (started) f(); }, free: on => { free = on; if (!on) drag.yaw = drag.pitch = 0; },
    // fetch the other places quietly once the first one is up
    warm: () => ['sleep', 'gym', 'code', 'shop'].reduce((p, n) => p.then(() => load(n)).catch(() => {}), Promise.resolve()),
  };
})();
