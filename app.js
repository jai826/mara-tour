import { ROOMS, VENUES, LIGHTS, tour, FLY } from './config.js';
import { Viewer } from './viewer.js';
const $ = s => document.querySelector(s), $$ = s => [...document.querySelectorAll(s)], app = $('#app');
const still = matchMedia('(prefers-reduced-motion:reduce)').matches;
let viewer, room = null, light = 'day', run = 0, imgRun = 0, retry = null;
// Rooms carry different lighting sets, so the chosen light falls back to the nearest one a room has.
const lights = r => LIGHTS.filter(l => ROOMS[r].images[l]);
const NEAR = { morning: ['day', 'sunset', 'night'], day: ['morning', 'sunset', 'night'], sunset: ['night', 'day', 'morning'], night: ['sunset', 'day', 'morning'] };
const pick = (r, l) => [l, ...NEAR[l]].find(x => ROOMS[r].images[x]);
let want = 'day';
const cap = s => s[0].toUpperCase() + s.slice(1);

/* ---------- status + errors ---------- */
let sT; function busy(text) { clearTimeout(sT); if (!text) { $('#status').hidden = true; return; } sT = setTimeout(() => { $('#status span').textContent = text; $('#status').hidden = false; }, 250); }
function fail(text, again, alt = 'Back to building', altFn = toBuilding) { busy(); $('#error p').textContent = text; $('#error').hidden = false; retry = again; $('#dismiss').textContent = alt; $('#dismiss').onclick = () => { $('#error').hidden = true; altFn(); }; $('#retry').focus(); }
$('#retry').onclick = () => { $('#error').hidden = true; retry?.(); };

/* ---------- images ---------- */
const cache = new Map();   // only the small versions are kept, as compressed blobs
async function blob(url) {
  if (cache.has(url)) return cache.get(url);
  const ac = new AbortController(), t = setTimeout(() => ac.abort(), 45000);
  try { const r = await fetch(url, { signal: ac.signal }); if (!r.ok) throw new Error(r.status); const b = await r.blob(); if (!b.type.startsWith('image/')) throw new Error('type'); if (url.includes('_4k')) cache.set(url, b); return b; } finally { clearTimeout(t); }
}
const bitmap = async url => createImageBitmap(await blob(url), { colorSpaceConversion: 'none', premultiplyAlpha: 'none' });
async function put(r, l, fadeMs, id) {
  const im = ROOMS[r].images[l], b = await bitmap(im.lo); if (id !== imgRun) { b.close(); return false; }
  viewer.show(b, ROOMS[r].centre, fadeMs); b.close();
  clearTimeout(put.t); put.t = setTimeout(() => sharpen(r, l, id), fadeMs + 500);
  return true;
}
async function sharpen(r, l, id) { // full 8192 x 4096 original once the view has settled
  if (viewer.max < 8192 || (navigator.deviceMemory && navigator.deviceMemory < 4) || matchMedia('(pointer:coarse)').matches) return;
  if (!ROOMS[r].images[l].hi) return;
  try { const b = await bitmap(ROOMS[r].images[l].hi); if (id !== imgRun) { b.close(); return; } viewer.show(b, ROOMS[r].centre, 250); app.dataset.res = '8k'; b.close(); } catch { /* the 4K version stays on screen */ }
}
const warm = urls => { const go = () => urls.forEach(u => blob(u).catch(() => { })); 'requestIdleCallback' in window ? requestIdleCallback(go, { timeout: 3000 }) : setTimeout(go, 1500); };

