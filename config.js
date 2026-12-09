import { DESIGN } from './rooms.js';
// Every swap-in happens here. Bearings are plan degrees (0 = plan up, clockwise).
// centre = plan bearing at the middle of the panorama image.
export const LIGHTS = ['morning', 'day', 'sunset', 'night'];
const pano = (room, v) => Object.fromEntries(LIGHTS.map(l => [l, {
  lo: `assets/pano/${room}_${l}_${v}_4k.jpg`, hi: `assets/pano/${room}_${l}_${v}_8k.jpg` }]));
// 4K only (no 8K master yet): the viewer stays on the 4K image.
const pano4 = (room, v) => Object.fromEntries(LIGHTS.map(l => [l, { lo: `assets/pano/${room}_${l}_${v}_4k.jpg`, hi: null }]));

const APPROVED = {
  living: {
    title: 'Living & Kitchen', venue: 'mara', centre: 270, start: { bearing: 296, pitch: -4 },
    plan: [1001, 460], images: pano4('m2-living', 'v09'),  // v09 (9 Dec); 8K v10 to follow
    // u,v = position in the panorama image (0–1). to = room to open; otherwise the view turns to face it.
    labels: [
      { text: 'Kitchen', u: .312, v: .46 }, { text: 'Dining', u: .588, v: .60 },
      { text: 'Lounge', u: .555, v: .535 }, { text: 'Work station', u: .703, v: .52 },
      { text: 'Rooftop deck', u: .955, v: .53, to: 'deck' } ] },
  deck: {
    title: 'Rooftop Deck', venue: 'mara', centre: 180, start: { bearing: 150, pitch: -3 },
    plan: [1239, 428], images: pano4('m3-deck', 'v09'),  // v09: new gym behind the glass, all four lights; 8K v10 to follow
    labels: [
      { text: 'Pool', u: .325, v: .51 }, { text: 'Outdoor dining', u: .135, v: .575 },
      { text: 'Living & Kitchen', u: .766, v: .50, to: 'living' } ] }
};

// Links added from the approved rooms into the design set.
const LINKS = {
  living: [{ text: 'Corridor', u: .495, v: .475, to: 'm10w-corridor' }],
  deck: [{ text: 'Gym', u: .236, v: .50, to: 'm4-gym' }] };
export const ROOMS = { ...DESIGN, ...APPROVED };
for (const [k, l] of Object.entries(LINKS)) ROOMS[k]?.labels.push(...l);
// A link to a room that has no panorama yet becomes a plain label.
for (const r of Object.values(ROOMS)) r.labels = r.labels.map(l => l.to && !ROOMS[l.to] ? { text: l.text, u: l.u, v: l.v } : l);
// Order of the room list for each venue.
export const TOUR = {
  mara: ['m1-reception', 'living', 'deck', 'm4-gym', 'm5-shared', 'm6-private', 'm7-ensuite', 'm9-accessible', 'm8-bathroom', 'm8f-bathroom', 'm8s-shower', 'm8w-toilet', 'm10-corridor', 'm10w-corridor', 'm11-lockers', 's1-stair'],
  pardon: ['p1-bottleshop', 'p2-dining', 'p3-bar', 'p4-booth', 'p5-amenities'],
  milky: ['l1-front', 'l2-bar', 'l3-booths', 'l4-rear'] };
export const tour = v => [...TOUR[v].filter(k => ROOMS[k]?.venue === v), ...Object.keys(ROOMS).filter(k => ROOMS[k].venue === v && !TOUR[v].includes(k))];

export const VENUES = {
  mara: { name: 'Mara', line: 'Boutique hostel', room: ROOMS['m1-reception'] ? 'm1-reception' : 'living',
    film: { sd: 'assets/film/mara-approach_day_v01_1080p.mp4', hd: 'assets/film/mara-approach_day_v01_1080p.mp4' } },  // v01 awaiting review; 4K after approval
  pardon: { name: 'Pardon', line: 'Speakeasy', room: Object.keys(ROOMS).find(k => k.startsWith('p1')) ?? null,
    film: { sd: 'assets/film/pardon-approach_day_v02_1080p.mp4', hd: 'assets/film/pardon-approach_day_v02_1080p.mp4' } },
  milky: { name: 'Milky Lane', room: Object.keys(ROOMS).find(k => k.startsWith('l1')) ?? null, film: null }
};

// Fly-through films shown by the "Watch the fly-through" button (venues without one show no button).
export const FLY = {
  pardon: 'assets/film/pardon-flythrough_v02_1080p.mp4',
  milky: 'assets/film/milkylane-flythrough_v01_1080p.mp4',
  mara: 'assets/film/mara-flythrough_v01_1080p.mp4' };
