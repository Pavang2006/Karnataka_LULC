import { AdminUnit } from '../types/gis';
import {
  buildClippedVoronoiPolygons,
  computePolygonBounds,
  Point2D,
} from '../utils/gisLogic';

/**
 * Authentic schematic outline of Karnataka State, India ([lon, lat]).
 * Used as the default preview AOI polygon until official FAO GAUL 2025 or
 * KGIS GeoJSON boundaries are uploaded via the Data Connector.
 */
export const KARNATAKA_OUTLINE_LON_LAT: Point2D[] = [
  [74.12, 14.84], // Karwar coast
  [74.24, 15.32], // Uttara Kannada / Goa border
  [74.18, 15.86], // Khanapur / Belagavi west
  [74.36, 16.38], // Belagavi NW
  [74.75, 16.82], // Athani / Chikodi
  [75.42, 17.28], // Vijayapura NW
  [76.12, 17.56], // Kalaburagi west
  [76.78, 17.98], // Bidar NW
  [77.38, 18.42], // Aurad / Bidar North
  [77.66, 18.08], // Bidar East
  [77.58, 17.52], // Kalaburagi East
  [77.45, 16.92], // Yadgir East
  [77.56, 16.34], // Raichur East
  [77.26, 15.84], // Raichur SE
  [77.14, 15.22], // Ballari East
  [76.82, 14.78], // Chitradurga NE
  [77.12, 14.28], // Pavagada / Tumakuru NE
  [77.58, 13.94], // Chikkaballapura North
  [78.22, 13.56], // Kolar NE
  [78.54, 13.14], // Mulbagal / Kolar East
  [78.24, 12.82], // Kolar South
  [77.82, 12.76], // Bengaluru Urban SE
  [77.62, 12.36], // Ramanagara / Kollegal NE
  [77.48, 11.88], // Chamarajanagara SE
  [76.96, 11.62], // Bandipur / Chamarajanagara South
  [76.34, 11.78], // Heggadadevankote / Mysuru South
  [75.86, 12.02], // Kodagu South
  [75.48, 12.38], // Sullia / Dakshina Kannada SE
  [74.92, 12.78], // Mangaluru South coast
  [74.78, 13.34], // Udupi coast
  [74.62, 13.86], // Kundapura / Baindur coast
  [74.42, 14.34], // Kumta / Honnavar coast
];

export const KARNATAKA_CENTER: [number, number] = [15.0, 76.2];
export const KARNATAKA_BOUNDS: [[number, number], [number, number]] = [
  [11.55, 74.05],
  [18.48, 78.6],
];

interface DistrictSeed {
  id: string;
  name: string;
  division: 'Bengaluru' | 'Belagavi' | 'Kalaburagi' | 'Mysuru';
  lat: number;
  lon: number;
  taluks: { name: string; lat: number; lon: number }[];
}

/**
 * All 31 official districts of Karnataka with authentic centroid coordinates
 * and representative major taluks for navigation, search, and schematic vector layers.
 */