/* ---------- building ---------- */
function layoutPins() {
  const im = $('#overview'), f = $('#frame').getBoundingClientRect(), s = Math.max(f.width / 1920, f.height / 1080), px = matchMedia('(max-aspect-ratio:4/5)').matches ? .38 : .5;
  const ox = (f.width - 1920 * s) * px, oy = (f.height - 1080 * s) / 2; // same crop as the image, so regions stay locked to the building
  $('#regions').setAttribute('preserveAspectRatio', 'none'); Object.assign($('#regions').style, { left: ox + 'px', top: oy + 'px', width: 1920 * s + 'px', height: 1080 * s + 'px', inset: 'auto', position: 'absolute' }); $('#regions').style.left = ox + 'px'; $('#regions').style.top = oy + 'px';
  $$('.pin').forEach(p => { const w = p.offsetWidth / 2 + 8; p.style.left = Math.max(w, Math.min(f.width - w, ox + p.dataset.x * s)) + 'px'; p.style.top = Math.max(60, oy + p.dataset.y * s) + 'px'; });
}
new ResizeObserver(layoutPins).observe($('#frame')); document.fonts?.ready.then(layoutPins);
if (!VENUES.milky.room) $$('[data-venue=milky]').forEach(e => e.remove());
$$('.vbtn').forEach(b => b.onclick = () => select(b.dataset.venue));
const hot = v => $$('.region,.pin').forEach(e => e.classList.toggle('hot', e.dataset.venue === v));
$$('.region,.pin').forEach(e => { e.onpointerenter = () => hot(e.dataset.venue); e.onpointerleave = () => hot(null); e.onfocus = () => hot(e.dataset.venue); e.onblur = () => hot(null); e.onclick = ev => { ev.preventDefault(); select(e.dataset.venue); }; });
const ov = $('#overview'); ov.onerror = () => { ov.onerror = null; fail('The building image didn’t load.', () => { ov.removeAttribute('srcset'); ov.src = 'assets/img/overview_2k.jpg?' + Date.now(); }, 'Reload', () => location.reload()); };
if (ov.complete && !ov.naturalWidth) ov.onerror(); if (!ov.complete) { busy('Loading'); ov.addEventListener('load', () => busy(), { once: true }); }

function scene(s) { app.dataset.scene = s; $('#building').hidden = s === 'interior'; $('#film').hidden = s !== 'film' && s !== 'outro'; $('#interior').hidden = s !== 'interior'; $('#outro').hidden = s !== 'outro'; $('#back').hidden = s === 'building'; $('#skip').hidden = s !== 'film'; $('#back').style.display = s === 'film' ? 'none' : ''; $('.hint').hidden = s !== 'building'; $$('.pin').forEach(p => p.hidden = s !== 'building'); $('#regions').style.display = s === 'building' ? '' : 'none'; }

/* ---------- approach film ---------- */
const video = $('#video');
function select(v) {
  const id = ++run, V = VENUES[v]; hot(null); if (location.hash !== '#' + v) history.pushState(null, '', '#' + v);
  const next = () => { if (id !== run) return; run++; V.room ? enter(V.room, true) : scene('outro'); };
  if (V.room) warm([ROOMS[V.room].images[pick(V.room, want)].lo]);
  if (!V.film || still) return next();
  scene('film'); video.classList.remove('on'); busy('Loading film');
  const big = innerWidth * devicePixelRatio > 2000 && !matchMedia('(pointer:coarse)').matches && !(navigator.connection?.saveData);
  let slow; const done = () => { clearTimeout(slow); for (const k of ['onplaying', 'onended', 'onerror', 'onwaiting']) video[k] = null; busy(); };
  const bad = () => { if (id !== run) return; done(); video.pause(); fail('The approach film didn’t load.', () => select(v), 'Skip film', next); };
  video.onplaying = () => { clearTimeout(slow); busy(); video.classList.add('on'); };
  video.onwaiting = () => { busy('Loading film'); clearTimeout(slow); slow = setTimeout(bad, 15000); };
  video.onended = () => { done(); next(); }; video.onerror = bad; slow = setTimeout(bad, 15000);
  $('#skip').onclick = () => { done(); video.pause(); next(); };
  video.src = big ? V.film.hd : V.film.sd; video.currentTime = 0;
  video.play().catch(e => { if (id === run && e.name !== 'AbortError') bad(); });
  select.stop = () => { done(); video.pause(); };
}
$('#replay').onclick = () => select(location.hash.slice(1) || 'pardon');

