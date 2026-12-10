// Fetches official coordinates and English/Telugu/Hindi labels from OpenStreetMap Nominatim & Wikidata
// Usage: node scripts/fetch-locations.mjs

import fs from 'node:fs/promises';
import path from 'node:path';

// Keep original 8 IDs stable: H, W, V, S, K, B, E, R
// Plus all remaining Telangana (33 districts) and Andhra Pradesh (26 districts) HQs
const TARGET_LOCATIONS = [
  // Original 8 (stable IDs)
  {
    id: 'H',
    name: 'Hyderabad',
    district: 'Hyderabad',
    state: 'Telangana',
    isHub: true,
    query: 'Hyderabad, Telangana, India',
  },
  {
    id: 'W',
    name: 'Warangal',
    district: 'Warangal',
    state: 'Telangana',
    isHub: true,
    query: 'Warangal, Telangana, India',
  },
  {
    id: 'V',
    name: 'Vijayawada',
    district: 'NTR',
    state: 'Andhra Pradesh',
    isHub: true,
    query: 'Vijayawada, Andhra Pradesh, India',
    aliases: ['bezawada', 'ntr'],
  },
  {
    id: 'S',
    name: 'Suryapet',
    district: 'Suryapet',
    state: 'Telangana',
    isHub: false,
    query: 'Suryapet, Telangana, India',
  },
  {
    id: 'K',
    name: 'Khammam',
    district: 'Khammam',
    state: 'Telangana',
    isHub: false,
    query: 'Khammam, Telangana, India',
  },
  {
    id: 'B',
    name: 'Bhadrachalam',
    district: 'Bhadradri Kothagudem (Town)',
    state: 'Telangana',
    isHub: false,
    query: 'Bhadrachalam, Telangana, India',
    aliases: ['bhadradri'],
  },
  {
    id: 'E',
    name: 'Eluru',
    district: 'Eluru',
    state: 'Andhra Pradesh',
    isHub: false,
    query: 'Eluru, Andhra Pradesh, India',
  },
  {
    id: 'R',
    name: 'Rajahmundry',
    district: 'East Godavari',
    state: 'Andhra Pradesh',
    isHub: false,
    query: 'Rajahmundry, Andhra Pradesh, India',
    aliases: ['rajamahendravaram', 'rajamundry', 'east godavari'],
  },

  // Remaining Telangana District HQs (28 more -> 33 Telangana districts + Bhadrachalam town)
  {
    id: 'TG_ADL',
    name: 'Adilabad',
    district: 'Adilabad',
    state: 'Telangana',
    isHub: false,
    query: 'Adilabad, Telangana, India',
  },
  {
    id: 'TG_KTG',
    name: 'Kothagudem',
    district: 'Bhadradri Kothagudem',
    state: 'Telangana',
    isHub: false,
    query: 'Kothagudem, Telangana, India',
    aliases: ['bhadradri kothagudem'],
  },
  {
    id: 'TG_HNK',
    name: 'Hanumakonda',
    district: 'Hanumakonda',
    state: 'Telangana',
    isHub: false,
    query: 'Hanamkonda, Telangana, India',
    aliases: ['hanamkonda', 'warangal urban'],
  },
  {
    id: 'TG_JGT',
    name: 'Jagtial',
    district: 'Jagtial',
    state: 'Telangana',
    isHub: false,
    query: 'Jagtial, Telangana, India',
  },
  {
    id: 'TG_JNG',
    name: 'Jangaon',
    district: 'Jangaon',
    state: 'Telangana',
    isHub: false,
    query: 'Jangaon, Telangana, India',
  },
  {
    id: 'TG_BHP',
    name: 'Bhupalpally',
    district: 'Jayashankar Bhupalpally',
    state: 'Telangana',
    isHub: false,
    query: 'Bhupalpally, Telangana, India',
    aliases: ['jayashankar bhupalpally', 'bhupalapally'],
  },
  {
    id: 'TG_GDW',
    name: 'Gadwal',
    district: 'Jogulamba Gadwal',
    state: 'Telangana',
    isHub: false,
    query: 'Gadwal, Telangana, India',
    aliases: ['jogulamba gadwal'],
  },
  {
    id: 'TG_KMR',
    name: 'Kamareddy',
    district: 'Kamareddy',
    state: 'Telangana',
    isHub: false,
    query: 'Kamareddy, Telangana, India',
  },
  {
    id: 'TG_KRM',
    name: 'Karimnagar',
    district: 'Karimnagar',
    state: 'Telangana',
    isHub: true,
    query: 'Karimnagar, Telangana, India',
  },
  {
    id: 'TG_ASF',
    name: 'Asifabad',
    district: 'Kumuram Bheem Asifabad',
    state: 'Telangana',
    isHub: false,
    query: 'Asifabad, Telangana, India',
    aliases: ['kumuram bheem', 'komaram bheem'],
  },
  {
    id: 'TG_MHB',
    name: 'Mahabubabad',
    district: 'Mahabubabad',
    state: 'Telangana',
    isHub: false,
    query: 'Mahabubabad, Telangana, India',
  },
  {
    id: 'TG_MBN',
    name: 'Mahabubnagar',
    district: 'Mahabubnagar',
    state: 'Telangana',
    isHub: false,
    query: 'Mahabubnagar, Telangana, India',
    aliases: ['mahboobnagar', 'palamuru'],
  },
  {
    id: 'TG_MNC',
    name: 'Mancherial',
    district: 'Mancherial',
    state: 'Telangana',
    isHub: false,
    query: 'Mancherial, Telangana, India',
  },
  {
    id: 'TG_MDK',
    name: 'Medak',
    district: 'Medak',
    state: 'Telangana',
    isHub: false,
    query: 'Medak, Telangana, India',
  },
  {
    id: 'TG_MDC',
    name: 'Medchal',
    district: 'Medchal-Malkajgiri',
    state: 'Telangana',
    isHub: false,
    query: 'Medchal, Telangana, India',
    aliases: ['medchal malkajgiri', 'shamirpet', 'malkajgiri'],
  },
  {
    id: 'TG_MLG',
    name: 'Mulugu',
    district: 'Mulugu',
    state: 'Telangana',
    isHub: false,
    query: 'Mulugu, Telangana, India',
  },
  {
    id: 'TG_NGK',
    name: 'Nagarkurnool',
    district: 'Nagarkurnool',
    state: 'Telangana',
    isHub: false,
    query: 'Nagarkurnool, Telangana, India',
  },
  {
    id: 'TG_NLG',
    name: 'Nalgonda',
    district: 'Nalgonda',
    state: 'Telangana',
    isHub: false,
    query: 'Nalgonda, Telangana, India',
  },
  {
    id: 'TG_NRP',
    name: 'Narayanpet',
    district: 'Narayanpet',
    state: 'Telangana',
    isHub: false,
    query: 'Narayanpet, Telangana, India',
  },
  {
    id: 'TG_NRM',
    name: 'Nirmal',
    district: 'Nirmal',
    state: 'Telangana',
    isHub: false,
    query: 'Nirmal, Telangana, India',
  },
  {
    id: 'TG_NZB',
    name: 'Nizamabad',
    district: 'Nizamabad',
    state: 'Telangana',
    isHub: true,
    query: 'Nizamabad, Telangana, India',
  },
  {
    id: 'TG_PDP',
    name: 'Peddapalli',
    district: 'Peddapalli',
    state: 'Telangana',
    isHub: false,
    query: 'Peddapalli, Telangana, India',
  },
  {
    id: 'TG_SRC',
    name: 'Sircilla',
    district: 'Rajanna Sircilla',
    state: 'Telangana',
    isHub: false,
    query: 'Sircilla, Telangana, India',
    aliases: ['rajanna sircilla'],
  },
  {
    id: 'TG_SHM',
    name: 'Shamshabad',
    district: 'Ranga Reddy',
    state: 'Telangana',
    isHub: false,
    query: 'Shamshabad, Telangana, India',
    aliases: ['ranga reddy', 'rangareddy'],
  },
  {
    id: 'TG_SGR',
    name: 'Sangareddy',
    district: 'Sangareddy',
    state: 'Telangana',
    isHub: false,
    query: 'Sangareddy, Telangana, India',
  },
  {
    id: 'TG_SDP',
    name: 'Siddipet',
    district: 'Siddipet',
    state: 'Telangana',
    isHub: false,
    query: 'Siddipet, Telangana, India',
  },
  {
    id: 'TG_VKB',
    name: 'Vikarabad',
    district: 'Vikarabad',
    state: 'Telangana',
    isHub: false,
    query: 'Vikarabad, Telangana, India',
  },
  {
    id: 'TG_WNP',
    name: 'Wanaparthy',
    district: 'Wanaparthy',
    state: 'Telangana',
    isHub: false,
    query: 'Wanaparthy, Telangana, India',
  },
  {
    id: 'TG_BHN',
    name: 'Bhongir',
    district: 'Yadadri Bhuvanagiri',
    state: 'Telangana',
    isHub: false,
    query: 'Bhongir, Telangana, India',
    aliases: ['bhuvanagiri', 'yadadri bhuvanagiri', 'yadadri'],
  },

  // Remaining Andhra Pradesh District HQs (23 more -> 26 AP districts total)
  {
    id: 'AP_PDR',
    name: 'Paderu',
    district: 'Alluri Sitharama Raju',
    state: 'Andhra Pradesh',
    isHub: false,
    query: 'Paderu, Andhra Pradesh, India',
    aliases: ['alluri sitharama raju', 'asr'],
  },
  {
    id: 'AP_AKP',
    name: 'Anakapalli',
    district: 'Anakapalli',
    state: 'Andhra Pradesh',
    isHub: false,
    query: 'Anakapalle, Andhra Pradesh, India',
    aliases: ['anakapalle'],
  },
  {
    id: 'AP_ATP',
    name: 'Anantapur',
    district: 'Ananthapuramu',
    state: 'Andhra Pradesh',
    isHub: false,
    query: 'Anantapur, Andhra Pradesh, India',
    aliases: ['ananthapuramu', 'anantapuram'],
  },
  {
    id: 'AP_RYC',
    name: 'Rayachoti',
    district: 'Annamayya',
    state: 'Andhra Pradesh',
    isHub: false,
    query: 'Rayachoti, Kadapa, Andhra Pradesh, India',
    aliases: ['annamayya', 'rayachoty'],
  },
  {
    id: 'AP_BPT',
    name: 'Bapatla',
    district: 'Bapatla',
    state: 'Andhra Pradesh',
    isHub: false,
    query: 'Bapatla, Andhra Pradesh, India',
  },
  {
    id: 'AP_CTR',
    name: 'Chittoor',
    district: 'Chittoor',
    state: 'Andhra Pradesh',
    isHub: false,
    query: 'Chittoor, Andhra Pradesh, India',
  },
  {
    id: 'AP_AMP',
    name: 'Amalapuram',
    district: 'Dr. B.R. Ambedkar Konaseema',
    state: 'Andhra Pradesh',
    isHub: false,
    query: 'Amalapuram, Andhra Pradesh, India',
    aliases: ['konaseema'],
  },
  {
    id: 'AP_GNT',
    name: 'Guntur',
    district: 'Guntur',
    state: 'Andhra Pradesh',
    isHub: true,
    query: 'Guntur, Andhra Pradesh, India',
  },
  {
    id: 'AP_KKD',
    name: 'Kakinada',
    district: 'Kakinada',
    state: 'Andhra Pradesh',
    isHub: false,
    query: 'Kakinada, Andhra Pradesh, India',
  },
  {
    id: 'AP_MTP',
    name: 'Machilipatnam',
    district: 'Krishna',
    state: 'Andhra Pradesh',
    isHub: false,
    query: 'Machilipatnam, Andhra Pradesh, India',
    aliases: ['krishna', 'bandar'],
  },
  {
    id: 'AP_KNL',
    name: 'Kurnool',
    district: 'Kurnool',
    state: 'Andhra Pradesh',
    isHub: true,
    query: 'Kurnool, Andhra Pradesh, India',
  },
  {
    id: 'AP_NDL',
    name: 'Nandyal',
    district: 'Nandyal',
    state: 'Andhra Pradesh',
    isHub: false,
    query: 'Nandyal, Andhra Pradesh, India',
  },
  {
    id: 'AP_NRS',
    name: 'Narasaraopet',
    district: 'Palnadu',
    state: 'Andhra Pradesh',
    isHub: false,
    query: 'Narasaraopet, Andhra Pradesh, India',
    aliases: ['palnadu', 'narasaraopeta'],
  },
  {
    id: 'AP_PVP',
    name: 'Parvathipuram',
    district: 'Parvathipuram Manyam',
    state: 'Andhra Pradesh',
    isHub: false,
    query: 'Parvathipuram, Andhra Pradesh, India',
    aliases: ['manyam', 'parvathipuram manyam'],
  },
  {
    id: 'AP_ONG',
    name: 'Ongole',
    district: 'Prakasam',
    state: 'Andhra Pradesh',
    isHub: false,
    query: 'Ongole, Andhra Pradesh, India',
    aliases: ['prakasam'],
  },
  {
    id: 'AP_NLR',
    name: 'Nellore',
    district: 'SPSR Nellore',
    state: 'Andhra Pradesh',
    isHub: false,
    query: 'Nellore, Andhra Pradesh, India',
    aliases: ['spsr nellore', 'potti sriramulu nellore'],
  },
  {
    id: 'AP_PTP',
    name: 'Puttaparthi',
    district: 'Sri Sathya Sai',
    state: 'Andhra Pradesh',
    isHub: false,
    query: 'Puttaparthi, Andhra Pradesh, India',
    aliases: ['sri sathya sai', 'sathya sai'],
  },
  {
    id: 'AP_SKL',
    name: 'Srikakulam',
    district: 'Srikakulam',
    state: 'Andhra Pradesh',
    isHub: false,
    query: 'Srikakulam, Andhra Pradesh, India',
  },
  {
    id: 'AP_TPT',
    name: 'Tirupati',
    district: 'Tirupati',
    state: 'Andhra Pradesh',
    isHub: true,
    query: 'Tirupati, Andhra Pradesh, India',
    aliases: ['sri balaji', 'tirupathi'],
  },
  {
    id: 'AP_VSP',
    name: 'Visakhapatnam',
    district: 'Visakhapatnam',
    state: 'Andhra Pradesh',
    isHub: true,
    query: 'Visakhapatnam, Andhra Pradesh, India',
    aliases: ['vizag', 'vishakhapatnam'],
  },
  {
    id: 'AP_VZM',
    name: 'Vizianagaram',
    district: 'Vizianagaram',
    state: 'Andhra Pradesh',
    isHub: false,
    query: 'Vizianagaram, Andhra Pradesh, India',
  },
  {
    id: 'AP_BMV',
    name: 'Bhimavaram',
    district: 'West Godavari',
    state: 'Andhra Pradesh',
    isHub: false,
    query: 'Bhimavaram, Andhra Pradesh, India',
    aliases: ['west godavari'],
  },
  {
    id: 'AP_KDP',
    name: 'Kadapa',
    district: 'YSR Kadapa',
    state: 'Andhra Pradesh',
    isHub: false,
    query: 'Kadapa, Andhra Pradesh, India',
    aliases: ['cuddapah', 'ysr kadapa'],
  },
];

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function fetchNominatim(query) {
  const url = `https://nominatim.openstreetmap.org/search?format=json&namedetails=1&accept-language=en,te,hi&countrycodes=in&limit=1&q=${encodeURIComponent(query)}`;
  const res = await fetch(url, {
    headers: {
      'User-Agent':
        'ReliefSwarm-DisasterRelief-Seeder/1.0 (https://github.com/akshaykumarpullagura-2006/raja-hack)',
    },
  });
  if (!res.ok) throw new Error(`Nominatim HTTP ${res.status} for ${query}`);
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
  const results = [];
  const unverified = [];

  for (const loc of TARGET_LOCATIONS) {
    process.stdout.write(`Fetching ${loc.id} (${loc.name})... `);
    try {
      const data = await fetchNominatim(loc.query);
      if (!data) {
        console.log('NOT FOUND');
        unverified.push(loc.name);
      } else {
        console.log(
          `${data.lat}, ${data.lng} (te: ${data.name_te ?? '-'}, hi: ${data.name_hi ?? '-'})`,
        );
        results.push({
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
      }
    } catch (err) {
      console.log(`ERROR: ${err.message}`);
      unverified.push(loc.name);
    }
    await sleep(1100); // Respect Nominatim 1 req/sec policy
  }

  const out = {
    source:
      'OpenStreetMap Nominatim (countrycodes=in, namedetails=1) + Official Telangana (33 districts) & Andhra Pradesh (26 districts) lists',
    retrievedAt: new Date().toISOString(),
    totalCount: results.length,
    unverified,
    locations: results,
  };

  const outPath = path.resolve('src/lib/domain/locations.generated.json');
  await fs.writeFile(outPath, JSON.stringify(out, null, 2));
  console.log(
    `\nWrote ${results.length} locations to ${outPath}. Unverified: ${unverified.length}`,
  );
}

main();
