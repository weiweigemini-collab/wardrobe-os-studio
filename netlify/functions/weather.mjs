// 天氣備援：瀏覽器直接連 Open-Meteo 失敗時（例如公司、學校網路擋掉），改由這裡代查。
// 只接受經緯度，回應快取 30 分鐘，用量很小。
export const config = { path: '/api/weather' };

export default async (req) => {
  const u = new URL(req.url);
  const lat = Number(u.searchParams.get('lat')), lon = Number(u.searchParams.get('lon'));
  if (!Number.isFinite(lat) || !Number.isFinite(lon) || Math.abs(lat) > 90 || Math.abs(lon) > 180) {
    return new Response(JSON.stringify({ error: '經緯度不正確' }), { status: 400, headers: { 'content-type': 'application/json; charset=utf-8' } });
  }
  const iso = /^\d{4}-\d{2}-\d{2}$/, start = u.searchParams.get('start'), end = u.searchParams.get('end');
  const range = iso.test(start || '') && iso.test(end || '') ? `&start_date=${start}&end_date=${end}` : '&forecast_days=1'; // 旅行用的多日預報
  const api = `https://api.open-meteo.com/v1/forecast?latitude=${lat.toFixed(2)}&longitude=${lon.toFixed(2)}&current=temperature_2m,weather_code&daily=temperature_2m_max,temperature_2m_min,precipitation_probability_max,weather_code&timezone=auto${range}`;
  try {
    const r = await fetch(api, { signal: AbortSignal.timeout(8000) });
    const body = await r.text();
    return new Response(body, { status: r.ok ? 200 : 502, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'public, max-age=1800' } });
  } catch {
    return new Response(JSON.stringify({ error: '天氣服務暫時連不上' }), { status: 502, headers: { 'content-type': 'application/json; charset=utf-8' } });
  }
};
