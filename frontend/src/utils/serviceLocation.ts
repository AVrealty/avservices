import type { ServiceLocation } from "@/types/serviceRequest";

export function isValidServiceLocation(value: ServiceLocation | null): value is ServiceLocation {
  return (
    value !== null &&
    Number.isFinite(value.latitude) &&
    Number.isFinite(value.longitude) &&
    value.latitude >= -90 &&
    value.latitude <= 90 &&
    value.longitude >= -180 &&
    value.longitude <= 180
  );
}

export function parseCoordinates(latitude: string, longitude: string): ServiceLocation | null {
  if (!latitude.trim() || !longitude.trim()) return null;
  const value = { latitude: Number(latitude), longitude: Number(longitude) };
  return isValidServiceLocation(value) ? value : null;
}