/* ---------- interior ---------- */
function buildLabels() {
  $('#labels').replaceChildren(...ROOMS[room].labels.map(l => {
    const b = document.createElement('button'), bearing = (ROOMS[room].centre + (l.u - .5) * 360 + 360) % 360, pitch = (.5 - l.v) * 180;
    b.className = 'lab off' + (l.to ? ' to' : ''); b.textContent = l.text; b.bearing = bearing; b.pitch = pitch; b.setAttribute('aria-label', l.to ? `Go to ${l.text}` : `Look at ${l.text}`);
    b.onclick = () => l.to ? walk(l.to, bearing) : viewer.face(bearing, Math.max(-14, Math.min(6, pitch)));
    b.onfocus = () => { if (b.matches(':focus-visible')) viewer.face(bearing, Math.max(-14, Math.min(6, pitch)), 400); };
    return b;
  }));
}
function frame() {
  const W = innerWidth, H = innerHeight, used = [];
  for (const b of $('#labels').children) {
    const p = viewer.project(b.bearing, b.pitch); let on = false;
    if (p) { const w = b.offsetWidth, h = b.offsetHeight, x = p[0] - w / 2, y = p[1] - h / 2; on = x > -w * .25 && x < W - w * .75 && y > 0 && y < H - h; if (on) { const r = [x, y, x + w, y + h]; let k = 0; while (used.some(q => r[0] < q[2] + 6 && q[0] < r[2] + 6 && r[1] < q[3] + 6 && q[1] < r[3] + 6) && k++ < 4) { r[1] -= h + 8; r[3] -= h + 8; } used.push(r); b.style.transform = `translate(${x.toFixed(1)}px,${r[1].toFixed(1)}px)`; } }
    b.classList.toggle('off', !on);
  }
  const c = $('#cone'); if (c) c.setAttribute('transform', `translate(${ROOMS[room].plan}) rotate(${viewer.yaw})`);
}
// Default view width per room. Owner: Pardon wider (tight rooms); shared showers and toilets wider still.
const TIGHT = { 'm8s-shower': 130, 'm8w-toilet': 130 };
const fovFor = r => TIGHT[r] ?? (ROOMS[r].venue === 'pardon' ? 125 : 115);
async function enter(r, fresh, bearing) {
  if (!viewer) { try { viewer = new Viewer($('#gl'), frame); viewer.onLost = () => busy('Restoring view'); viewer.onRestored = () => { const id = ++imgRun; put(room, light, 0, id).then(() => busy()).catch(() => fail('The view didn’t come back.', () => enter(room, true))); }; window.__viewer = viewer; } catch { return fail('This browser can’t show the 360° view. Try an up-to-date version of Chrome, Safari, Edge or Firefox.', () => enter(r, fresh)); } }
  const id = ++imgRun; clearTimeout(put.t); busy('Loading ' + ROOMS[r].title); delete app.dataset.res;
  if (fresh) { viewer.clear(); $('#interior').classList.remove('on'); }
  const next = pick(r, want);
  try {
    const prev = room, s = ROOMS[r].start, lo = ROOMS[r].images[next].lo; let b = null, quick = false;
    // not downloaded yet: show the small preview at once, the full image fades in when it arrives
    if (!cache.has(lo) && lo.includes('_4k.jpg')) { try { b = await bitmap(lo.replace('_4k.jpg', '_1k.jpg')); quick = true; } catch { b = null; } }
    if (!b) b = await bitmap(lo); if (id !== imgRun) return b.close();
    room = r; light = shown = next; ticks(); brand(); list(); buildLabels(); plan(); $('#room').textContent = ROOMS[r].title;
    scene('interior');
    viewer.vx = viewer.vy = 0; viewer.anim = null; viewer.yaw = bearing ?? s.bearing; viewer.pitch = fresh ? s.pitch : viewer.pitch; viewer.fov = fovFor(r);  /* every room opens at its own natural width, however you arrive */
    viewer.show(b, ROOMS[r].centre, fresh || prev === null ? 0 : 600); b.close(); busy();
    if (quick) bitmap(lo).then(b4 => { if (id !== imgRun || light !== next) return b4.close(); viewer.show(b4, ROOMS[r].centre, 450); b4.close(); }).catch(() => {});
    put.t = setTimeout(() => sharpen(r, light, id), 1200);
    requestAnimationFrame(() => { $('#interior').classList.add('on'); viewer.draw(); });
    warm([...lights(r).map(l => ROOMS[r].images[l].lo), ...ROOMS[r].labels.filter(l => l.to).map(l => ROOMS[l.to].images[pick(l.to, want)].lo)]);
  } catch (e) { if (id === imgRun) fail(`${ROOMS[r].title} didn’t load. Check your connection.`, () => enter(r, fresh, bearing)); }
}
function walk(to, bearing) { viewer.face(bearing, Math.max(-8, Math.min(4, viewer.pitch)), still ? 0 : 450); const id = imgRun; setTimeout(() => { if (id === imgRun && app.dataset.scene === 'interior') enter(to, false, bearing); }, still ? 0 : 460); }

