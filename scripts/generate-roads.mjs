// Generates road_segments between all 60 Telangana & AP locations
// Uses k=3 nearest neighbours + major NH corridors + original 10 edges.
// Caches output in src/lib/domain/roads.generated.json.

import fs from 'node:fs/promises';
import path from 'node:path';

function haversineKm(a, b) {
  const R = 6371;
  const toRad = Math.PI / 180;
  const dLat = (b.lat - a.lat) * toRad;
  const dLng = (b.lng - a.lng) * toRad;
  const x =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(a.lat * toRad) * Math.cos(b.lat * toRad) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(x));
}

function edgeKey(a, b) {
  return a < b ? `${a}-${b}` : `${b}-${a}`;
}

const ORIGINAL_EDGES = [
  ['H', 'S'],
  ['H', 'W'],
  ['W', 'K'],
  ['S', 'K'],
  ['S', 'V'],
  ['K', 'V'],
  ['K', 'B'],
  ['B', 'R'],
  ['V', 'E'],
  ['E', 'R'],
];

const NH_CORRIDORS = [
  // NH-44 North-South backbone
  ['TG_ADL', 'TG_NRM'],
  ['TG_NRM', 'TG_NZB'],
  ['TG_NZB', 'TG_KMR'],
  ['TG_KMR', 'TG_MDK'],
  ['TG_MDK', 'TG_MDC'],
  ['TG_MDC', 'H'],
  ['H', 'TG_SHM'],
  ['TG_SHM', 'TG_MBN'],
  ['TG_MBN', 'TG_WNP'],
  ['TG_WNP', 'TG_GDW'],
  ['TG_GDW', 'AP_KNL'],
  ['AP_KNL', 'AP_ATP'],
  ['AP_ATP', 'AP_PTP'],
  // NH-16 Coastal East backbone
  ['AP_SKL', 'AP_VZM'],
  ['AP_VZM', 'AP_VSP'],
  ['AP_VSP', 'AP_AKP'],
  ['AP_AKP', 'AP_KKD'],
  ['AP_KKD', 'R'],
  ['R', 'E'],
  ['E', 'V'],
  ['V', 'AP_GNT'],
  ['AP_GNT', 'AP_BPT'],
  ['AP_BPT', 'AP_ONG'],
  ['AP_ONG', 'AP_NLR'],
  ['AP_NLR', 'AP_TPT'],
  // Rayalaseema & South AP corridors
  ['AP_KNL', 'AP_NDL'],
  ['AP_NDL', 'AP_KDP'],
  ['AP_KDP', 'AP_RYC'],
  ['AP_RYC', 'AP_TPT'],
  ['AP_TPT', 'AP_CTR'],
  ['AP_ATP', 'AP_KDP'],
  ['AP_ONG', 'AP_NRS'],
  ['AP_GNT', 'AP_NRS'],
  // Central AP & Rayalaseema-Coastal cross-corridors (Markapur / Nallamala gap)
  ['AP_NRS', 'AP_NDL'],
  ['AP_ONG', 'AP_NDL'],
  ['AP_ONG', 'AP_KDP'],
  ['AP_NLR', 'AP_NDL'],
  ['TG_NLG', 'AP_NRS'],
  ['TG_NGK', 'AP_NRS'],
  ['TG_NLG', 'AP_GNT'],
  // Telangana-North AP Agency & Eastern Ghats corridors
  ['B', 'AP_PDR'],
  ['B', 'AP_KKD'],
  ['R', 'AP_PDR'],
  ['TG_MLG', 'B'],
  ['TG_BHP', 'TG_ASF'],
  // Karnataka NH-48 / NH-66 / NH-75 / NH-50 corridors
  ['KA_BLR', 'KA_TMK'],
  ['KA_TMK', 'KA_CTD'],
  ['KA_CTD', 'KA_DVG'],
  ['KA_DVG', 'KA_HVR'],
  ['KA_HVR', 'KA_DWD'],
  ['KA_DWD', 'KA_BGM'],
  ['KA_KWR', 'KA_UDP'],
  ['KA_UDP', 'KA_MNG'],
  ['KA_MNG', 'KA_KDG'],
  ['KA_KDG', 'KA_MYS'],
  ['KA_MYS', 'KA_CJR'],
  ['KA_MYS', 'KA_MDY'],
  ['KA_MDY', 'KA_RMN'],
  ['KA_RMN', 'KA_BLR'],
  ['KA_BLR', 'KA_BRR'],
  ['KA_BRR', 'KA_CBP'],
  ['KA_BLR', 'KA_KLR'],
  ['KA_BLR', 'KA_HSN'],
  ['KA_HSN', 'KA_CKM'],
  ['KA_CKM', 'KA_SMG'],
  ['KA_SMG', 'KA_DVG'],
  ['KA_BDR', 'KA_KLB'],
  ['KA_KLB', 'KA_YDG'],
  ['KA_YDG', 'KA_RCR'],
  ['KA_KLB', 'KA_VJP'],
  ['KA_VJP', 'KA_BGK'],
  ['KA_BGK', 'KA_GDG'],
  ['KA_GDG', 'KA_DWD'],
  ['KA_GDG', 'KA_KPL'],
  ['KA_KPL', 'KA_HSP'],
  ['KA_HSP', 'KA_BLY'],
  ['KA_BLY', 'KA_CTD'],
  ['KA_RCR', 'KA_KPL'],
  // Karnataka <-> Telangana <-> Andhra Pradesh cross-border corridors
  ['TG_SGR', 'KA_BDR'],
  ['TG_VKB', 'KA_KLB'],
  ['TG_NRP', 'KA_YDG'],
  ['TG_GDW', 'KA_RCR'],
  ['AP_KNL', 'KA_RCR'],
  ['AP_KNL', 'KA_BLY'],
  ['AP_ATP', 'KA_BLY'],
  ['AP_PTP', 'KA_CBP'],
  ['AP_CTR', 'KA_KLR'],
  // South India links (TN, PY, KL)
  ['AP_TPT', 'TN_CHN'],
  ['AP_CTR', 'TN_CHN'],
  ['KA_BLR', 'TN_CHN'],
  ['KA_BLR', 'TN_CBE'],
  ['KA_CJR', 'TN_CBE'],
  ['TN_CHN', 'PY_PDY'],
  ['PY_PDY', 'TN_TRY'],
  ['TN_TRY', 'TN_MDU'],
  ['TN_CBE', 'TN_TRY'],
  ['TN_CBE', 'KL_KOC'],
  ['TN_MDU', 'KL_TVM'],
  ['KL_TVM', 'KL_KOC'],
  ['KL_KOC', 'KL_KZK'],
  ['KL_KZK', 'KA_MYS'],
  ['KL_KZK', 'KA_MNG'],
  // West India links (GA, MH, DN, GJ)
  ['KA_KWR', 'GA_PNJ'],
  ['KA_BGM', 'GA_PNJ'],
  ['KA_BGM', 'MH_PUN'],
  ['KA_VJP', 'MH_PUN'],
  ['KA_KLB', 'MH_PUN'],
  ['MH_PUN', 'MH_MUM'],
  ['MH_MUM', 'MH_NSK'],
  ['MH_MUM', 'DN_DMN'],
  ['DN_DMN', 'GJ_SRT'],
  ['GJ_SRT', 'GJ_AMD'],
  ['GJ_AMD', 'GJ_GNR'],
  ['GJ_AMD', 'GJ_RJK'],
  ['GJ_GNR', 'RJ_JDP'],
  ['GJ_GNR', 'RJ_JPR'],
  // Central & East India links (CG, OD, WB, JH, BR, MP)
  ['TG_ADL', 'MH_NGP'],
  ['TG_ASF', 'MH_NGP'],
  ['MH_NGP', 'MH_NSK'],
  ['MH_NGP', 'MP_BPL'],
  ['MH_NGP', 'MP_JBP'],
  ['MH_NGP', 'CG_RPR'],
  ['TG_BHP', 'CG_JDP'],
  ['AP_PDR', 'CG_JDP'],
  ['AP_VZM', 'CG_JDP'],
  ['CG_JDP', 'CG_RPR'],
  ['CG_RPR', 'OD_SBP'],
  ['OD_SBP', 'OD_BBS'],
  ['AP_SKL', 'OD_BBS'],
  ['OD_BBS', 'WB_KOL'],
  ['OD_SBP', 'JH_RNC'],
  ['CG_RPR', 'MP_JBP'],
  ['WB_KOL', 'JH_RNC'],
  ['WB_KOL', 'WB_SLG'],
  ['JH_RNC', 'BR_PAT'],
  ['BR_PAT', 'WB_SLG'],
  ['WB_SLG', 'SK_GTK'],
  // North India links (MP, RJ, UP, DL, CH, PB, UK, HP, JK, LA)
  ['MP_BPL', 'MP_IDR'],
  ['MP_IDR', 'GJ_AMD'],
  ['MP_BPL', 'MP_JBP'],
  ['MP_BPL', 'UP_AGR'],
  ['MP_JBP', 'UP_VNS'],
  ['UP_VNS', 'BR_PAT'],
  ['UP_VNS', 'UP_LKO'],
  ['UP_LKO', 'UP_AGR'],
  ['UP_AGR', 'RJ_JPR'],
  ['UP_AGR', 'DL_DEL'],
  ['RJ_JPR', 'DL_DEL'],
  ['RJ_JPR', 'RJ_JDP'],
  ['DL_DEL', 'CH_CHD'],
  ['DL_DEL', 'UK_DDN'],
  ['CH_CHD', 'UK_DDN'],
  ['CH_CHD', 'HP_SML'],
  ['CH_CHD', 'PB_LDH'],
  ['PB_LDH', 'JK_JMU'],
  ['JK_JMU', 'JK_SXR'],
  ['JK_SXR', 'LA_LEH'],
  ['HP_SML', 'LA_LEH'],
  // Northeast India links
  ['WB_SLG', 'AS_GHY'],
  ['AS_GHY', 'ML_SHL'],
  ['AS_GHY', 'AR_ITN'],
  ['AS_GHY', 'NL_KHM'],
  ['NL_KHM', 'MN_IMP'],
  ['MN_IMP', 'MZ_AZL'],
  ['ML_SHL', 'TR_AGT'],
  ['TR_AGT', 'MZ_AZL'],
  // Telangana internal corridors
  ['TG_KRM', 'TG_SDP'],
  ['TG_SDP', 'H'],
  ['TG_KRM', 'TG_JGT'],
  ['TG_JGT', 'TG_MNC'],
  ['TG_MNC', 'TG_ASF'],
  ['TG_KRM', 'TG_PDP'],
  ['TG_PDP', 'TG_BHP'],
  ['TG_BHP', 'TG_MLG'],
  ['TG_MLG', 'W'],
  ['TG_HNK', 'W'],
  ['TG_HNK', 'TG_JNG'],
  ['TG_JNG', 'TG_BHN'],
  ['TG_BHN', 'H'],
  ['K', 'TG_KTG'],
  ['TG_KTG', 'B'],
  ['K', 'TG_MHB'],
  ['TG_MHB', 'W'],
  ['H', 'TG_SGR'],
  ['H', 'TG_VKB'],
  ['H', 'TG_NLG'],
  ['TG_NLG', 'S'],
  ['TG_SHM', 'TG_NGK'],
  ['TG_MBN', 'TG_NRP'],
  ['TG_KRM', 'TG_SRC'],
  ['AP_VZM', 'AP_PVP'],
  ['AP_VSP', 'AP_PDR'],
  ['R', 'AP_AMP'],
  ['AP_AMP', 'AP_BMV'],
  ['AP_BMV', 'AP_MTP'],
  ['AP_MTP', 'V'],
];

