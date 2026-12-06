// Public tile URL only; never put a private API key in a VITE_ variable.
export const mapConfig = {
  tileUrl: import.meta.env.VITE_OSM_TILE_URL || "https://tile.openstreetmap.org/{z}/{x}/{y}.png",
  attribution:
    '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">OpenStreetMap</a> contributors',
  defaultCenter: { latitude: 30.2, longitude: -98 },
  defaultZoom: 7,
  maxZoom: 19,
};

// Approximate city centers are navigation shortcuts, not selected property pins.
export const mapCityCenters = [
  { name: "San Antonio", latitude: 29.4241, longitude: -98.4936 },
  { name: "Round Rock", latitude: 30.5083, longitude: -97.6789 },
  { name: "Killeen", latitude: 31.1171, longitude: -97.7278 },
];
