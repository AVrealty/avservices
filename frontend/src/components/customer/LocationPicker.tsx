import { lazy, Suspense, useEffect, useRef, useState } from "react";
import { Icon } from "@/components/common/Icon";
import { mapCityCenters } from "@/config/map";
import type { ServiceLocation } from "@/types/serviceRequest";
import type { MapFocus } from "./LocationMap";
import { isValidServiceLocation, parseCoordinates } from "@/utils/serviceLocation";

const LocationMap = lazy(() => import("./LocationMap"));
const coordinateInput =
  "mt-2 min-h-11 w-full rounded border border-slate-300 bg-white px-3 py-2 text-base text-navy";

export function LocationPicker({
  value,
  onChange,
  error = "",
}: {
  value: ServiceLocation | null;
  onChange: (value: ServiceLocation | null) => void;
  error?: string;
}) {
  const [latitude, setLatitude] = useState(value?.latitude.toFixed(6) ?? "");
  const [longitude, setLongitude] = useState(value?.longitude.toFixed(6) ?? "");
  const [focus, setFocus] = useState<MapFocus | null>(null);
  const [coordinateError, setCoordinateError] = useState("");
  const [locationError, setLocationError] = useState("");
  const [locating, setLocating] = useState(false);
  const active = useRef(true);
  const locationAttempt = useRef(0);
  useEffect(() => {
    active.current = true;
    return () => {
      active.current = false;
      locationAttempt.current += 1;
    };
  }, []);

  function cancelDeviceLocation() {
    locationAttempt.current += 1;
    setLocating(false);
  }

  function select(point: ServiceLocation, zoom = false) {
    if (!isValidServiceLocation(point)) return;
    cancelDeviceLocation();
    setLatitude(point.latitude.toFixed(6));
    setLongitude(point.longitude.toFixed(6));
    setCoordinateError("");
    setLocationError("");
    onChange(point);
    if (zoom) setFocus({ ...point, zoom: 17 });
  }

  function locate() {
    if (!navigator.geolocation) {
      setLocationError(
        "Your browser cannot provide a location. Select a point on the map or enter coordinates.",
      );
      return;
    }
    const attempt = ++locationAttempt.current;
    setLocating(true);
    setLocationError("");
    navigator.geolocation.getCurrentPosition(
      (position) => {
        if (!active.current || attempt !== locationAttempt.current) return;
        setLocating(false);
        select(
          {
            latitude: position.coords.latitude,
            longitude: position.coords.longitude,
            accuracyMeters: position.coords.accuracy,
          },
          true,
        );
      },
      (failure) => {
        if (!active.current || attempt !== locationAttempt.current) return;
        setLocating(false);
        setLocationError(
          failure.code === 1
            ? "Location access was denied. Select a point on the map or enter coordinates instead."
            : "Your location could not be found. Try again, or select a point on the map.",
        );
      },
      { enableHighAccuracy: true, timeout: 15000, maximumAge: 0 },
    );
  }

  return (
    <div
      role="group"
      aria-labelledby="request-location-label"
      aria-describedby={
        error ? "request-location-help request-location-error" : "request-location-help"
      }
      aria-invalid={Boolean(error)}
      className="space-y-4"
    >
      <div>
        <h3 id="request-location-label" className="text-base font-medium">
          Pin your service location <span className="text-brand">*</span>
        </h3>
        <p id="request-location-help" className="mt-2 text-sm">
          Zoom in and tap or click the property. Drag the pin to refine the location. Keep the
          street address above for access and unit details.
        </p>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        {mapCityCenters.map((city) => (
          <button
            key={city.name}
            type="button"
            className="min-h-10 rounded border border-line bg-white px-3 py-2 text-sm hover:border-slate-400 hover:bg-slate-50"
            aria-label={`Center map on ${city.name}`}
            onClick={() => {
              cancelDeviceLocation();
              setFocus({ latitude: city.latitude, longitude: city.longitude, zoom: 12 });
            }}
          >
            {city.name}
          </button>
        ))}
        <button
          type="button"
          disabled={locating}
          onClick={locate}
          className="inline-flex min-h-10 items-center gap-2 rounded border border-slate-300 px-3 py-2 text-sm font-medium hover:bg-slate-50 disabled:cursor-wait disabled:opacity-60"
        >
          <Icon name="pin" className="size-4 text-brand" />
          {locating ? "Finding location…" : "Use my location"}
        </button>
      </div>
      <Suspense
        fallback={
          <div
            role="status"
            className="grid h-80 place-items-center rounded-md border border-line bg-paper text-sm text-muted sm:h-96"
          >
            Loading map…
          </div>
        }
      >
        <LocationMap value={value} onChange={(point) => select(point)} focus={focus} />
      </Suspense>
      {locationError && (
        <p role="alert" className="text-sm text-amber-900">
          {locationError}
        </p>
      )}
      {value && (
        <div className="flex flex-wrap items-start justify-between gap-3 rounded bg-paper px-4 py-3">
          <div>
            <p className="text-sm font-medium text-navy">Location selected</p>
            <p className="mt-1 font-mono text-xs">
              {value.latitude.toFixed(6)}, {value.longitude.toFixed(6)}
            </p>
            {typeof value.accuracyMeters === "number" && (
              <p className="mt-1 text-xs">
                Device accuracy: about {Math.round(value.accuracyMeters)} metres. Adjust the pin if
                needed.
              </p>
            )}
          </div>
          <button
            type="button"
            className="min-h-9 text-sm font-medium text-brand hover:underline"
            onClick={() => {
              cancelDeviceLocation();
              onChange(null);
              setLatitude("");
              setLongitude("");
            }}
          >
            Clear pin
          </button>
        </div>
      )}
      <details className="rounded border border-line p-4">
        <summary className="text-sm font-medium">Enter coordinates manually</summary>
        <div className="mt-4 grid gap-4 sm:grid-cols-2">
          <label htmlFor="request-latitude" className="text-sm">
            Latitude
            <input
              id="request-latitude"
              type="number"
              step="any"
              min="-90"
              max="90"
              inputMode="decimal"
              value={latitude}
              placeholder="29.424100"
              className={coordinateInput}
              onChange={(event) => {
                cancelDeviceLocation();
                setLatitude(event.target.value);
                setCoordinateError("");
                onChange(null);
              }}
            />
          </label>
          <label htmlFor="request-longitude" className="text-sm">
            Longitude
            <input
              id="request-longitude"
              type="number"
              step="any"
              min="-180"
              max="180"
              inputMode="decimal"
              value={longitude}
              placeholder="-98.493600"
              className={coordinateInput}
              onChange={(event) => {
                cancelDeviceLocation();
                setLongitude(event.target.value);
                setCoordinateError("");
                onChange(null);
              }}
            />
          </label>
        </div>
        <button
          type="button"
          className="mt-4 min-h-10 rounded border border-slate-300 px-4 py-2 text-sm font-medium hover:bg-slate-50"
          onClick={() => {
            const point = parseCoordinates(latitude, longitude);
            if (!point) {
              setCoordinateError(
                "Enter a latitude from −90 to 90 and a longitude from −180 to 180.",
              );
              return;
            }
            select(point, true);
          }}
        >
          Set location
        </button>
        {coordinateError && (
          <p role="alert" className="mt-3 text-sm text-red-700">
            {coordinateError}
          </p>
        )}
      </details>
      {error && (
        <p id="request-location-error" role="alert" className="text-sm text-red-700">
          {error}
        </p>
      )}
    </div>
  );
}
