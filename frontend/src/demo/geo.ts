// SYNTHETIC demonstration geography. Mukim names follow Segamat District; locality, facility and
// institution names are fictitious (suffix "Demo") and coordinates are approximate synthetic points.
import { rngFor } from '../lib/utils';

export const DISTRICT = {
  name: 'Segamat',
  center: [2.47, 102.88] as [number, number],
  bbox: [2.05, 102.45, 2.85, 103.4] as [number, number, number, number]
};

export interface MukimDef { name: string; lat: number; lng: number; weight: number; localities: string[] }
export const MUKIMS: MukimDef[] = [
  { name: 'Sungai Segamat', lat: 2.508, lng: 102.818, weight: 0.27, localities: ['Taman Demo Bukit Hijau', 'Kampung Demo Abdullah', 'Taman Demo Yayasan', 'Pusat Bandar Demo', 'Taman Demo Sri Pulai'] },
  { name: 'Gemereh', lat: 2.532, lng: 102.838, weight: 0.08, localities: ['Kampung Demo Gemereh', 'Taman Demo Sri Gemereh'] },
  { name: 'Buloh Kasap', lat: 2.556, lng: 102.762, weight: 0.08, localities: ['Pekan Demo Buloh Kasap', 'Kampung Demo Paya Jakas', 'Felda Demo Medoi'] },
  { name: 'Jementah', lat: 2.446, lng: 102.695, weight: 0.10, localities: ['Pekan Demo Jementah', 'Taman Demo Jementah Jaya', 'Kampung Demo Tebing Tinggi'] },
  { name: 'Gemas', lat: 2.585, lng: 102.615, weight: 0.05, localities: ['Gemas Baharu Demo', 'Kampung Demo Sepang Loi'] },
  { name: 'Labis', lat: 2.385, lng: 103.02, weight: 0.14, localities: ['Taman Demo Labis Jaya', 'Pekan Demo Labis', 'Felda Demo Tenang', 'Kampung Demo Tenang'] },
  { name: 'Chaah', lat: 2.245, lng: 103.045, weight: 0.09, localities: ['Pekan Demo Chaah', 'Taman Demo Chaah Baru', 'Kampung Demo Paya Lang'] },
  { name: 'Bekok', lat: 2.322, lng: 103.15, weight: 0.06, localities: ['Pekan Demo Bekok', 'Felda Demo Bekok'] },
  { name: 'Pogoh', lat: 2.578, lng: 102.905, weight: 0.04, localities: ['Kampung Demo Pogoh', 'Felda Demo Pogoh'] },
  { name: 'Jabi', lat: 2.44, lng: 102.86, weight: 0.05, localities: ['Kampung Demo Jabi', 'Taman Demo Jabi Indah'] },
  { name: 'Sermin', lat: 2.48, lng: 102.745, weight: 0.04, localities: ['Kampung Demo Sermin', 'Taman Demo Sermin'] }
];

const locCache = new Map<string, [number, number]>();
export function localityCenter(mukim: string, locality: string): [number, number] {
  const k = `${mukim}|${locality}`;
  const hit = locCache.get(k);
  if (hit) return hit;
  const m = MUKIMS.find((x) => x.name === mukim) ?? MUKIMS[0];
  const r = rngFor(`loc|${k}`);
  const ang = r() * 2 * Math.PI;
  const dist = 0.004 + r() * 0.016;
  const p: [number, number] = [m.lat + dist * Math.sin(ang), m.lng + dist * Math.cos(ang)];
  locCache.set(k, p);
  return p;
}

