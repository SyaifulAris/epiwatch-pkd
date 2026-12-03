/* ESRI ArcGIS Maps SDK for JavaScript (loaded from js.arcgis.com).
 * Patient-level points are rendered client-side only for roles permitted to view them; other roles see
 * mukim aggregates. No address or coordinate is sent to any geocoding service from the browser.
 */
import { useEffect, useRef, useState, type ChangeEvent } from 'react';
import type { GeoResult, PeriodKey } from '../lib/types';
import { useApp, useData } from '../state/app';
import { Card, Notice, Segmented, Select } from '../components/ui';
import { PALETTE } from '../components/charts';
import { fmtDate } from '../lib/time';

declare global {
  interface Window { require?: any; __esriLoad?: Promise<void> }
}
const VER = import.meta.env.VITE_ARCGIS_VERSION || '4.31';
const SAT = 'https://services.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer';

function loadArcGIS(): Promise<void> {
  if (window.__esriLoad) return window.__esriLoad;
  window.__esriLoad = new Promise<void>((resolve, reject) => {
    const css = document.createElement('link');
    css.rel = 'stylesheet';
    css.href = `https://js.arcgis.com/${VER}/esri/themes/light/main.css`;
    document.head.appendChild(css);
    const s = document.createElement('script');
    s.src = `https://js.arcgis.com/${VER}/`;
    s.async = true;
    s.onload = () => resolve();
    s.onerror = () => {
      window.__esriLoad = undefined;
      reject(new Error('ArcGIS Maps SDK gagal dimuatkan (semak sambungan internet atau sekatan firewall).'));
    };
    document.head.appendChild(s);
  });
  return window.__esriLoad;
}
const amd = (mods: string[]) => new Promise<any[]>((res, rej) => window.require!(mods, (...m: any[]) => res(m), rej));

type Layer = 'points' | 'heat' | 'aggregate';
interface MapProps { data: GeoResult | undefined; layer: Layer; basemap: 'street' | 'satellite'; buffer: number; boundary?: File | null; className?: string; bare?: boolean }

