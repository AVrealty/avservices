import { useEffect, useRef, useState } from "react";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import { mapConfig } from "@/config/map";
import type { ServiceLocation } from "@/types/serviceRequest";

export interface MapFocus {
  latitude: number;
  longitude: number;
  zoom: number;
}

export default function LocationMap({
  value,
  onChange,
  focus,
}: {
  value: ServiceLocation | null;
  onChange: (value: ServiceLocation) => void;
  focus: MapFocus | null;
}) {
  const element = useRef<HTMLDivElement>(null);
  const map = useRef<L.Map | null>(null);
  const marker = useRef<L.Marker | null>(null);
  const initialValue = useRef(value);
  const onSelect = useRef(onChange);
  const [warning, setWarning] = useState("");

  useEffect(() => {
    onSelect.current = onChange;
  }, [onChange]);

  useEffect(() => {
    if (!element.current) return;
    const center = initialValue.current ?? mapConfig.defaultCenter;
    const instance = L.map(element.current, {
      scrollWheelZoom: false,
      maxZoom: mapConfig.maxZoom,
    }).setView(
      [center.latitude, center.longitude],
      initialValue.current ? 17 : mapConfig.defaultZoom,
    );
    map.current = instance;
    const tiles = L.tileLayer(mapConfig.tileUrl, {
      attribution: mapConfig.attribution,
      maxZoom: mapConfig.maxZoom,
      updateWhenIdle: true,
      keepBuffer: 1,
    }).addTo(instance);
    tiles.on("tileerror", () =>
      setWarning(
        "Map tiles could not load. Check your connection, or enter the coordinates below.",
      ),
    );
    tiles.on("tileload", () => setWarning(""));
    instance.on("click", (event: L.LeafletMouseEvent) => {
      const point = instance.wrapLatLng(event.latlng);
      onSelect.current({ latitude: point.lat, longitude: point.lng });
    });
    const observer =
      typeof ResizeObserver === "undefined"
        ? null
        : new ResizeObserver(() => instance.invalidateSize());
    observer?.observe(element.current);
    return () => {
      observer?.disconnect();
      marker.current?.off();
      tiles.off();
      instance.off();
      instance.remove();
      marker.current = null;
      map.current = null;
    };
  }, []);

  useEffect(() => {
    const instance = map.current;
    if (!instance) return;
    if (!value) {
      marker.current?.off();
      marker.current?.remove();
      marker.current = null;
      return;
    }
    const coordinates: L.LatLngTuple = [value.latitude, value.longitude];
    if (marker.current) marker.current.setLatLng(coordinates);
    else {
      const pin = L.marker(coordinates, {
        draggable: true,
        keyboard: true,
        title: "Selected service location. Drag to adjust, or use the coordinate fields below.",
        icon: L.divIcon({
          className: "",
          html: '<svg width="32" height="42" viewBox="0 0 32 42" xmlns="http://www.w3.org/2000/svg"><path d="M16 41S1 25 1 16a15 15 0 0 1 30 0c0 9-15 25-15 25Z" fill="#c92636" stroke="white" stroke-width="2"/><circle cx="16" cy="16" r="5" fill="white"/></svg>',
          iconSize: [32, 42],
          iconAnchor: [16, 42],
        }),
      }).addTo(instance);
      pin.on("dragend", () => {
        const point = instance.wrapLatLng(pin.getLatLng());
        onSelect.current({ latitude: point.lat, longitude: point.lng });
      });
      pin.getElement()?.setAttribute("aria-label", "Selected service location");
      marker.current = pin;
    }
  }, [value]);

  useEffect(() => {
    if (focus) map.current?.setView([focus.latitude, focus.longitude], focus.zoom);
  }, [focus]);

  return (
    <div>
      <div
        ref={element}
        role="region"
        aria-label="Property location map"
        className="relative isolate z-0 h-80 w-full overflow-hidden rounded-md border border-slate-300 sm:h-96"
      />
      {warning && (
        <p role="status" className="mt-2 text-sm text-amber-900">
          {warning}
        </p>
      )}
    </div>
  );
}