export interface FacilityDef { name: string; type: string; mukim: string | null }
export const FACILITIES: FacilityDef[] = [
  { name: 'Hospital Daerah (Demo)', type: 'Hospital Kerajaan', mukim: 'Sungai Segamat' },
  { name: 'KK Bandar (Demo)', type: 'Klinik Kesihatan', mukim: 'Sungai Segamat' },
  { name: 'KK Labis (Demo)', type: 'Klinik Kesihatan', mukim: 'Labis' },
  { name: 'KK Chaah (Demo)', type: 'Klinik Kesihatan', mukim: 'Chaah' },
  { name: 'KK Bekok (Demo)', type: 'Klinik Kesihatan', mukim: 'Bekok' },
  { name: 'KK Jementah (Demo)', type: 'Klinik Kesihatan', mukim: 'Jementah' },
  { name: 'KK Gemas (Demo)', type: 'Klinik Kesihatan', mukim: 'Gemas' },
  { name: 'KK Buloh Kasap (Demo)', type: 'Klinik Kesihatan', mukim: 'Buloh Kasap' },
  { name: 'Klinik Swasta A (Demo)', type: 'Klinik Swasta', mukim: null },
  { name: 'Klinik Swasta B (Demo)', type: 'Klinik Swasta', mukim: null },
  { name: 'Klinik Swasta C (Demo)', type: 'Klinik Swasta', mukim: null },
  { name: 'Makmal Swasta (Demo)', type: 'Makmal', mukim: null }
];

export interface InstitutionDef { name: string; type: string; mukim: string; locality: string }
export const INSTITUTIONS: InstitutionDef[] = [
  { name: 'Taska Demo Ceria', type: 'Taska', mukim: 'Sungai Segamat', locality: 'Taman Demo Bukit Hijau' },
  { name: 'Tadika Demo Bestari', type: 'Tadika', mukim: 'Sungai Segamat', locality: 'Taman Demo Yayasan' },
  { name: 'Taska Demo Permata', type: 'Taska', mukim: 'Labis', locality: 'Pekan Demo Labis' },
  { name: 'Tadika Demo Cahaya', type: 'Tadika', mukim: 'Jementah', locality: 'Pekan Demo Jementah' },
  { name: 'Taska Demo Mutiara', type: 'Taska', mukim: 'Chaah', locality: 'Pekan Demo Chaah' },
  { name: 'SK Demo Seri Jaya', type: 'Sekolah Rendah', mukim: 'Chaah', locality: 'Taman Demo Chaah Baru' },
  { name: 'Asrama Demo SMK Seri Jaya', type: 'Asrama', mukim: 'Chaah', locality: 'Taman Demo Chaah Baru' },
  { name: 'SK Demo Bukit Hijau', type: 'Sekolah Rendah', mukim: 'Sungai Segamat', locality: 'Taman Demo Bukit Hijau' },
  { name: 'Kilang Demo Sawit Labis', type: 'Tempat kerja', mukim: 'Labis', locality: 'Felda Demo Tenang' },
  { name: 'Rumah Penjagaan Demo Kasih', type: 'Rumah penjagaan', mukim: 'Buloh Kasap', locality: 'Pekan Demo Buloh Kasap' },
  { name: 'Kantin Demo Kilang Bekok', type: 'Premis makanan', mukim: 'Bekok', locality: 'Pekan Demo Bekok' }
];
export function institutionPoint(name: string): [number, number] {
  const i = INSTITUTIONS.find((x) => x.name === name)!;
  const [lat, lng] = localityCenter(i.mukim, i.locality);
  const r = rngFor(`inst|${name}`);
  return [lat + (r() - 0.5) * 0.004, lng + (r() - 0.5) * 0.004];
}

export const OFFICERS = [
  { name: 'Pegawai Demo A (PPKP)', unit: 'Unit CDC' },
  { name: 'Pegawai Demo B (PPKA)', unit: 'Unit CDC' },
  { name: 'Pegawai Demo C (PPKP)', unit: 'Unit Vektor' },
  { name: 'Pegawai Demo D (PPKA)', unit: 'Unit Vektor' },
  { name: 'Pegawai Demo E (PKP)', unit: 'Unit Keselamatan Makanan' },
  { name: 'Pegawai Demo F (PPKP)', unit: 'Unit TB/Kusta' }
];
