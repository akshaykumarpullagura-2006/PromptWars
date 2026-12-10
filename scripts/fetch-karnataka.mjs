// Fetches all 31 Karnataka district HQs from OpenStreetMap Nominatim and merges into locations.generated.json
import fs from 'node:fs/promises';
import path from 'node:path';

const KARNATAKA_DISTRICTS = [
  {
    id: 'KA_BGK',
    name: 'Bagalkot',
    district: 'Bagalkot',
    state: 'Karnataka',
    isHub: false,
    query: 'Bagalkot, Karnataka, India',
    aliases: ['bagalkote'],
  },
  {
    id: 'KA_BLR',
    name: 'Bengaluru',
    district: 'Bengaluru Urban',
    state: 'Karnataka',
    isHub: true,
    query: 'Bengaluru, Karnataka, India',
    aliases: ['bangalore', 'bengaluru urban'],
  },
  {
    id: 'KA_BRR',
    name: 'Devanahalli',
    district: 'Bengaluru Rural',
    state: 'Karnataka',
    isHub: false,
    query: 'Devanahalli, Karnataka, India',
    aliases: ['bengaluru rural', 'bangalore rural'],
  },
  {
    id: 'KA_BLY',
    name: 'Ballari',
    district: 'Ballari',
    state: 'Karnataka',
    isHub: false,
    query: 'Ballari, Karnataka, India',
    aliases: ['bellary'],
  },
  {
    id: 'KA_BGM',
    name: 'Belagavi',
    district: 'Belagavi',
    state: 'Karnataka',
    isHub: false,
    query: 'Belagavi, Karnataka, India',
    aliases: ['belgaum'],
  },
  {
    id: 'KA_BDR',
    name: 'Bidar',
    district: 'Bidar',
    state: 'Karnataka',
    isHub: false,
    query: 'Bidar, Karnataka, India',
  },
  {
    id: 'KA_CJR',
    name: 'Chamarajanagar',
    district: 'Chamarajanagar',
    state: 'Karnataka',
    isHub: false,
    query: 'Chamarajanagar, Karnataka, India',
  },
  {
    id: 'KA_CBP',
    name: 'Chikkaballapur',
    district: 'Chikkaballapur',
    state: 'Karnataka',
    isHub: false,
    query: 'Chikkaballapur, Karnataka, India',
    aliases: ['chikkaballapura'],
  },
  {
    id: 'KA_CKM',
    name: 'Chikkamagaluru',
    district: 'Chikkamagaluru',
    state: 'Karnataka',
    isHub: false,
    query: 'Chikkamagaluru, Karnataka, India',
    aliases: ['chikmagalur'],
  },
  {
    id: 'KA_CTD',
    name: 'Chitradurga',
    district: 'Chitradurga',
    state: 'Karnataka',
    isHub: false,
    query: 'Chitradurga, Karnataka, India',
  },
  {
    id: 'KA_MNG',
    name: 'Mangaluru',
    district: 'Dakshina Kannada',
    state: 'Karnataka',
    isHub: true,
    query: 'Mangaluru, Karnataka, India',
    aliases: ['mangalore', 'dakshina kannada'],
  },
  {
    id: 'KA_DVG',
    name: 'Davanagere',
    district: 'Davanagere',
    state: 'Karnataka',
    isHub: false,
    query: 'Davanagere, Karnataka, India',
    aliases: ['davangere'],
  },
  {
    id: 'KA_DWD',
    name: 'Dharwad',
    district: 'Dharwad',
    state: 'Karnataka',
    isHub: true,
    query: 'Dharwad, Karnataka, India',
    aliases: ['hubballi', 'hubli'],
  },
  {
    id: 'KA_GDG',
    name: 'Gadag',
    district: 'Gadag',
    state: 'Karnataka',
    isHub: false,
    query: 'Gadag, Karnataka, India',
    aliases: ['gadag betageri'],
  },
  {
    id: 'KA_HSN',
    name: 'Hassan',
    district: 'Hassan',
    state: 'Karnataka',
    isHub: false,
    query: 'Hassan, Karnataka, India',
  },
  {
    id: 'KA_HVR',
    name: 'Haveri',
    district: 'Haveri',
    state: 'Karnataka',
    isHub: false,
    query: 'Haveri, Karnataka, India',
  },
  {
    id: 'KA_KLB',
    name: 'Kalaburagi',
    district: 'Kalaburagi',
    state: 'Karnataka',
    isHub: true,
    query: 'Kalaburagi, Karnataka, India',
    aliases: ['gulbarga'],
  },
  {
    id: 'KA_KDG',
    name: 'Madikeri',
    district: 'Kodagu',
    state: 'Karnataka',
    isHub: false,
    query: 'Madikeri, Karnataka, India',
    aliases: ['kodagu', 'coorg'],
  },
  {
    id: 'KA_KLR',
    name: 'Kolar',
    district: 'Kolar',
    state: 'Karnataka',
    isHub: false,
    query: 'Kolar, Karnataka, India',
  },
  {
    id: 'KA_KPL',
    name: 'Koppal',
    district: 'Koppal',
    state: 'Karnataka',
    isHub: false,
    query: 'Koppal, Karnataka, India',
  },
  {
    id: 'KA_MDY',
    name: 'Mandya',
    district: 'Mandya',
    state: 'Karnataka',
    isHub: false,
    query: 'Mandya, Karnataka, India',
  },
  {
    id: 'KA_MYS',
    name: 'Mysuru',
    district: 'Mysuru',
    state: 'Karnataka',
    isHub: false,
    query: 'Mysuru, Karnataka, India',
    aliases: ['mysore'],
  },
  {
    id: 'KA_RCR',
    name: 'Raichur',
    district: 'Raichur',
    state: 'Karnataka',
    isHub: false,
    query: 'Raichur, Karnataka, India',
  },
  {
    id: 'KA_RMN',
    name: 'Ramanagara',
    district: 'Ramanagara',
    state: 'Karnataka',
    isHub: false,
    query: 'Ramanagara, Karnataka, India',
  },
  {
    id: 'KA_SMG',
    name: 'Shivamogga',
    district: 'Shivamogga',
    state: 'Karnataka',
    isHub: false,
    query: 'Shivamogga, Karnataka, India',
    aliases: ['shimoga'],
  },
  {
    id: 'KA_TMK',
    name: 'Tumakuru',
    district: 'Tumakuru',
    state: 'Karnataka',
    isHub: false,
    query: 'Tumakuru, Karnataka, India',
    aliases: ['tumkur'],
  },
  {
    id: 'KA_UDP',
    name: 'Udupi',
    district: 'Udupi',
    state: 'Karnataka',
    isHub: false,
    query: 'Udupi, Karnataka, India',
  },
  {
    id: 'KA_KWR',
    name: 'Karwar',
    district: 'Uttara Kannada',
    state: 'Karnataka',
    isHub: false,
    query: 'Karwar, Karnataka, India',
    aliases: ['uttara kannada'],
  },
  {
    id: 'KA_VJP',
    name: 'Vijayapura',
    district: 'Vijayapura',
    state: 'Karnataka',
    isHub: false,
    query: 'Vijayapura, Karnataka, India',
    aliases: ['bijapur'],
  },
  {
    id: 'KA_YDG',
    name: 'Yadgir',
    district: 'Yadgir',
    state: 'Karnataka',
    isHub: false,
    query: 'Yadgir, Karnataka, India',
  },
  {
    id: 'KA_HSP',
    name: 'Hosapete',
    district: 'Vijayanagara',
    state: 'Karnataka',
    isHub: false,
    query: 'Hosapete, Karnataka, India',
    aliases: ['hospet', 'vijayanagara'],
  },
];

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function fetchNominatim(query) {
  const url = `https://nominatim.openstreetmap.org/search?format=json&namedetails=1&accept-language=en,te,hi&countrycodes=in&limit=1&q=${encodeURIComponent(query)}`;
  const res = await fetch(url, {
    headers: { 'User-Agent': 'ReliefSwarm-DisasterRelief-Seeder/1.0' },
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const arr = await res.json();
  if (!Array.isArray(arr) || arr.length === 0) return null;
  const item = arr[0];
  return {
    lat: Number(Number(item.lat).toFixed(4)),
    lng: Number(Number(item.lon).toFixed(4)),
    name_te: item.namedetails?.['name:te'] ?? null,
    name_hi: item.namedetails?.['name:hi'] ?? null,
  };
}

async function main() {
  const locPath = path.resolve('src/lib/domain/locations.generated.json');
  const existing = JSON.parse(await fs.readFile(locPath, 'utf8'));
  const baseLocations = existing.locations.filter((l) => l.state !== 'Karnataka');

  const kaResults = [];
  for (const loc of KARNATAKA_DISTRICTS) {
    process.stdout.write(`Fetching ${loc.id} (${loc.name})... `);
    const data = await fetchNominatim(loc.query);
    if (!data) {
      console.log('NOT FOUND');
      continue;
    }
    console.log(`${data.lat}, ${data.lng}`);
    kaResults.push({
      id: loc.id,
      name: loc.name,
      name_te: data.name_te ?? loc.name,
      name_hi: data.name_hi ?? loc.name,
      district: loc.district,
      state: loc.state,
      lat: data.lat,
      lng: data.lng,
      isHub: loc.isHub,
      aliases: Array.from(
        new Set(
          [
            loc.name.toLowerCase(),
            loc.district.toLowerCase(),
            ...(loc.aliases ?? []),
            ...(data.name_te ? [data.name_te] : []),
            ...(data.name_hi ? [data.name_hi] : []),
          ].filter(Boolean),
        ),
      ),
    });
    await sleep(1100);
  }

  const merged = [...baseLocations, ...kaResults];
  const out = {
    source:
      'OpenStreetMap Nominatim (countrycodes=in, namedetails=1) + Official Telangana (33), Andhra Pradesh (26), Karnataka (31) district lists',
    retrievedAt: new Date().toISOString(),
    totalCount: merged.length,
    unverified: [],
    locations: merged,
  };

  await fs.writeFile(locPath, JSON.stringify(out, null, 2));
  console.log(
    `\nMerged ${kaResults.length} Karnataka districts -> total ${merged.length} locations.`,
  );
}

main();