async function tryOrsDistance(a, b, orsKey) {
  if (!orsKey) return null;
  try {
    const ctrl = new AbortController();
    const to = setTimeout(() => ctrl.abort(), 4000);
    const res = await fetch('https://api.openrouteservice.org/v2/directions/driving-hgv', {
      method: 'POST',
      headers: { Authorization: orsKey, 'Content-Type': 'application/json' },
      signal: ctrl.signal,
      body: JSON.stringify({
        coordinates: [
          [a.lng, a.lat],
          [b.lng, b.lat],
        ],
      }),
    });
    clearTimeout(to);
    if (!res.ok) return null;
    const json = await res.json();
    const distMeters = json?.routes?.[0]?.summary?.distance;
    if (typeof distMeters !== 'number' || distMeters <= 0) return null;
    return Math.max(1, Math.round(distMeters / 1000));
  } catch {
    return null;
  }
}

async function main() {
  const locData = JSON.parse(
    await fs.readFile(path.resolve('src/lib/domain/locations.generated.json'), 'utf8'),
  );
  const locations = locData.locations;
  const byId = Object.fromEntries(locations.map((l) => [l.id, l]));

  const edgeMap = new Map();
  const addEdge = (u, v) => {
    if (!byId[u] || !byId[v] || u === v) return;
    const key = edgeKey(u, v);
    if (!edgeMap.has(key)) {
      const [fromId, toId] = u < v ? [u, v] : [v, u];
      edgeMap.set(key, { id: key, fromId, toId });
    }
  };

  for (const [u, v] of ORIGINAL_EDGES) addEdge(u, v);
  for (const [u, v] of NH_CORRIDORS) addEdge(u, v);

  // k=3 nearest neighbours per node (max 450 km national, 200 km south)
  for (const a of locations) {
    const isSouth =
      a.state === 'Telangana' || a.state === 'Andhra Pradesh' || a.state === 'Karnataka';
    const maxKm = isSouth ? 200 : 450;
    const neighbors = locations
      .filter((b) => b.id !== a.id)
      .map((b) => ({ id: b.id, km: Math.round(haversineKm(a, b) * 1.28) }))
      .filter((n) => n.km <= maxKm)
      .sort((x, y) => x.km - y.km)
      .slice(0, 3);
    for (const n of neighbors) addEdge(a.id, n.id);
  }

  const orsKey = process.env.ORS_API_KEY;
  const edges = [];
  let orsCount = 0;

  for (const e of edgeMap.values()) {
    const a = byId[e.fromId];
    const b = byId[e.toId];
    let km = Math.max(1, Math.round(haversineKm(a, b) * 1.28));
    let distanceSource = 'estimated';

    if (orsKey && process.env.USE_ORS_SEED === '1') {
      const orsKm = await tryOrsDistance(a, b, orsKey);
      if (orsKm) {
        km = orsKm;
        distanceSource = 'openrouteservice';
        orsCount++;
      }
    }

    edges.push({
      id: e.id,
      fromId: e.fromId,
      toId: e.toId,
      km,
      distanceSource,
    });
  }

  edges.sort((a, b) => a.id.localeCompare(b.id));

  const out = {
    generatedAt: new Date().toISOString(),
    orsUsedCount: orsCount,
    totalSegments: edges.length,
    segments: edges,
  };

  const outPath = path.resolve('src/lib/domain/roads.generated.json');
  await fs.writeFile(outPath, JSON.stringify(out, null, 2));
  console.log(
    `Generated ${edges.length} road segments (${orsCount} via ORS, ${edges.length - orsCount} estimated) -> ${outPath}`,
  );
}

main();
