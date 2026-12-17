// Runtime settings. URL overrides: ?data=mock|live  and  ?seatmaps=1
const query = new URLSearchParams(globalThis.location?.search ?? '');

export const DATA_MODE = ['mock', 'live'].includes(query.get('data')) ? query.get('data') : 'auto';
export const SEATMAPS = query.get('seatmaps') === '1';
export const STALE_HOURS = 6;
export const LIVE_MAX_AGE_HOURS = 48;
export const MAX_CONCURRENT_FETCHES = 6;
export const RESULT_LIMIT = 10;

export const DEFAULTS = {
  partySize: 4,
  windowDays: 7,
  radiusMiles: 20,
  slider: 0.5,
  minFit: 0.5,
  demand: 'typical',
  mode: 'theatre',
  previews: true,
};

export const STORAGE_KEYS = {
  settings: 'msf.settings.v1',
  saved: 'msf.saved.v1',
  hidden: 'msf.hidden.v1',
  theme: 'msf.theme.v1',
};
