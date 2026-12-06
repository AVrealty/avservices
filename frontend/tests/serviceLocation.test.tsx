import { StrictMode, useState } from "react";
import { act, fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import L from "leaflet";
import { describe, expect, it, vi } from "vitest";
import LocationMap from "../src/components/customer/LocationMap";
import { LocationPicker } from "../src/components/customer/LocationPicker";
import { parseCoordinates } from "../src/utils/serviceLocation";
import type { ServiceLocation } from "../src/types/serviceRequest";

function Picker() {
  const [value, setValue] = useState<ServiceLocation | null>(null);
  return <LocationPicker value={value} onChange={setValue} />;
}

describe("property location selection", () => {
  it("rejects missing, non-numeric, non-finite, and out-of-range coordinates", () => {
    for (const [latitude, longitude] of [
      ["", "0"],
      ["0", " "],
      ["NaN", "0"],
      ["Infinity", "0"],
      ["91", "0"],
      ["0", "-181"],
    ]) {
      expect(parseCoordinates(latitude, longitude)).toBeNull();
    }
    expect(parseCoordinates("0", "0")).toEqual({ latitude: 0, longitude: 0 });
    expect(parseCoordinates("-90", "180")).toEqual({ latitude: -90, longitude: 180 });
  });

  it("selects a point when the real map is clicked and shows OpenStreetMap attribution", () => {
    const onChange = vi.fn();
    render(<LocationMap value={null} onChange={onChange} focus={null} />);
    expect(screen.getByRole("link", { name: "OpenStreetMap" })).toHaveAttribute(
      "href",
      "https://www.openstreetmap.org/copyright",
    );
    fireEvent.click(screen.getByRole("region", { name: "Property location map" }), {
      clientX: 0,
      clientY: 0,
    });
    expect(onChange).toHaveBeenCalledOnce();
    expect(onChange.mock.calls[0][0].latitude).toBeCloseTo(30.2, 1);
    expect(onChange.mock.calls[0][0].longitude).toBeCloseTo(-98, 1);
  });

  it("updates coordinates when a marker drag ends and cleans up in StrictMode", () => {
    const markerFactory = vi.spyOn(L, "marker");
    const mapFactory = vi.spyOn(L, "map");
    const onChange = vi.fn();
    const view = render(
      <StrictMode>
        <LocationMap
          value={{ latitude: 29.4241, longitude: -98.4936 }}
          onChange={onChange}
          focus={null}
        />
      </StrictMode>,
    );
    const marker = markerFactory.mock.results.at(-1)!.value as L.Marker;
    const map = mapFactory.mock.results.at(-1)!.value as L.Map;
    const remove = vi.spyOn(map, "remove");
    act(() => {
      marker.setLatLng([29.5, -98.5]);
      marker.fire("dragend");
    });
    expect(onChange).toHaveBeenCalledWith({ latitude: 29.5, longitude: -98.5 });
    view.unmount();
    expect(remove).toHaveBeenCalledOnce();
    marker.fire("dragend");
    expect(onChange).toHaveBeenCalledOnce();
  });

  it("applies manual coordinates, invalidates edited pins, and clears the selection", async () => {
    const user = userEvent.setup();
    render(<Picker />);
    await user.click(screen.getByText("Enter coordinates manually"));
    await user.click(screen.getByRole("button", { name: "Set location" }));
    expect(screen.getByRole("alert")).toHaveTextContent("Enter a latitude");
    fireEvent.change(screen.getByLabelText("Latitude"), { target: { value: "29.4241" } });
    fireEvent.change(screen.getByLabelText("Longitude"), { target: { value: "-98.4936" } });
    await user.click(screen.getByRole("button", { name: "Set location" }));
    expect(screen.getByText("29.424100, -98.493600")).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Latitude"), { target: { value: "29.5" } });
    expect(screen.queryByText("Location selected")).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Set location" }));
    await user.click(screen.getByRole("button", { name: "Clear pin" }));
    expect(screen.queryByText("Location selected")).not.toBeInTheDocument();
    expect(screen.getByLabelText("Latitude")).toHaveValue(null);
  });

  it("only requests device location on click and reports permission denial", async () => {
    const getCurrentPosition = vi.fn(
      (_success: PositionCallback, failure?: PositionErrorCallback | null) =>
        failure?.({ code: 1 } as GeolocationPositionError),
    );
    vi.stubGlobal("navigator", { ...navigator, geolocation: { getCurrentPosition } });
    render(<Picker />);
    expect(getCurrentPosition).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Use my location" }));
    expect(getCurrentPosition).toHaveBeenCalledOnce();
    expect(screen.getByRole("alert")).toHaveTextContent("Location access was denied");
    expect(screen.queryByText("Location selected")).not.toBeInTheDocument();
  });

  it("keeps a manual choice when an earlier device-location request finishes later", () => {
    let resolve: PositionCallback | undefined;
    const getCurrentPosition = vi.fn((success: PositionCallback) => {
      resolve = success;
    });
    vi.stubGlobal("navigator", { ...navigator, geolocation: { getCurrentPosition } });
    render(<Picker />);
    fireEvent.click(screen.getByRole("button", { name: "Use my location" }));
    fireEvent.click(screen.getByText("Enter coordinates manually"));
    fireEvent.change(screen.getByLabelText("Latitude"), { target: { value: "29.4241" } });
    fireEvent.change(screen.getByLabelText("Longitude"), { target: { value: "-98.4936" } });
    fireEvent.click(screen.getByRole("button", { name: "Set location" }));
    act(() =>
      resolve?.({ coords: { latitude: 31, longitude: -97, accuracy: 20 } } as GeolocationPosition),
    );
    expect(screen.getByText("29.424100, -98.493600")).toBeInTheDocument();
  });

  it("selects a device location and displays its reported accuracy", () => {
    const getCurrentPosition = vi.fn((success: PositionCallback) =>
      success({
        coords: { latitude: 30.5083, longitude: -97.6789, accuracy: 25 },
      } as GeolocationPosition),
    );
    vi.stubGlobal("navigator", { ...navigator, geolocation: { getCurrentPosition } });
    render(<Picker />);
    fireEvent.click(screen.getByRole("button", { name: "Use my location" }));
    expect(screen.getByText("30.508300, -97.678900")).toBeInTheDocument();
    expect(screen.getByText(/Device accuracy: about 25 metres/)).toBeInTheDocument();
  });
});
