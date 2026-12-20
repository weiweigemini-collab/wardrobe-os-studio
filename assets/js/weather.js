// 今日天氣（Open-Meteo：免費、不用金鑰，也不經過 Netlify，不用額度）
// 依天氣自動勾選穿搭條件：會下雨 → 可能會下雨；很熱 → 天氣很熱；偏冷 → 天氣偏冷（AI 會挑保暖的單品）

export const CITIES = [
  { id: 'taipei', name: '台北', lat: 25.04, lon: 121.56 },
  { id: 'taoyuan', name: '桃園', lat: 24.99, lon: 121.3 },
  { id: 'hsinchu', name: '新竹', lat: 24.8, lon: 120.97 },
  { id: 'taichung', name: '台中', lat: 24.15, lon: 120.67 },
  { id: 'tainan', name: '台南', lat: 22.99, lon: 120.21 },
  { id: 'kaohsiung', name: '高雄', lat: 22.63, lon: 120.3 },
  { id: 'hualien', name: '花蓮', lat: 23.98, lon: 121.6 },
  { id: 'here', name: '目前位置' },
];
const CITY_KEY = 'wos.weather.city';
const CACHE_KEY = 'wos.weather.cache';

export const getCity = () => { try { return localStorage.getItem(CITY_KEY) || 'taipei'; } catch { return 'taipei'; } };
export const setCity = (id) => { try { localStorage.setItem(CITY_KEY, id); } catch {} };

const today = () => new Date().toLocaleDateString('sv-SE'); // YYYY-MM-DD（當地時間）

function position() {
  return new Promise((ok, no) => {
    if (!navigator.geolocation) return no(new Error('這個瀏覽器不支援定位'));
    navigator.geolocation.getCurrentPosition((p) => ok({ lat: +p.coords.latitude.toFixed(2), lon: +p.coords.longitude.toFixed(2) }),
      () => no(new Error('沒有取得位置權限，請改選城市')), { timeout: 8000, maximumAge: 3600_000 });
  });
}

/** 取得今天的天氣：{ city, tmax, tmin, now, rain, code } */
export async function loadWeather(cityId = getCity()) {
  const c = CITIES.find((x) => x.id === cityId) || CITIES[0];
  const { lat, lon } = c.id === 'here' ? await position() : c;
  const key = `${today()}|${lat},${lon}`;
  try { const cache = JSON.parse(localStorage.getItem(CACHE_KEY) || 'null'); if (cache?.key === key && Date.now() - cache.at < 3 * 3600_000) return { ...cache.w, city: c.name }; } catch {}
  const url = `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}&current=temperature_2m,weather_code&daily=temperature_2m_max,temperature_2m_min,precipitation_probability_max,weather_code&timezone=auto&forecast_days=1`;
  const get = async (u, ms) => { const ctl = new AbortController(); const t = setTimeout(() => ctl.abort(), ms); try { const r = await fetch(u, { signal: ctl.signal }); if (!r.ok) throw new Error(); return await r.json(); } finally { clearTimeout(t); } };
  let j;
  try { j = await get(url, 5000); }                                  // 先直接問 Open-Meteo
  catch { try { j = await get(`/api/weather?lat=${lat}&lon=${lon}`, 9000); } // 被擋就改由我們的伺服器代查
          catch { throw new Error('天氣服務暫時連不上'); } }
  const w = {
    tmax: Math.round(j.daily.temperature_2m_max[0]), tmin: Math.round(j.daily.temperature_2m_min[0]),
    rain: j.daily.precipitation_probability_max[0] ?? 0, code: j.daily.weather_code[0],
    now: Math.round(j.current?.temperature_2m ?? j.daily.temperature_2m_max[0]),
  };
  try { localStorage.setItem(CACHE_KEY, JSON.stringify({ key, at: Date.now(), w })); } catch {}
  return { ...w, city: c.name };
}

/** 天氣代碼（WMO）→ 圖示與文字 */
export function describe(code) {
  if (code === 0) return ['☀️', '晴天'];
  if (code <= 2) return ['🌤️', '晴時多雲'];
  if (code === 3) return ['☁️', '陰天'];
  if (code <= 48) return ['🌫️', '有霧'];
  if (code <= 57) return ['🌦️', '毛毛雨'];
  if (code <= 67 || (code >= 80 && code <= 82)) return ['🌧️', '下雨'];
  if (code <= 77 || code === 85 || code === 86) return ['🌨️', '下雪'];
  if (code >= 95) return ['⛈️', '雷雨'];
  return ['🌥️', '多雲'];
}

/** 依天氣決定要自動勾的條件 */
export function conditionsFor(w) {
  const out = [];
  const rainy = w.rain >= 50 || (w.code >= 51 && w.code <= 67) || (w.code >= 80 && w.code <= 99);
  if (rainy) out.push('可能會下雨');
  if (w.tmax >= 28) out.push('天氣很熱');
  if (w.tmin <= 16) out.push(`天氣偏冷（最低 ${w.tmin}°C）`);
  return out;
}

/** 旅行用：某城市從 start（YYYY-MM-DD）起 days 天的預報；超過 16 天後的日子沒有預報，回傳 null */
export async function loadForecast(cityId, start, days) {
  const c = CITIES.find((x) => x.id === cityId && x.lat);
  if (!c) return Array(days).fill(null);
  const startD = new Date(start + 'T00:00:00'), lastAllowed = new Date(); lastAllowed.setDate(lastAllowed.getDate() + 15);
  if (startD > lastAllowed) return Array(days).fill(null);
  const end = new Date(startD); end.setDate(end.getDate() + days - 1);
  const endISO = (end > lastAllowed ? lastAllowed : end).toLocaleDateString('sv-SE');
  const url = `https://api.open-meteo.com/v1/forecast?latitude=${c.lat}&longitude=${c.lon}&daily=temperature_2m_max,temperature_2m_min,precipitation_probability_max,weather_code&timezone=auto&start_date=${start}&end_date=${endISO}`;
  const get = async (u, ms) => { const ctl = new AbortController(); const t = setTimeout(() => ctl.abort(), ms); try { const r = await fetch(u, { signal: ctl.signal }); if (!r.ok) throw new Error(); return await r.json(); } finally { clearTimeout(t); } };
  let j;
  try { j = await get(url, 5000); } catch { j = await get(`/api/weather?lat=${c.lat}&lon=${c.lon}&start=${start}&end=${endISO}`, 9000); }
  const d = j.daily;
  return Array.from({ length: days }, (_, i) => (d.time[i] ? { date: d.time[i], tmax: Math.round(d.temperature_2m_max[i]), tmin: Math.round(d.temperature_2m_min[i]), rain: d.precipitation_probability_max[i] ?? 0, code: d.weather_code[i] } : null));
}