/* ---------- lighting ---------- */
const lr = $('#lr');
function ticks() {
  const L = lights(room); $('#light').classList.toggle('one', L.length < 2); lr.max = Math.max(1, L.length - 1); lr.disabled = L.length < 2;
  $('.ticks').style.gridTemplateColumns = `repeat(${L.length},1fr)`;
  lr.style.width = `calc(100% - ${100 / L.length}% + 22px)`; lr.style.margin = `4px calc(${50 / L.length}% - 11px) 0`;
  $('.ticks').replaceChildren(...L.map(l => { const b = document.createElement('button'); b.textContent = cap(l); b.dataset.l = l; b.onclick = () => setLight(l); return b; }));
  markLight(light);
}
function markLight(l) { if (!room) return; lr.value = lights(room).indexOf(l); lr.setAttribute('aria-valuetext', cap(l)); $$('.ticks button').forEach(b => { b.classList.toggle('sel', b.dataset.l === l); b.setAttribute('aria-pressed', b.dataset.l === l); }); }
async function setLight(l) {
  if (!l || l === light) return markLight(light); want = l; const old = light, id = ++imgRun; viewer.stop(); clearTimeout(put.t); light = l; markLight(l); $('#light').classList.add('busy'); busy(`Loading ${l} light`); delete app.dataset.res;
  try { await put(room, l, still ? 0 : 700, id); if (id === imgRun) busy(); }
  catch { if (id === imgRun) { light = want = shown ?? old; markLight(light); fail(`The ${l} lighting didn’t load.`, () => setLight(l), 'Close', () => { }); } return; }
  finally { if (id === imgRun) $('#light').classList.remove('busy'); }
  if (id === imgRun) shown = l;
}
let shown = 'day';
lr.oninput = () => setLight(lights(room)[lr.value]);

/* ---------- room list + venue mark ---------- */
const MARK = { mara: ['assets/logo/mara-wordmark-offwhite.svg', 'Mara'], pardon: ['assets/logo/pardon-hero-white.svg', 'Pardon'], milky: [null, 'Milky Lane'] };
function brand() { const v = ROOMS[room].venue, [src, name] = MARK[v]; app.dataset.venue = v; $('#fly').hidden = !FLY[v]; $('#mark').hidden = !src; $('#markText').hidden = !!src; $('#markText').textContent = name; if (src) { $('#mark').src = src; $('#mark').alt = name; } }
function list() {
  const t = tour(ROOMS[room].venue); $('#rooms').hidden = t.length < 2;
  $('#roomList').replaceChildren(...t.map(k => { const b = document.createElement('button'); b.textContent = ROOMS[k].title; if (k === room) b.setAttribute('aria-current', 'true'); b.onclick = () => { $('#rooms').open = false; if (k !== room) enter(k, false, ROOMS[k].start.bearing); }; return b; }));
}
document.addEventListener('pointerdown', e => { if (!$('#rooms').contains(e.target)) $('#rooms').open = false; });