/** ESRI map of case points (lat/lng popups), heatmap or mukim aggregates, with potential-outbreak buffers. */
export function CaseMap({ data, layer, basemap, buffer, boundary, className, bare }: MapProps) {
  const { lang } = useApp();
  const en = lang === 'en';
  const el = useRef<HTMLDivElement>(null);
  const view = useRef<any>(null);
  const M = useRef<any>(null);
  const [ready, setReady] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    let dead = false;
    loadArcGIS()
      .then(() => amd(['esri/Map', 'esri/views/MapView', 'esri/layers/GraphicsLayer', 'esri/layers/FeatureLayer', 'esri/layers/TileLayer', 'esri/Basemap', 'esri/Graphic', 'esri/geometry/Circle', 'esri/layers/GeoJSONLayer', 'esri/config', 'esri/widgets/ScaleBar', 'esri/widgets/Home']))
      .then(([EsriMap, MapView, GraphicsLayer, FeatureLayer, TileLayer, Basemap, Graphic, Circle, GeoJSONLayer, esriConfig, ScaleBar, Home]) => {
        if (dead || !el.current) return;
        const key = import.meta.env.VITE_ARCGIS_API_KEY;
        if (key) esriConfig.apiKey = key;
        const map = new EsriMap({ basemap: 'osm' });
        const v = new MapView({ container: el.current, map, center: [102.88, 2.45], zoom: 10, constraints: { minZoom: 7 } });
        v.ui.add(new ScaleBar({ view: v, unit: 'metric' }), 'bottom-left');
        v.ui.add(new Home({ view: v }), 'top-left');
        M.current = { GraphicsLayer, FeatureLayer, TileLayer, Basemap, Graphic, Circle, GeoJSONLayer, map };
        view.current = v;
        setReady(true);
      })
      .catch((e) => setErr((e as Error).message));
    return () => {
      dead = true;
      view.current?.destroy();
      view.current = null;
    };
  }, []);

  const diseases = [...new Set((data?.points ?? []).map((p) => p.disease))];
  const colorOf = (d: string) => PALETTE[Math.max(0, diseases.indexOf(d)) % PALETTE.length];

  useEffect(() => {
    const m = M.current;
    if (!ready || !m || !data) return;
    const map = m.map;
    map.basemap = basemap === 'satellite' ? new m.Basemap({ baseLayers: [new m.TileLayer({ url: SAT })], title: 'Satelit' }) : 'osm';
    map.layers.filter((l: any) => typeof l.id === 'string' && l.id.startsWith('ew-')).forEach((l: any) => map.remove(l));
    const mode = data.mode === 'aggregate' ? 'aggregate' : layer;
    if (mode !== 'aggregate') {
      const names = ['case_ref', 'disease', 'disease_name', 'date', 'mukim', 'locality', 'lat', 'lng', 'coord_source', 'confidence', 'verified', 'approx'];
      const graphics = data.points.map((p, i) => new m.Graphic({
        geometry: { type: 'point', longitude: p.lng, latitude: p.lat },
        attributes: {
          ObjectID: i + 1, case_ref: p.case_ref, disease: p.disease, disease_name: p.disease_name, date: p.date ? fmtDate(p.date) : '-', mukim: p.mukim ?? '-',
          locality: p.locality ?? '-', lat: p.lat.toFixed(5), lng: p.lng.toFixed(5), coord_source: p.coord_source ?? '-',
          confidence: p.confidence != null ? `${Math.round(p.confidence * 100)}%` : '-', verified: p.verified ? 'Disahkan' : 'Belum disahkan', approx: p.approximate ? 'Ya — centroid lokaliti (anggaran)' : 'Tidak'
        }
      }));
      const sym = (c: string, approx = false) => ({ type: 'simple-marker', size: approx ? 9 : 8, color: approx ? [255, 255, 255, 0.6] : c, outline: { color: approx ? c : 'white', width: approx ? 1.5 : 0.8 } });
      const renderer = mode === 'heat'
        ? { type: 'heatmap', colorStops: [{ ratio: 0, color: 'rgba(255,255,255,0)' }, { ratio: 0.2, color: 'rgba(20,184,166,0.55)' }, { ratio: 0.5, color: 'rgba(245,158,11,0.8)' }, { ratio: 0.8, color: 'rgba(220,38,38,0.9)' }, { ratio: 1, color: 'rgba(127,29,29,1)' }], radius: 16, maxDensity: 0.05, minDensity: 0 }
        : { type: 'unique-value', field: 'disease', defaultSymbol: sym('#64748b'), uniqueValueInfos: diseases.map((d) => ({ value: d, label: data.points.find((p) => p.disease === d)?.disease_name ?? d, symbol: sym(colorOf(d)) })) };
      map.add(new m.FeatureLayer({
        id: 'ew-cases', title: en ? 'Cases' : 'Kes', source: graphics, objectIdField: 'ObjectID', geometryType: 'point', spatialReference: { wkid: 4326 },
        fields: [{ name: 'ObjectID', type: 'oid' }, ...names.map((n) => ({ name: n, type: 'string' }))],
        renderer,
        popupTemplate: {
          title: '{case_ref} — {disease_name}',
          content: [{ type: 'fields', fieldInfos: [
            { fieldName: 'date', label: 'Tarikh notifikasi' }, { fieldName: 'mukim', label: 'Mukim' }, { fieldName: 'locality', label: 'Lokaliti' },
            { fieldName: 'lat', label: 'Latitud' }, { fieldName: 'lng', label: 'Longitud' }, { fieldName: 'coord_source', label: 'Sumber geokod' },
            { fieldName: 'confidence', label: 'Keyakinan padanan' }, { fieldName: 'verified', label: 'Status verifikasi' }, { fieldName: 'approx', label: 'Lokasi anggaran' }
          ] }]
        }
      }));
    } else {
      const gl = new m.GraphicsLayer({ id: 'ew-agg', title: 'Agregat mukim' });
      const max = Math.max(1, ...data.aggregates.map((a) => a.count));
      data.aggregates.forEach((a) => {
        const g = { type: 'point', longitude: a.lng, latitude: a.lat };
        gl.add(new m.Graphic({ geometry: g, symbol: { type: 'simple-marker', size: 14 + 34 * Math.sqrt(a.count / max), color: [15, 118, 110, 0.55], outline: { color: 'white', width: 1 } }, attributes: { mukim: a.mukim, count: a.count }, popupTemplate: { title: 'Mukim {mukim}', content: '{count} notifikasi (agregat; simbol di anggaran pusat mukim)' } }));
        gl.add(new m.Graphic({ geometry: g, symbol: { type: 'text', text: String(a.count), color: 'white', haloColor: [11, 37, 69, 0.8], haloSize: 1, font: { size: 10, weight: 'bold' } } }));
      });
      map.add(gl);
    }
    const al = new m.GraphicsLayer({ id: 'ew-alerts', title: en ? 'Potential outbreak locations' : 'Lokasi kemungkinan wabak' });
    data.alerts.forEach((a) => {
      if (!a.center) return;
      al.add(new m.Graphic({
        geometry: new m.Circle({ center: [a.center.lng, a.center.lat], radius: buffer, radiusUnit: 'meters', geodesic: true }),
        symbol: { type: 'simple-fill', color: [220, 38, 38, 0.12], outline: { color: [220, 38, 38, 0.9], width: 1.6, style: 'dash' } },
        attributes: { code: a.code, disease_name: a.disease_name, trigger: a.trigger, status: a.status, n: a.case_count },
        popupTemplate: { title: 'Amaran {code} — {disease_name}', content: '{trigger}. Kes: {n}. Status: {status}. Zon penampan dipaparkan untuk perancangan sahaja.' }
      }));
    });
    map.add(al);
    if (data.points.length && mode !== 'aggregate' && view.current) {
      const lats = data.points.map((p) => p.lat);
      const lngs = data.points.map((p) => p.lng);
      view.current.goTo({ target: [(Math.min(...lngs) + Math.max(...lngs)) / 2, (Math.min(...lats) + Math.max(...lats)) / 2], zoom: 10 }, { animate: false }).catch(() => undefined);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, data, layer, basemap, buffer]);

  useEffect(() => {
    const m = M.current;
    if (!ready || !m || !boundary) return;
    const url = URL.createObjectURL(boundary);
    m.map.layers.filter((l: any) => l.id === 'bnd').forEach((l: any) => m.map.remove(l));
    m.map.add(new m.GeoJSONLayer({ id: 'bnd', url, title: boundary.name, renderer: { type: 'simple', symbol: { type: 'simple-fill', color: [0, 0, 0, 0], outline: { color: [11, 37, 69, 0.9], width: 1.6 } } } }), 0);
  }, [ready, boundary]);

  return (
    <div className={bare ? 'overflow-hidden' : 'card overflow-hidden'}>
      {err && <Notice tone="red" className="m-2">{err}</Notice>}
      <div ref={el} className={className ?? 'h-[60vh] min-h-[360px] w-full bg-slate-100 dark:bg-slate-800'} />
      <div className="flex flex-wrap gap-3 border-t border-slate-100 px-3 py-2 text-[11px] dark:border-slate-800">
        {diseases.map((d) => <span key={d} className="inline-flex items-center gap-1"><span className="h-2.5 w-2.5 rounded-full" style={{ background: colorOf(d) }} />{data?.points.find((p) => p.disease === d)?.disease_name}</span>)}
        <span className="inline-flex items-center gap-1"><span className="h-2.5 w-2.5 rounded-full border-2 border-slate-500 bg-white" />{en ? 'approximate (locality centroid)' : 'anggaran (centroid lokaliti)'}</span>
        <span className="inline-flex items-center gap-1"><span className="h-2.5 w-4 border border-dashed border-red-600 bg-red-500/10" />{en ? 'potential outbreak location (buffer)' : 'lokasi kemungkinan wabak (penampan)'}</span>
      </div>
    </div>
  );
}

