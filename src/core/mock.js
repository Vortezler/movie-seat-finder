// Deterministic fake data: same calendar day in, same output out.
import { predictOccupancy } from './demand.js';
import { rowQuality } from './seats.js';
import { localDateString, addDays, weekdayOf, easternOffset } from './time.js';

export function hashString(s) {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

export function mulberry32(seed) {
  let a = seed >>> 0;
  return function next() {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const MOCK_THEATRES = [
  { id: 'mock_athens_12', name: 'Mock Cinema Athens 12', address: '100 Example Ave, Athens, GA 30601', lat: 33.9609, lng: -83.378, formats: ['IMAX', 'Dolby'] },
  { id: 'mock_athens_east', name: 'Mock Cinema Athens East', address: '2200 Sample Rd, Athens, GA 30605', lat: 33.9402, lng: -83.3011, formats: ['PLF', '3D'] },
  { id: 'mock_watkinsville', name: 'Mock Cinema Watkinsville 8', address: '15 Demo Blvd, Watkinsville, GA 30677', lat: 33.8626, lng: -83.4088, formats: ['3D'] },
  { id: 'mock_winder', name: 'Mock Cinema Winder 6', address: '40 Placeholder St, Winder, GA 30680', lat: 33.9926, lng: -83.7199, formats: [] },
  { id: 'mock_lawrenceville', name: 'Mock Cinema Lawrenceville 14', address: '900 Test Pkwy, Lawrenceville, GA 30043', lat: 33.9562, lng: -83.988, formats: ['IMAX', 'PLF', '3D'] },
  { id: 'mock_buckhead', name: 'Mock Cinema Atlanta Buckhead', address: '3100 Fiction Rd NE, Atlanta, GA 30305', lat: 33.84, lng: -84.38, formats: ['Dolby', 'PLF'] },
  { id: 'mock_midtown', name: 'Mock Cinema Atlanta Midtown', address: '1000 Sketch St NE, Atlanta, GA 30309', lat: 33.781, lng: -84.383, formats: ['IMAX', 'Dolby', '3D'] },
  { id: 'mock_decatur', name: 'Mock Cinema Decatur Square', address: '250 Make-Believe Ave, Decatur, GA 30030', lat: 33.7748, lng: -84.2963, formats: ['PLF'] },
];

// Base slot times (minutes after midnight); jitter is added per day.
const SLOTS = [11 * 60, 13 * 60 + 30, 16 * 60, 19 * 60, 21 * 60 + 30];
const JITTER = [0, 10, 15, 20, 25, 30];
const LATEST = 22 * 60 + 30;
const pad = (n) => String(n).padStart(2, '0');

function mockMovies(todayStr) {
  const dow = weekdayOf(todayStr);
  const nextFriday = addDays(todayStr, (5 - dow + 7) % 7 || 7);
  return [
    { id: 'm_orbit_heist', title: 'Orbit Heist', releaseDate: nextFriday, runtimeMin: 132, rating: 'PG-13', hype: 1.3 },
    { id: 'm_quiet_harbor', title: 'The Quiet Harbor', releaseDate: nextFriday, runtimeMin: 118, rating: 'PG-13', hype: 0.65 },
    { id: 'm_paper_lanterns', title: 'Paper Lanterns', releaseDate: addDays(nextFriday, -7), runtimeMin: 104, rating: 'PG', hype: 1.0 },
    { id: 'm_glass_meridian', title: 'Glass Meridian', releaseDate: addDays(nextFriday, 7), runtimeMin: 141, rating: 'R', hype: 1.0 },
  ];
}

function pickFormat(rng, theatre) {
  if (theatre.formats.length === 0 || rng() < 0.62) return 'Standard';
  return theatre.formats[Math.floor(rng() * theatre.formats.length)];
}

function buildSeatMap(rng, occ) {
  const rowCount = 8 + Math.floor(rng() * 9); // 8..16
  const width = 10 + Math.floor(rng() * 15); // 10..24
  const aisleCount = 1 + Math.floor(rng() * 2); // 1..2
  const rows = [];
  for (let r = 0; r < rowCount; r++) {
    const aisles = new Set();
    for (let a = 1; a <= aisleCount; a++) aisles.add(Math.round((width * a) / (aisleCount + 1)));
    const seats = [];
    let seatNo = 0;
    for (let col = 1; col <= width; col++) {
      if (aisles.has(col)) { seats.push({ id: `${String.fromCharCode(65 + r)}-gap${col}`, col, status: 'gap' }); continue; }
      seatNo++;
      seats.push({ id: `${String.fromCharCode(65 + r)}${seatNo}`, col, status: 'available' });
    }
    rows.push({ label: String.fromCharCode(65 + r), seats });
  }
  // Accessible spots on the ends of the back row.
  const back = rows[rows.length - 1].seats;
  back[0].status = 'wheelchair';
  back[1].status = 'companion';
  back[back.length - 1].status = 'wheelchair';
  back[back.length - 2].status = 'companion';

  // Cluster taken seats in groups, favouring the best rows (they sell first).
  const sellable = rows.flatMap((row, rowIndex) => row.seats.filter((s) => s.status === 'available').map((s) => ({ row, rowIndex, s })));
  const target = Math.min(sellable.length - 1, Math.max(1, Math.round(occ * sellable.length)));
  let taken = 0;
  for (let guard = 0; taken < target && guard < 4000; guard++) {
    const pick = sellable[Math.floor(rng() * sellable.length)];
    if (pick.s.status !== 'available') continue;
    if (rng() > 0.35 + 0.65 * rowQuality(pick.rowIndex, rowCount)) continue;
    const size = [1, 2, 2, 3, 4][Math.floor(rng() * 5)];
    const seats = [...pick.row.seats].sort((a, b) => a.col - b.col);
    let i = seats.indexOf(pick.s);
    for (let k = 0; k < size && i + k < seats.length && taken < target; k++) {
      const seat = seats[i + k];
      if (seat.status !== 'available') break;
      seat.status = 'taken';
      taken++;
    }
  }
  if (taken === 0) { const first = sellable[0]; first.s.status = 'taken'; }
  return { rows };
}

/**
 * @param today  any Date; only its local calendar day matters
 * @param opts   seatMaps: also attach seat maps (only to the next `seatMapDays` days to keep it light)
 * @returns { manifest, theatreFiles: { [theatreId]: theatreFile } }
 */
export function generateMockData(today = new Date(), { seatMaps = false, seatMapDays = 3 } = {}) {
  const todayStr = localDateString(today);
  const movies = mockMovies(todayStr);
  const generatedAt = today.toISOString();
  const theatreFiles = {};
  const theatres = [];

  for (const t of MOCK_THEATRES) {
    const rng = mulberry32(hashString(t.id + todayStr));
    const showtimes = [];
    for (const movie of movies) {
      for (let off = -1; off <= 14; off++) {
        const date = addDays(movie.releaseDate, off);
        const offset = easternOffset(date);
        const slots = off === -1 ? SLOTS.slice(3) : SLOTS; // previews are evening-only
        for (const base of slots) {
          const mins = Math.min(LATEST, base + JITTER[Math.floor(rng() * JITTER.length)]);
          const hhmm = `${pad(Math.floor(mins / 60))}:${pad(mins % 60)}`;
          const id = `${t.id}_${movie.id}_${date}T${hhmm}`;
          const startsAt = `${date}T${hhmm}:00${offset}`;
          const format = pickFormat(rng, t);
          const show = {
            id, movieId: movie.id, startsAt, format,
            auditorium: String(1 + Math.floor(rng() * 12)),
            bookingUrl: `https://example.com/mock-booking?show=${encodeURIComponent(id)}`,
            seatMap: null,
          };
          const daysFromToday = (Date.parse(`${date}T00:00:00Z`) - Date.parse(`${todayStr}T00:00:00Z`)) / 86400000;
          if (seatMaps && daysFromToday >= 0 && daysFromToday < seatMapDays) {
            const predicted = predictOccupancy({ startsAt, releaseDate: movie.releaseDate, format, hype: movie.hype });
            const occ = Math.min(0.98, Math.max(0.05, predicted + (rng() * 0.2 - 0.1)));
            show.seatMap = buildSeatMap(rng, occ);
          }
          showtimes.push(show);
        }
      }
    }
    theatreFiles[t.id] = { theatreId: t.id, fetchedAt: generatedAt, showtimes };
    theatres.push({
      id: t.id, chain: 'Mock', name: t.name, address: t.address, lat: t.lat, lng: t.lng,
      file: `theatres/${t.id}.json`, fetchedAt: generatedAt, ok: true,
    });
  }

  return { manifest: { generatedAt, source: 'mock', movies, theatres }, theatreFiles };
}
