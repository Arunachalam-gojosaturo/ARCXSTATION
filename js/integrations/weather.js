/**
 * Live weather module using Open-Meteo (no API key) + BigDataCloud reverse geocoding.
 * Does NOT invent fake weather values or silently spoof a fixed city.
 */

const wmoInfo = c =>
  c === 0 ? ['☀️', 'Clear']
  : c <= 2 ? ['⛅', 'Partly cloudy']
  : c === 3 ? ['☁️', 'Cloudy']
  : c <= 48 ? ['🌫️', 'Fog']
  : c <= 57 ? ['🌦️', 'Drizzle']
  : c <= 67 ? ['🌧️', 'Rain']
  : c <= 77 ? ['❄️', 'Snow']
  : c <= 82 ? ['🌦️', 'Showers']
  : ['⛈️', 'Thunderstorm'];

export async function loadWeather(panelEl) {
  const tempEl = panelEl.querySelector('.wxT');
  const iconEl = panelEl.querySelector('.wxI');
  const condEl = panelEl.querySelector('.wxC');
  const locEl = panelEl.querySelector('.wxL');
  const hrsEl = panelEl.querySelector('.wxH');

  if (!navigator.onLine) {
    condEl.textContent = 'Offline — weather unavailable';
    return;
  }

  let lat = null;
  let lon = null;
  let label = '';

  try {
    const pos = await new Promise((resolve, reject) =>
      navigator.geolocation.getCurrentPosition(resolve, reject, { timeout: 7000, maximumAge: 600000 })
    );
    lat = pos.coords.latitude;
    lon = pos.coords.longitude;
  } catch {
    condEl.textContent = 'Location permission needed for local weather';
    locEl.textContent = 'Allow location access or tap Refresh';
    return;
  }

  try {
    const url = `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}&current=temperature_2m,weather_code,relative_humidity_2m,wind_speed_10m&hourly=temperature_2m,weather_code&daily=temperature_2m_max,temperature_2m_min&forecast_days=2&timezone=auto`;
    const data = await (await fetch(url)).json();
    const c = data.current;
    const [ic, txt] = wmoInfo(c.weather_code);
    tempEl.textContent = `${Math.round(c.temperature_2m)}°`;
    iconEl.textContent = ic;
    condEl.textContent = `${txt} · H ${Math.round(data.daily.temperature_2m_max[0])}° L ${Math.round(data.daily.temperature_2m_min[0])}°`;

    const i0 = Math.max(0, data.hourly.time.findIndex(t => t >= c.time.slice(0, 13)));
    hrsEl.innerHTML = [1, 2, 3, 4, 5].map(k => {
      const idx = i0 + k;
      const t = data.hourly.time[idx];
      if (!t) return '';
      return `<div>${t.slice(11, 13)}h<i>${wmoInfo(data.hourly.weather_code[idx])[0]}</i>${Math.round(data.hourly.temperature_2m[idx])}°</div>`;
    }).join('');

    try {
      const geo = await (await fetch(`https://api.bigdatacloud.net/data/reverse-geocode-client?latitude=${lat}&longitude=${lon}&localityLanguage=en`)).json();
      label = geo.city || geo.locality || geo.principalSubdivision || 'Your location';
    } catch {
      label = `${lat.toFixed(2)}, ${lon.toFixed(2)}`;
    }
    locEl.textContent = `${label} · Humidity ${c.relative_humidity_2m}% · Wind ${Math.round(c.wind_speed_10m)} km/h`;
  } catch {
    condEl.textContent = 'Weather service unavailable';
  }
}
