// Equirectangular panorama viewer: every screen pixel is cast as a ray and looked up in the 2:1 image.
const VS = `#version 300 es
in vec2 p;out vec2 s;void main(){s=p;gl_Position=vec4(p,0.,1.);}`;
const FS = `#version 300 es
precision highp float;in vec2 s;out vec4 o;uniform sampler2D A,B;uniform float mixv,yaw,pitch,tanv,aspect,cA,cB,hq;uniform vec2 sA,sB;
vec3 cr(sampler2D t,vec2 uv,vec2 ts){vec2 sp=uv*ts,tc=floor(sp-.5)+.5,f=sp-tc;vec2 w0=f*(-.5+f*(1.-.5*f)),w1=1.+f*f*(-2.5+1.5*f),w2=f*(.5+f*(2.-1.5*f)),w3=f*f*(-.5+.5*f),w12=w1+w2;vec2 t0=(tc-1.)/ts,t3=(tc+2.)/ts,t12=(tc+w2/w12)/ts;vec3 r=(textureLod(t,vec2(t0.x,t0.y),0.).rgb*w0.x+textureLod(t,vec2(t12.x,t0.y),0.).rgb*w12.x+textureLod(t,vec2(t3.x,t0.y),0.).rgb*w3.x)*w0.y+(textureLod(t,vec2(t0.x,t12.y),0.).rgb*w0.x+textureLod(t,vec2(t12.x,t12.y),0.).rgb*w12.x+textureLod(t,vec2(t3.x,t12.y),0.).rgb*w3.x)*w12.y+(textureLod(t,vec2(t0.x,t3.y),0.).rgb*w0.x+textureLod(t,vec2(t12.x,t3.y),0.).rgb*w12.x+textureLod(t,vec2(t3.x,t3.y),0.).rgb*w3.x)*w3.y;return clamp(r,0.,1.);}
vec3 look(sampler2D t,vec3 d,float c,vec2 ts){float b=atan(d.x,d.z);float u=fract((b-c)/6.28318530718+.5);float v=.5-asin(clamp(d.y,-1.,1.))/3.14159265359;return hq>.5?cr(t,vec2(u,v),ts):textureLod(t,vec2(u,v),0.).rgb;}
void main(){vec3 r=normalize(vec3(s.x*tanv*aspect,s.y*tanv,1.));float cp=cos(pitch),sp=sin(pitch),cy=cos(yaw),sy=sin(yaw);
vec3 q=vec3(r.x,r.y*cp+r.z*sp,-r.y*sp+r.z*cp);vec3 d=vec3(q.x*cy+q.z*sy,q.y,-q.x*sy+q.z*cy);
vec3 a=look(A,d,cA,sA);o=vec4(mixv>0.?mix(a,look(B,d,cB,sB),mixv):a,1.);}`;
const R = Math.PI / 180;
export class Viewer {
  constructor(canvas, onFrame) {
    this.c = canvas; this.onFrame = onFrame; this.yaw = 0; this.pitch = 0; this.fov = 115; this.vx = this.vy = 0; this.anim = null; this.fade = 0; this.ok = false;
    this.events(); this.init();
    canvas.addEventListener('webglcontextlost', e => { e.preventDefault(); this.ok = false; this.onLost?.(); });
    canvas.addEventListener('webglcontextrestored', () => { this.init(); this.onRestored?.(); });
    new ResizeObserver(() => this.draw()).observe(canvas);
  }
  init() {
    const g = this.g = this.c.getContext('webgl2', { antialias: false, alpha: false, powerPreference: 'high-performance' });
    if (!g) throw new Error('webgl');
    const sh = (t, s) => { const x = g.createShader(t); g.shaderSource(x, s); g.compileShader(x); if (!g.getShaderParameter(x, g.COMPILE_STATUS) && !g.isContextLost()) throw new Error(g.getShaderInfoLog(x)); return x; };
    const p = this.p = g.createProgram(); g.attachShader(p, sh(g.VERTEX_SHADER, VS)); g.attachShader(p, sh(g.FRAGMENT_SHADER, FS)); g.linkProgram(p); g.useProgram(p);
    g.bindBuffer(g.ARRAY_BUFFER, g.createBuffer()); g.bufferData(g.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), g.STATIC_DRAW);
    const l = g.getAttribLocation(p, 'p'); g.enableVertexAttribArray(l); g.vertexAttribPointer(l, 2, g.FLOAT, false, 0, 0);
    this.u = n => g.getUniformLocation(p, n); this.loc = Object.fromEntries(['A', 'B', 'mixv', 'yaw', 'pitch', 'tanv', 'aspect', 'cA', 'cB', 'hq', 'sA', 'sB'].map(n => [n, this.u(n)]));
    this.max = g.getParameter(g.MAX_TEXTURE_SIZE); this.a = this.b = null; this.ok = true;
  }
  tex(bmp) {
    const g = this.g, t = g.createTexture(); g.bindTexture(g.TEXTURE_2D, t);
    g.texImage2D(g.TEXTURE_2D, 0, g.RGBA8, g.RGBA, g.UNSIGNED_BYTE, bmp);
    for (const [k, v] of [[g.TEXTURE_MIN_FILTER, g.LINEAR], [g.TEXTURE_MAG_FILTER, g.LINEAR], [g.TEXTURE_WRAP_S, g.REPEAT], [g.TEXTURE_WRAP_T, g.CLAMP_TO_EDGE]]) g.texParameteri(g.TEXTURE_2D, k, v);
    const e = g.getError(); if (e && e !== g.CONTEXT_LOST_WEBGL) { g.deleteTexture(t); throw new Error('texture ' + e); }
    return t;
  }
  // Put an image on screen. The viewing direction is never touched here.
  show(bmp, centre, ms = 700) {
    const t = { t: this.tex(bmp), c: centre * R, w: bmp.width, h: bmp.height };
    if (this.b) this.finish();
    if (!this.a || !ms) { if (this.a) this.g.deleteTexture(this.a.t); this.a = t; this.draw(); return; }
    this.b = t; this.fade = 0; this.fadeMs = ms; this.f0 = performance.now(); this.kick();
  }
  finish() { this.g.deleteTexture(this.a.t); this.a = this.b; this.b = null; this.fade = 0; }
  clear() { for (const k of ['a', 'b']) { if (this[k]) this.g.deleteTexture(this[k].t); this[k] = null; } }
  face(bearing, pitch = this.pitch, ms = 900) {
    const t = ((bearing - this.yaw) % 360 + 540) % 360 - 180;
    if (!ms) { this.yaw = (bearing + 360) % 360; this.pitch = pitch; this.draw(); return; }
    this.vx = this.vy = 0; this.anim = { t0: performance.now(), ms, y: this.yaw, dy: t, p: this.pitch, dp: pitch - this.pitch }; this.kick();
  }
  stop() { this.vx = this.vy = 0; this.anim = null; }
  kick() { if (!this.raf) this.raf = requestAnimationFrame(t => this.tick(t)); }
  tick(now) {
    this.raf = 0; let more = false;
    if (this.anim) { const k = Math.min(1, (now - this.anim.t0) / this.anim.ms), e = k < .5 ? 2 * k * k : 1 - (2 - 2 * k) ** 2 / 2; this.yaw = this.anim.y + this.anim.dy * Math.max(0, e); this.pitch = this.anim.p + this.anim.dp * Math.max(0, e); if (k >= 1) this.anim = null; else more = true; }
    const dt = Math.min(64, Math.max(0, now - (this.pt || now))); this.pt = now;
    if (!this.drag && Math.hypot(this.vx, this.vy) > .003) { this.yaw += this.vx * dt; this.pitch += this.vy * dt; const k = Math.exp(-dt / 150); this.vx *= k; this.vy *= k; more = true; } else if (!this.drag) this.vx = this.vy = 0;
    if (this.b) { this.fade = Math.min(1, Math.max(0, (now - this.f0) / this.fadeMs)); if (this.fade >= 1) this.finish(); else more = true; }
    this.draw(); if (more) this.kick(); else this.pt = 0;
  }
  draw() {
    this.pitch = Math.max(-78, Math.min(78, this.pitch)); this.yaw = (this.yaw % 360 + 360) % 360;
    const w0 = this.c.clientWidth, h0 = this.c.clientHeight; if (!w0 || !this.ok || !this.a) return;
    const d = Math.min(devicePixelRatio || 1, 2), w = Math.round(w0 * d), h = Math.round(h0 * d); if (this.c.width !== w || this.c.height !== h) { this.c.width = w; this.c.height = h; }
    const g = this.g, L = this.loc; g.viewport(0, 0, w, h); g.useProgram(this.p);
    g.activeTexture(g.TEXTURE0); g.bindTexture(g.TEXTURE_2D, this.a.t); g.activeTexture(g.TEXTURE1); g.bindTexture(g.TEXTURE_2D, (this.b || this.a).t); g.activeTexture(g.TEXTURE0);
    g.uniform1i(L.A, 0); g.uniform1i(L.B, 1); g.uniform1f(L.mixv, this.b ? this.fade : 0); g.uniform1f(L.cA, this.a.c); g.uniform1f(L.cB, (this.b || this.a).c);
    const A2 = this.a, B2 = this.b || this.a; g.uniform2f(L.sA, A2.w, A2.h); g.uniform2f(L.sB, B2.w, B2.h);
    // bicubic only where the image is enlarged on screen (screen pixels per degree above the image's)
    g.uniform1f(L.hq, h / (2 * Math.atan(this.tanv()) / R) > A2.w / 360 * 1.15 ? 1 : 0);
    g.uniform1f(L.yaw, this.yaw * R); g.uniform1f(L.pitch, this.pitch * R); g.uniform1f(L.tanv, this.tanv()); g.uniform1f(L.aspect, w / h); g.drawArrays(g.TRIANGLES, 0, 3);
    this.onFrame?.();
  }
  // fov = horizontal field of view on landscape screens (a natural walking view, about 115 deg).
  // Portrait phones get a tall view (fov + 10 deg vertically, max 120) so a room still reads as a room.
  tanv() { const a = this.c.clientWidth / this.c.clientHeight, f = this.fov * R / 2; return a >= 1 ? Math.min(Math.tan(f) / a, Math.tan(55 * R)) : Math.tan(Math.min(60 * R, f + 5 * R)); }
  project(bearing, pitch) {
    const b = (bearing - this.yaw) * R, p = pitch * R, P = this.pitch * R, x = Math.cos(p) * Math.sin(b), y = Math.sin(p), z = Math.cos(p) * Math.cos(b);
    const yy = y * Math.cos(P) - z * Math.sin(P), zz = y * Math.sin(P) + z * Math.cos(P); if (zz < .05) return null;
    const t = this.tanv(), W = this.c.clientWidth, H = this.c.clientHeight; return [(x / zz / t / (W / H) * .5 + .5) * W, (.5 - yy / zz / t * .5) * H];
  }
  events() {
    const c = this.c, pts = new Map(); let pinch = 0;
    const perPx = () => 2 * Math.atan(this.tanv()) / R / c.clientHeight;
    c.addEventListener('pointerdown', e => { if (e.button) return; c.setPointerCapture(e.pointerId); pts.set(e.pointerId, [e.clientX, e.clientY, e.timeStamp]); this.drag = true; this.anim = null; this.vx = this.vy = 0; c.classList.add('drag'); });
    c.addEventListener('pointermove', e => {
      const o = pts.get(e.pointerId); if (!o) return; const dx = e.clientX - o[0], dy = e.clientY - o[1], dt = Math.max(8, e.timeStamp - o[2]);
      pts.set(e.pointerId, [e.clientX, e.clientY, e.timeStamp]);
      if (pts.size === 1) { const k = perPx(); this.yaw -= dx * k; this.pitch += dy * k; const m = v => Math.max(-.1, Math.min(.1, v)); this.vx = m(-dx * k / dt * .5); this.vy = m(dy * k / dt * .5); this.last = e.timeStamp; }
      else if (pts.size === 2) { const [p, q] = [...pts.values()], d = Math.hypot(p[0] - q[0], p[1] - q[1]); if (pinch) this.zoom(this.fov * pinch / d); pinch = d; }
      this.kick();
    });
    const up = e => { if (!pts.delete(e.pointerId)) return; pinch = 0; if (!pts.size) { this.drag = false; c.classList.remove('drag'); if (e.timeStamp - (this.last || 0) > 60 || matchMedia('(prefers-reduced-motion:reduce)').matches) this.vx = this.vy = 0; this.kick(); } };
    c.addEventListener('pointerup', up); c.addEventListener('pointercancel', up);
    c.addEventListener('wheel', e => { e.preventDefault(); this.zoom(this.fov + Math.sign(e.deltaY) * Math.min(4, Math.abs(e.deltaY) / 12)); }, { passive: false });
    c.addEventListener('keydown', e => { const k = { ArrowLeft: [-8, 0], ArrowRight: [8, 0], ArrowUp: [0, 6], ArrowDown: [0, -6] }[e.key]; if (k) { e.preventDefault(); this.face(this.yaw + k[0], this.pitch + k[1], 160); } if (e.key === '+' || e.key === '=') this.zoom(this.fov - 5); if (e.key === '-') this.zoom(this.fov + 5); });
  }
  zoom(f) { this.fov = Math.max(60, Math.min(135, f)); this.kick(); }
}