const DISTRICT_SEEDS: DistrictSeed[] = [
  {
    id: 'dist-bagalkote',
    name: 'Bagalkote',
    division: 'Belagavi',
    lat: 16.185,
    lon: 75.696,
    taluks: [
      { name: 'Bagalkote', lat: 16.185, lon: 75.696 },
      { name: 'Badami', lat: 15.915, lon: 75.676 },
      { name: 'Jamkhandi', lat: 16.504, lon: 75.291 },
    ],
  },
  {
    id: 'dist-ballari',
    name: 'Ballari',
    division: 'Kalaburagi',
    lat: 15.139,
    lon: 76.921,
    taluks: [
      { name: 'Ballari', lat: 15.139, lon: 76.921 },
      { name: 'Sanduru', lat: 15.087, lon: 76.544 },
      { name: 'Siruguppa', lat: 15.635, lon: 76.898 },
    ],
  },
  {
    id: 'dist-belagavi',
    name: 'Belagavi',
    division: 'Belagavi',
    lat: 15.85,
    lon: 74.5,
    taluks: [
      { name: 'Belagavi', lat: 15.85, lon: 74.5 },
      { name: 'Gokak', lat: 16.169, lon: 74.823 },
      { name: 'Chikkodi', lat: 16.43, lon: 74.585 },
      { name: 'Khanapur', lat: 15.635, lon: 74.508 },
    ],
  },
  {
    id: 'dist-bengaluru-rural',
    name: 'Bengaluru Rural',
    division: 'Bengaluru',
    lat: 13.285,
    lon: 77.69,
    taluks: [
      { name: 'Devanahalli', lat: 13.247, lon: 77.713 },
      { name: 'Doddaballapura', lat: 13.293, lon: 77.539 },
      { name: 'Hosakote', lat: 13.071, lon: 77.798 },
      { name: 'Nelamangala', lat: 13.099, lon: 77.394 },
    ],
  },
  {
    id: 'dist-bengaluru-urban',
    name: 'Bengaluru Urban',
    division: 'Bengaluru',
    lat: 12.972,
    lon: 77.595,
    taluks: [
      { name: 'Bengaluru North', lat: 13.045, lon: 77.575 },
      { name: 'Bengaluru South', lat: 12.895, lon: 77.58 },
      { name: 'Anekal', lat: 12.711, lon: 77.695 },
      { name: 'Yelahanka', lat: 13.101, lon: 77.596 },
    ],
  },
  {
    id: 'dist-bidar',
    name: 'Bidar',
    division: 'Kalaburagi',
    lat: 17.913,
    lon: 77.52,
    taluks: [
      { name: 'Bidar', lat: 17.913, lon: 77.52 },
      { name: 'Aurad', lat: 18.248, lon: 77.424 },
      { name: 'Basavakalyan', lat: 17.874, lon: 76.948 },
    ],
  },
  {
    id: 'dist-chamarajanagara',
    name: 'Chamarajanagara',
    division: 'Mysuru',
    lat: 11.926,
    lon: 76.94,
    taluks: [
      { name: 'Chamarajanagara', lat: 11.926, lon: 76.94 },
      { name: 'Gundlupete', lat: 11.807, lon: 76.692 },
      { name: 'Kollegala', lat: 12.155, lon: 77.11 },
    ],
  },
  {
    id: 'dist-chikkaballapura',
    name: 'Chikkaballapura',
    division: 'Bengaluru',
    lat: 13.435,
    lon: 77.731,
    taluks: [
      { name: 'Chikkaballapura', lat: 13.435, lon: 77.731 },
      { name: 'Chintamani', lat: 13.401, lon: 78.055 },
      { name: 'Gauribidanur', lat: 13.611, lon: 77.517 },
    ],
  },
  {
    id: 'dist-chikkamagaluru',
    name: 'Chikkamagaluru',
    division: 'Mysuru',
    lat: 13.316,
    lon: 75.772,
    taluks: [
      { name: 'Chikkamagaluru', lat: 13.316, lon: 75.772 },
      { name: 'Mudigere', lat: 13.136, lon: 75.64 },
      { name: 'Sringeri', lat: 13.418, lon: 75.254 },
      { name: 'Kadur', lat: 13.553, lon: 76.012 },
    ],
  },
  {
    id: 'dist-chitradurga',
    name: 'Chitradurga',
    division: 'Bengaluru',
    lat: 14.225,
    lon: 76.398,
    taluks: [
      { name: 'Chitradurga', lat: 14.225, lon: 76.398 },
      { name: 'Challakere', lat: 14.316, lon: 76.652 },
      { name: 'Hiriyur', lat: 13.944, lon: 76.617 },
    ],
  },
  {
    id: 'dist-dakshina-kannada',
    name: 'Dakshina Kannada',
    division: 'Mysuru',
    lat: 12.87,
    lon: 75.04,
    taluks: [
      { name: 'Mangaluru', lat: 12.914, lon: 74.856 },
      { name: 'Puttur', lat: 12.76, lon: 75.202 },
      { name: 'Bantwal', lat: 12.891, lon: 75.035 },
      { name: 'Sullia', lat: 12.564, lon: 75.388 },
    ],
  },
  {
    id: 'dist-davanagere',
    name: 'Davanagere',
    division: 'Bengaluru',
    lat: 14.464,
    lon: 75.922,
    taluks: [
      { name: 'Davanagere', lat: 14.464, lon: 75.922 },
      { name: 'Harihara', lat: 14.513, lon: 75.807 },
      { name: 'Channagiri', lat: 14.027, lon: 75.927 },
    ],
  },
  {
    id: 'dist-dharwad',
    name: 'Dharwad',
    division: 'Belagavi',
    lat: 15.459,
    lon: 75.008,
    taluks: [
      { name: 'Dharwad', lat: 15.459, lon: 75.008 },
      { name: 'Hubballi', lat: 15.365, lon: 75.124 },
      { name: 'Kalghatgi', lat: 15.184, lon: 74.972 },
    ],
  },
  {
    id: 'dist-gadag',
    name: 'Gadag',
    division: 'Belagavi',
    lat: 15.432,
    lon: 75.63,
    taluks: [
      { name: 'Gadag', lat: 15.432, lon: 75.63 },
      { name: 'Ron', lat: 15.699, lon: 75.734 },
      { name: 'Shirahatti', lat: 15.232, lon: 75.58 },
    ],
  },
  {
    id: 'dist-hassan',
    name: 'Hassan',
    division: 'Mysuru',
    lat: 13.007,
    lon: 76.099,
    taluks: [
      { name: 'Hassan', lat: 13.007, lon: 76.099 },
      { name: 'Sakaleshapura', lat: 12.944, lon: 75.787 },
      { name: 'Beluru', lat: 13.165, lon: 75.865 },
      { name: 'Arasikere', lat: 13.314, lon: 76.256 },
    ],
  },
  {
    id: 'dist-haveri',
    name: 'Haveri',
    division: 'Belagavi',
    lat: 14.795,
    lon: 75.399,
    taluks: [
      { name: 'Haveri', lat: 14.795, lon: 75.399 },
      { name: 'Ranebennuru', lat: 14.623, lon: 75.622 },
      { name: 'Byadgi', lat: 14.677, lon: 75.488 },
    ],
  },
  {
    id: 'dist-kalaburagi',
    name: 'Kalaburagi',
    division: 'Kalaburagi',
    lat: 17.329,
    lon: 76.834,
    taluks: [
      { name: 'Kalaburagi', lat: 17.329, lon: 76.834 },
      { name: 'Sedam', lat: 17.179, lon: 77.287 },
      { name: 'Aland', lat: 17.565, lon: 76.569 },
    ],
  },
  {
    id: 'dist-kodagu',
    name: 'Kodagu',
    division: 'Mysuru',
    lat: 12.424,
    lon: 75.738,
    taluks: [
      { name: 'Madikeri', lat: 12.424, lon: 75.738 },
      { name: 'Virajpet', lat: 12.195, lon: 75.804 },
      { name: 'Somwarpet', lat: 12.596, lon: 75.851 },
    ],
  },
  {
    id: 'dist-kolar',
    name: 'Kolar',
    division: 'Bengaluru',
    lat: 13.136,
    lon: 78.129,
    taluks: [
      { name: 'Kolar', lat: 13.136, lon: 78.129 },
      { name: 'Mulbagal', lat: 13.164, lon: 78.395 },
      { name: 'Bangarapet', lat: 12.991, lon: 78.177 },
    ],
  },
  {
    id: 'dist-koppal',
    name: 'Koppal',
    division: 'Kalaburagi',
    lat: 15.35,
    lon: 76.155,
    taluks: [
      { name: 'Koppal', lat: 15.35, lon: 76.155 },
      { name: 'Gangavathi', lat: 15.432, lon: 76.528 },
      { name: 'Kushtagi', lat: 15.756, lon: 76.195 },
    ],
  },
  {
    id: 'dist-mandya',
    name: 'Mandya',
    division: 'Mysuru',
    lat: 12.522,
    lon: 76.895,
    taluks: [
      { name: 'Mandya', lat: 12.522, lon: 76.895 },
      { name: 'Madduru', lat: 12.584, lon: 77.044 },
      { name: 'Srirangapatna', lat: 12.423, lon: 76.694 },
    ],
  },
  {
    id: 'dist-mysuru',
    name: 'Mysuru',
    division: 'Mysuru',
    lat: 12.296,
    lon: 76.639,
    taluks: [
      { name: 'Mysuru', lat: 12.296, lon: 76.639 },
      { name: 'Nanjanagudu', lat: 12.12, lon: 76.68 },
      { name: 'Hunsur', lat: 12.307, lon: 76.286 },
      { name: 'Heggadadevankote', lat: 12.088, lon: 76.327 },
    ],
  },
  {
    id: 'dist-raichur',
    name: 'Raichur',
    division: 'Kalaburagi',
    lat: 16.208,
    lon: 77.346,
    taluks: [
      { name: 'Raichur', lat: 16.208, lon: 77.346 },
      { name: 'Sindhanuru', lat: 15.774, lon: 76.757 },
      { name: 'Lingasuguru', lat: 16.157, lon: 76.521 },
    ],
  },
  {
    id: 'dist-ramanagara',
    name: 'Ramanagara',
    division: 'Bengaluru',
    lat: 12.715,
    lon: 77.281,
    taluks: [
      { name: 'Ramanagara', lat: 12.715, lon: 77.281 },
      { name: 'Kanakapura', lat: 12.546, lon: 77.42 },
      { name: 'Channapatna', lat: 12.652, lon: 77.207 },
    ],
  },
  {
    id: 'dist-shivamogga',
    name: 'Shivamogga',
    division: 'Bengaluru',
    lat: 13.929,
    lon: 75.568,
    taluks: [
      { name: 'Shivamogga', lat: 13.929, lon: 75.568 },
      { name: 'Sagara', lat: 14.167, lon: 75.03 },
      { name: 'Thirthahalli', lat: 13.688, lon: 75.245 },
      { name: 'Bhadravathi', lat: 13.848, lon: 75.705 },
    ],
  },
  {
    id: 'dist-tumakuru',
    name: 'Tumakuru',
    division: 'Bengaluru',
    lat: 13.341,
    lon: 77.101,
    taluks: [
      { name: 'Tumakuru', lat: 13.341, lon: 77.101 },
      { name: 'Tiptur', lat: 13.262, lon: 76.477 },
      { name: 'Sira', lat: 13.741, lon: 76.904 },
      { name: 'Pavagada', lat: 14.101, lon: 77.28 },
    ],
  },
  {
    id: 'dist-udupi',
    name: 'Udupi',
    division: 'Mysuru',
    lat: 13.341,
    lon: 74.742,
    taluks: [
      { name: 'Udupi', lat: 13.341, lon: 74.742 },
      { name: 'Kundapura', lat: 13.628, lon: 74.692 },
      { name: 'Karkala', lat: 13.215, lon: 74.996 },
    ],
  },
  {
    id: 'dist-uttara-kannada',
    name: 'Uttara Kannada',
    division: 'Belagavi',
    lat: 14.793,
    lon: 74.687,
    taluks: [
      { name: 'Karwar', lat: 14.813, lon: 74.129 },
      { name: 'Sirsi', lat: 14.619, lon: 74.835 },
      { name: 'Dandeli', lat: 15.252, lon: 74.617 },
      { name: 'Kumta', lat: 14.428, lon: 74.419 },
    ],
  },
  {
    id: 'dist-vijayanagara',
    name: 'Vijayanagara',
    division: 'Kalaburagi',
    lat: 15.269,
    lon: 76.387,
    taluks: [
      { name: 'Hosapete', lat: 15.269, lon: 76.387 },
      { name: 'Kudligi', lat: 14.904, lon: 76.386 },
      { name: 'Harapanahalli', lat: 14.787, lon: 75.986 },
    ],
  },
  {
    id: 'dist-vijayapura',
    name: 'Vijayapura',
    division: 'Belagavi',
    lat: 16.83,
    lon: 75.71,
    taluks: [
      { name: 'Vijayapura', lat: 16.83, lon: 75.71 },
      { name: 'Indi', lat: 17.172, lon: 75.963 },
      { name: 'Sindagi', lat: 16.917, lon: 76.236 },
    ],
  },
  {
    id: 'dist-yadgir',
    name: 'Yadgir',
    division: 'Kalaburagi',
    lat: 16.77,
    lon: 77.137,
    taluks: [
      { name: 'Yadgir', lat: 16.77, lon: 77.137 },
      { name: 'Shahapur', lat: 16.696, lon: 76.843 },
      { name: 'Shorapur', lat: 16.521, lon: 76.757 },
    ],
  },
];

