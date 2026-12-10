// Fetches State/UT capitals & major national disaster-response hubs across all of India
// Merges with existing 91 Telangana + AP + Karnataka locations -> All-India network
import fs from 'node:fs/promises';
import path from 'node:path';

const INDIA_HUBS_AND_CAPITALS = [
  // Tamil Nadu & Puducherry
  {
    id: 'TN_CHN',
    name: 'Chennai',
    district: 'Chennai',
    state: 'Tamil Nadu',
    isHub: true,
    query: 'Chennai, Tamil Nadu, India',
    aliases: ['madras'],
  },
  {
    id: 'TN_CBE',
    name: 'Coimbatore',
    district: 'Coimbatore',
    state: 'Tamil Nadu',
    isHub: false,
    query: 'Coimbatore, Tamil Nadu, India',
  },
  {
    id: 'TN_MDU',
    name: 'Madurai',
    district: 'Madurai',
    state: 'Tamil Nadu',
    isHub: false,
    query: 'Madurai, Tamil Nadu, India',
  },
  {
    id: 'TN_TRY',
    name: 'Tiruchirappalli',
    district: 'Tiruchirappalli',
    state: 'Tamil Nadu',
    isHub: false,
    query: 'Tiruchirappalli, Tamil Nadu, India',
    aliases: ['trichy'],
  },
  {
    id: 'PY_PDY',
    name: 'Puducherry',
    district: 'Puducherry',
    state: 'Puducherry',
    isHub: false,
    query: 'Puducherry, India',
    aliases: ['pondicherry'],
  },

  // Kerala
  {
    id: 'KL_TVM',
    name: 'Thiruvananthapuram',
    district: 'Thiruvananthapuram',
    state: 'Kerala',
    isHub: false,
    query: 'Thiruvananthapuram, Kerala, India',
    aliases: ['trivandrum'],
  },
  {
    id: 'KL_KOC',
    name: 'Kochi',
    district: 'Ernakulam',
    state: 'Kerala',
    isHub: true,
    query: 'Kochi, Kerala, India',
    aliases: ['cochin', 'ernakulam'],
  },
  {
    id: 'KL_KZK',
    name: 'Kozhikode',
    district: 'Kozhikode',
    state: 'Kerala',
    isHub: false,
    query: 'Kozhikode, Kerala, India',
    aliases: ['calicut'],
  },

  // Maharashtra & Goa & DNHDD
  {
    id: 'MH_MUM',
    name: 'Mumbai',
    district: 'Mumbai',
    state: 'Maharashtra',
    isHub: true,
    query: 'Mumbai, Maharashtra, India',
    aliases: ['bombay'],
  },
  {
    id: 'MH_PUN',
    name: 'Pune',
    district: 'Pune',
    state: 'Maharashtra',
    isHub: false,
    query: 'Pune, Maharashtra, India',
  },
  {
    id: 'MH_NGP',
    name: 'Nagpur',
    district: 'Nagpur',
    state: 'Maharashtra',
    isHub: true,
    query: 'Nagpur, Maharashtra, India',
  },
  {
    id: 'MH_NSK',
    name: 'Nashik',
    district: 'Nashik',
    state: 'Maharashtra',
    isHub: false,
    query: 'Nashik, Maharashtra, India',
  },
  {
    id: 'GA_PNJ',
    name: 'Panaji',
    district: 'North Goa',
    state: 'Goa',
    isHub: false,
    query: 'Panaji, Goa, India',
    aliases: ['panjim', 'goa'],
  },
  {
    id: 'DN_DMN',
    name: 'Daman',
    district: 'Daman',
    state: 'Dadra and Nagar Haveli and Daman and Diu',
    isHub: false,
    query: 'Daman, India',
    aliases: ['silvassa'],
  },

  // Gujarat
  {
    id: 'GJ_GNR',
    name: 'Gandhinagar',
    district: 'Gandhinagar',
    state: 'Gujarat',
    isHub: false,
    query: 'Gandhinagar, Gujarat, India',
  },
  {
    id: 'GJ_AMD',
    name: 'Ahmedabad',
    district: 'Ahmedabad',
    state: 'Gujarat',
    isHub: true,
    query: 'Ahmedabad, Gujarat, India',
  },
  {
    id: 'GJ_SRT',
    name: 'Surat',
    district: 'Surat',
    state: 'Gujarat',
    isHub: false,
    query: 'Surat, Gujarat, India',
  },
  {
    id: 'GJ_RJK',
    name: 'Rajkot',
    district: 'Rajkot',
    state: 'Gujarat',
    isHub: false,
    query: 'Rajkot, Gujarat, India',
  },

  // Central India (MP & Chhattisgarh)
  {
    id: 'MP_BPL',
    name: 'Bhopal',
    district: 'Bhopal',
    state: 'Madhya Pradesh',
    isHub: true,
    query: 'Bhopal, Madhya Pradesh, India',
  },
  {
    id: 'MP_IDR',
    name: 'Indore',
    district: 'Indore',
    state: 'Madhya Pradesh',
    isHub: false,
    query: 'Indore, Madhya Pradesh, India',
  },
  {
    id: 'MP_JBP',
    name: 'Jabalpur',
    district: 'Jabalpur',
    state: 'Madhya Pradesh',
    isHub: false,
    query: 'Jabalpur, Madhya Pradesh, India',
  },
  {
    id: 'CG_RPR',
    name: 'Raipur',
    district: 'Raipur',
    state: 'Chhattisgarh',
    isHub: true,
    query: 'Raipur, Chhattisgarh, India',
  },
  {
    id: 'CG_JDP',
    name: 'Jagdalpur',
    district: 'Bastar',
    state: 'Chhattisgarh',
    isHub: false,
    query: 'Jagdalpur, Chhattisgarh, India',
    aliases: ['bastar'],
  },

  // East India (Odisha, West Bengal, Jharkhand, Bihar, Sikkim)
  {
    id: 'OD_BBS',
    name: 'Bhubaneswar',
    district: 'Khordha',
    state: 'Odisha',
    isHub: true,
    query: 'Bhubaneswar, Odisha, India',
  },
  {
    id: 'OD_SBP',
    name: 'Sambalpur',
    district: 'Sambalpur',
    state: 'Odisha',
    isHub: false,
    query: 'Sambalpur, Odisha, India',
  },
  {
    id: 'WB_KOL',
    name: 'Kolkata',
    district: 'Kolkata',
    state: 'West Bengal',
    isHub: true,
    query: 'Kolkata, West Bengal, India',
    aliases: ['calcutta'],
  },
  {
    id: 'WB_SLG',
    name: 'Siliguri',
    district: 'Darjeeling',
    state: 'West Bengal',
    isHub: false,
    query: 'Siliguri, West Bengal, India',
  },
  {
    id: 'JH_RNC',
    name: 'Ranchi',
    district: 'Ranchi',
    state: 'Jharkhand',
    isHub: false,
    query: 'Ranchi, Jharkhand, India',
  },
  {
    id: 'BR_PAT',
    name: 'Patna',
    district: 'Patna',
    state: 'Bihar',
    isHub: true,
    query: 'Patna, Bihar, India',
  },
  {
    id: 'SK_GTK',
    name: 'Gangtok',
    district: 'Gangtok',
    state: 'Sikkim',
    isHub: false,
    query: 'Gangtok, Sikkim, India',
  },

  // North India (Rajasthan, UP, Delhi, Haryana, Punjab, Chandigarh, UK, HP, J&K, Ladakh)
  {
    id: 'RJ_JPR',
    name: 'Jaipur',
    district: 'Jaipur',
    state: 'Rajasthan',
    isHub: true,
    query: 'Jaipur, Rajasthan, India',
  },
  {
    id: 'RJ_JDP',
    name: 'Jodhpur',
    district: 'Jodhpur',
    state: 'Rajasthan',
    isHub: false,
    query: 'Jodhpur, Rajasthan, India',
  },
  {
    id: 'UP_LKO',
    name: 'Lucknow',
    district: 'Lucknow',
    state: 'Uttar Pradesh',
    isHub: true,
    query: 'Lucknow, Uttar Pradesh, India',
  },
  {
    id: 'UP_VNS',
    name: 'Varanasi',
    district: 'Varanasi',
    state: 'Uttar Pradesh',
    isHub: false,
    query: 'Varanasi, Uttar Pradesh, India',
    aliases: ['banaras'],
  },
  {
    id: 'UP_AGR',
    name: 'Agra',
    district: 'Agra',
    state: 'Uttar Pradesh',
    isHub: false,
    query: 'Agra, Uttar Pradesh, India',
  },
  {
    id: 'DL_DEL',
    name: 'New Delhi',
    district: 'New Delhi',
    state: 'Delhi',
    isHub: true,
    query: 'New Delhi, Delhi, India',
    aliases: ['delhi'],
  },
  {
    id: 'CH_CHD',
    name: 'Chandigarh',
    district: 'Chandigarh',
    state: 'Chandigarh',
    isHub: false,
    query: 'Chandigarh, India',
  },
  {
    id: 'PB_LDH',
    name: 'Ludhiana',
    district: 'Ludhiana',
    state: 'Punjab',
    isHub: false,
    query: 'Ludhiana, Punjab, India',
  },
  {
    id: 'UK_DDN',
    name: 'Dehradun',
    district: 'Dehradun',
    state: 'Uttarakhand',
    isHub: false,
    query: 'Dehradun, Uttarakhand, India',
  },
  {
    id: 'HP_SML',
    name: 'Shimla',
    district: 'Shimla',
    state: 'Himachal Pradesh',
    isHub: false,
    query: 'Shimla, Himachal Pradesh, India',
  },
  {
    id: 'JK_JMU',
    name: 'Jammu',
    district: 'Jammu',
    state: 'Jammu and Kashmir',
    isHub: false,
    query: 'Jammu, Jammu and Kashmir, India',
  },
  {
    id: 'JK_SXR',
    name: 'Srinagar',
    district: 'Srinagar',
    state: 'Jammu and Kashmir',
    isHub: false,
    query: 'Srinagar, Jammu and Kashmir, India',
  },
  {
    id: 'LA_LEH',
    name: 'Leh',
    district: 'Leh',
    state: 'Ladakh',
    isHub: false,
    query: 'Leh, Ladakh, India',
  },

  // Northeast India (Assam, Meghalaya, Arunachal, Nagaland, Manipur, Mizoram, Tripura)
  {
    id: 'AS_GHY',
    name: 'Guwahati',
    district: 'Kamrup Metropolitan',
    state: 'Assam',
    isHub: true,
    query: 'Guwahati, Assam, India',
    aliases: ['dispur'],
  },
  {
    id: 'ML_SHL',
    name: 'Shillong',
    district: 'East Khasi Hills',
    state: 'Meghalaya',
    isHub: false,
    query: 'Shillong, Meghalaya, India',
  },
  {
    id: 'AR_ITN',
    name: 'Itanagar',
    district: 'Papum Pare',
    state: 'Arunachal Pradesh',
    isHub: false,
    query: 'Itanagar, Arunachal Pradesh, India',
  },
  {
    id: 'NL_KHM',
    name: 'Kohima',
    district: 'Kohima',
    state: 'Nagaland',
    isHub: false,
    query: 'Kohima, Nagaland, India',
  },
  {
    id: 'MN_IMP',
    name: 'Imphal',
    district: 'Imphal West',
    state: 'Manipur',
    isHub: false,
    query: 'Imphal, Manipur, India',
  },
  {
    id: 'MZ_AZL',
    name: 'Aizawl',
    district: 'Aizawl',
    state: 'Mizoram',
    isHub: false,
    query: 'Aizawl, Mizoram, India',
  },
  {
    id: 'TR_AGT',
    name: 'Agartala',
    district: 'West Tripura',
    state: 'Tripura',
    isHub: false,
    query: 'Agartala, Tripura, India',
  },
];

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function fetchNominatim(query) {
  const url = `https://nominatim.openstreetmap.org/search?format=json&namedetails=1&accept-language=en,te,hi&countrycodes=in&limit=1&q=${encodeURIComponent(query)}`;
  const res = await fetch(url, {
    headers: { 'User-Agent': 'ReliefSwarm-AllIndia-Seeder/1.0' },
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
  const southLocations = existing.locations.filter(
    (l) => l.state === 'Telangana' || l.state === 'Andhra Pradesh' || l.state === 'Karnataka',
  );

  const indiaResults = [];
  for (const loc of INDIA_HUBS_AND_CAPITALS) {
    process.stdout.write(`Fetching ${loc.id} (${loc.name})... `);
    const data = await fetchNominatim(loc.query);
    if (!data) {
      console.log('NOT FOUND');
      continue;
    }
    console.log(`${data.lat}, ${data.lng}`);
    indiaResults.push({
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

  const merged = [...southLocations, ...indiaResults];
  const out = {
    source:
      'OpenStreetMap Nominatim (countrycodes=in, namedetails=1) + Official Telangana (33), Andhra Pradesh (26), Karnataka (31) districts + All-India State/UT capitals & national hubs',
    retrievedAt: new Date().toISOString(),
    totalCount: merged.length,
    unverified: [],
    locations: merged,
  };

  await fs.writeFile(locPath, JSON.stringify(out, null, 2));
  console.log(
    `\nMerged ${indiaResults.length} All-India hubs/capitals -> total ${merged.length} locations.`,
  );
}

main();