export default function GisMap() {
  const { provider, t, lang, can, mode } = useApp();
  const en = lang === 'en';
  const [period, setPeriod] = useState<PeriodKey>('30d');
  const [disease, setDisease] = useState('');
  const [layer, setLayer] = useState<Layer>(can('view_gis_points') ? 'points' : 'aggregate');
  const [basemap, setBasemap] = useState<'street' | 'satellite'>('street');
  const [buffer, setBuffer] = useState(500);
  const [boundary, setBoundary] = useState<File | null>(null);
  const { data } = useData(() => provider.geo({ period, disease: disease || undefined }), [period, disease]);
  const rules = useData(() => provider.listRules(), []);
  const onBoundary = (e: ChangeEvent<HTMLInputElement>) => setBoundary(e.target.files?.[0] ?? null);

  return (
    <div className="space-y-3">
      <div>
        <h1 className="text-lg font-bold text-navy-800 dark:text-white">{t('nav.gis')}</h1>
        <p className="text-xs muted">ESRI ArcGIS Maps SDK for JavaScript {VER} — {en ? 'geospatial disease surveillance' : 'surveilans penyakit geospatial'}</p>
      </div>
      <Card bodyClass="p-3">
        <div className="grid grid-cols-2 gap-2 md:grid-cols-6">
          <Select label={t('c.period')} value={period} onChange={(e) => setPeriod(e.target.value as PeriodKey)} options={(['today', '7d', '14d', '30d', 'this_week', 'this_month', 'ytd'] as PeriodKey[]).map((p) => ({ value: p, label: t(`period.${p}`) }))} />
          <Select label={t('c.disease')} value={disease} onChange={(e) => setDisease(e.target.value)} options={[{ value: '', label: t('c.all') }, ...(rules.data ?? []).map((r) => ({ value: r.code, label: r.name_ms }))]} />
          <label className="block"><span className="label">{en ? 'Layer' : 'Lapisan'}</span>
            <Segmented value={data?.mode === 'aggregate' ? 'aggregate' : layer} onChange={(v) => data?.mode !== 'aggregate' && setLayer(v)} options={[{ value: 'points', label: en ? 'Points' : 'Titik' }, { value: 'heat', label: 'Heatmap' }, { value: 'aggregate', label: en ? 'Aggregate' : 'Agregat' }]} />
          </label>
          <label className="block"><span className="label">Basemap</span>
            <Segmented value={basemap} onChange={setBasemap} options={[{ value: 'street', label: en ? 'Street' : 'Jalan' }, { value: 'satellite', label: en ? 'Satellite' : 'Satelit' }]} />
          </label>
          <label className="block"><span className="label">{en ? 'Alert buffer' : 'Zon penampan amaran'}: {buffer} m</span>
            <input type="range" min={200} max={3000} step={100} value={buffer} onChange={(e) => setBuffer(+e.target.value)} className="w-full accent-teal-700" />
          </label>
          <label className="block"><span className="label">{en ? 'Mukim/locality boundaries (GeoJSON)' : 'Sempadan mukim/lokaliti (GeoJSON)'}</span>
            <input type="file" accept=".geojson,.json" onChange={onBoundary} className="block w-full text-xs file:mr-2 file:rounded file:border-0 file:bg-slate-100 file:px-2 file:py-1 dark:file:bg-slate-800" />
          </label>
        </div>
      </Card>
      <CaseMap data={data} layer={layer} basemap={basemap} buffer={buffer} boundary={boundary} />
      {data && (
        <div className="grid gap-3 lg:grid-cols-2">
          <Card title={en ? 'Mapping completeness' : 'Kelengkapan pemetaan'}>
            <ul className="space-y-1 text-sm">
              <li>{en ? 'Mapped points' : 'Titik dipetakan'}: <b>{data.points.length || '—'}</b> {data.mode === 'aggregate' && <span className="muted">({en ? 'aggregated view for your role' : 'paparan agregat untuk peranan anda'})</span>}</li>
              <li>{en ? 'Not yet geocoded' : 'Belum digeokod'}: <b>{data.excluded.no_coords}</b></li>
              <li>{en ? 'Outside district (excluded, needs verification)' : 'Di luar daerah (dikecualikan, perlu verifikasi)'}: <b>{data.excluded.outside_district}</b></li>
              <li>{en ? 'Invalid coordinates' : 'Koordinat tidak sah'}: <b>{data.excluded.invalid}</b></li>
              <li>{en ? 'Approximate locality centroids (excluded from spatial cluster detection)' : 'Centroid lokaliti anggaran (dikecualikan daripada pengesanan kluster spatial)'}: <b>{data.excluded.approximate}</b></li>
            </ul>
            <p className="mt-2 text-[11px] muted">{en ? 'Coordinate hierarchy: verified source GPS → field investigation → approved address geocoding → verified premise → approximate locality centroid. Coordinates stored in WGS84 (EPSG:4326). No random coordinates are generated for actual cases.' : 'Hierarki koordinat: GPS sumber disahkan → siasatan lapangan → geokod alamat diluluskan → premis disahkan → centroid lokaliti (anggaran). Koordinat disimpan dalam WGS84 (EPSG:4326). Tiada koordinat rawak dijana untuk kes sebenar.'}</p>
          </Card>
          <Card title={en ? 'Needs geocoding verification' : 'Perlu verifikasi geokod'} bodyClass="p-0">
            {data.needs_verification.length ? (
              <div className="max-h-72 overflow-auto">
                <table className="min-w-full text-xs">
                  <thead className="sticky top-0 bg-white dark:bg-slate-900"><tr><th className="th">ID</th><th className="th">{t('c.locality')}</th><th className="th">Lat, Lng</th><th className="th">{en ? 'Source' : 'Sumber'}</th><th className="th">%</th></tr></thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {data.needs_verification.slice(0, 100).map((p) => <tr key={p.id}><td className="td font-mono">{p.case_ref}</td><td className="td">{p.locality ?? '—'}</td><td className="td tabular">{p.lat.toFixed(4)}, {p.lng.toFixed(4)}</td><td className="td">{p.coord_source}</td><td className="td">{p.confidence != null ? Math.round(p.confidence * 100) : '—'}</td></tr>)}
                  </tbody>
                </table>
              </div>
            ) : <div className="p-4 text-sm muted">{data.mode === 'aggregate' ? t('c.no_permission') : en ? 'None.' : 'Tiada.'}</div>}
          </Card>
        </div>
      )}
      <Notice tone="grey">{en ? 'Production: use ArcGIS Enterprise or an approved internally hosted locator. Do not send identifiable addresses or patient-level coordinates to external GIS services unless authorised under the MOH data governance framework. Demo coordinates are synthetic.' : 'Produksi: gunakan ArcGIS Enterprise atau locator dalaman yang diluluskan. Jangan hantar alamat atau koordinat pesakit ke perkhidmatan GIS luar tanpa kebenaran di bawah rangka kerja tadbir urus data KKM. Koordinat demo adalah sintetik.'}{mode === 'local' ? (en ? ' Real-data mode: coordinates come from your export and are drawn inside your browser; only map tiles are downloaded from Esri/OpenStreetMap — case coordinates are not sent to them.' : ' Mod Data Sebenar: koordinat diambil daripada fail eksport anda dan dilukis dalam pelayar; hanya jubin peta dimuat turun dari Esri/OpenStreetMap — koordinat kes tidak dihantar kepada mereka.') : ''}</Notice>
    </div>
  );
}