// Build seamless schematic district Voronoi polygons strictly clipped inside Karnataka's state boundary
const districtPolygons = buildClippedVoronoiPolygons(
  KARNATAKA_OUTLINE_LON_LAT,
  DISTRICT_SEEDS.map((d) => ({ id: d.id, lon: d.lon, lat: d.lat })),
);

export const KARNATAKA_DISTRICTS: AdminUnit[] = DISTRICT_SEEDS.map((seed) => {
  const polygon = districtPolygons[seed.id] ?? [];
  const center: [number, number] = [seed.lat, seed.lon];
  return {
    id: seed.id,
    name: seed.name,
    level: 'district',
    division: seed.division,
    center,
    bounds: computePolygonBounds(polygon, center),
    polygon,
  };
});

// Build seamless schematic taluk polygons clipped strictly inside each parent district polygon
export const KARNATAKA_TALUKS: AdminUnit[] = DISTRICT_SEEDS.flatMap((seed) => {
  const parentPoly = districtPolygons[seed.id] ?? [];
  if (parentPoly.length < 3) return [];

  const talukSites = seed.taluks.map((t, idx) => ({
    id: `taluk-${seed.id.replace('dist-', '')}-${idx}`,
    lon: t.lon,
    lat: t.lat,
    name: t.name,
  }));

  const talukPolys = buildClippedVoronoiPolygons(parentPoly, talukSites);

  return talukSites.map((t) => {
    const polygon = talukPolys[t.id] ?? parentPoly;
    const center: [number, number] = [t.lat, t.lon];
    return {
      id: t.id,
      name: t.name,
      level: 'taluk',
      parentDistrict: seed.name,
      division: seed.division,
      center,
      bounds: computePolygonBounds(polygon, center),
      polygon,
    };
  });
});

export function toLeafletPositions(ring: Point2D[]): [number, number][] {
  return ring.map(([lon, lat]) => [lat, lon]);
}