/* ---------- plan (traced from ID0101 rev 7) ---------- */
function plan() {
  if (!ROOMS[room].plan) { $('#plan').replaceChildren(); $('#plan').style.display = 'none'; return; }
  $('#plan').style.display = '';
  const W = [[238, 278, 140, 237], [378, 278, 177, 177], [238, 515, 347, 347], [585, 570, 575, 290], [238, 932, 1110, 200], [1270, 570, 390, 562], [1507, 268, 153, 290]].map(a => `<rect class="w" x="${a[0]}" y="${a[1]}" width="${a[2]}" height="${a[3]}"/>`).join('');
  const rr = (id, x, y, w, h) => `<rect class="r${room === id ? ' here' : ''}" data-room="${id}" tabindex="0" role="button" aria-label="${ROOMS[id].title}" x="${x}" y="${y}" width="${w}" height="${h}"><title>${ROOMS[id].title}</title></rect>`;
  $('#plan').innerHTML = `<rect class="w" x="231" y="268" width="1438" height="872"/>${W}${rr('living', 560, 278, 475, 282)}${rr('deck', 1042, 268, 461, 290)}<rect class="pool" x="1340" y="456" width="160" height="99" pointer-events="none"/><g id="cone" pointer-events="none"><path class="cone" d="M0 0L-125 -190A228 228 0 0 1 125 -190Z"/><circle class="dot" r="26"/></g>`;
  $$('#plan .r').forEach(e => { const go = () => { if (e.dataset.room !== room) walk(e.dataset.room, viewer.yaw); }; e.onclick = go; e.onkeydown = k => { if (k.key === 'Enter' || k.key === ' ') { k.preventDefault(); go(); } }; });
}

/* ---------- reset ---------- */
function toBuilding(push = true) { closeFly(); run++; imgRun++; clearTimeout(put.t); select.stop?.(); video.removeAttribute('src'); video.load(); video.classList.remove('on'); $('#error').hidden = true; busy(); viewer?.clear(); if (viewer) { viewer.vx = viewer.vy = 0; viewer.anim = null; } $('#interior').classList.remove('on'); $('#light').classList.remove('busy'); room = null; light = shown = want = 'day'; $('#rooms').open = false; scene('building'); layoutPins(); if (push && location.hash) history.pushState(null, '', location.pathname + location.search); }
$('#back').onclick = $('#outroBack').onclick = () => toBuilding();
addEventListener('popstate', () => { const v = location.hash.slice(1); VENUES[v] ? select(v) : toBuilding(false); });
addEventListener('keydown', e => { if (e.key !== 'Escape') return; if (!$('#flyer').hidden) closeFly(); else if ($('#rooms').open) { $('#rooms').open = false; $('#rooms summary').focus(); } else if (app.dataset.scene !== 'building') toBuilding(); });
scene('building'); layoutPins();
if (VENUES[location.hash.slice(1)]) select(location.hash.slice(1));

/* ---------- full screen (where the browser allows it) ---------- */
{ const fs = document.getElementById('fs'), root = document.documentElement;
  if (fs && document.fullscreenEnabled) {
    const sync = () => { const on = !!document.fullscreenElement; fs.setAttribute('aria-label', on ? 'Exit full screen' : 'Full screen'); fs.classList.toggle('on', on); };
    fs.hidden = false; fs.onclick = () => (document.fullscreenElement ? document.exitFullscreen() : root.requestFullscreen()).catch(() => {});
    document.addEventListener('fullscreenchange', sync); sync();
  } }

/* ---------- fly-through film ---------- */
function closeFly() { const f = $('#flyer'), v = $('#flyv'); if (f.hidden) return; v.pause(); v.removeAttribute('src'); v.load(); f.hidden = true; $('#fly').focus(); }
$('#fly').onclick = () => { const v = $('#flyv'), src = FLY[ROOMS[room]?.venue]; if (!src) return; v.src = src; $('#flyer').hidden = false; v.play().catch(() => {}); $('#flyClose').focus(); };
$('#flyClose').onclick = closeFly;
$('#flyv').onended = closeFly;
