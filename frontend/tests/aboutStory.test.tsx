import { act, fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { AboutStory } from "../src/components/public/AboutStory";

const chapters = Array.from({ length: 3 }, (_, index) => ({
  label: `Chapter ${index + 1}`,
  title: `Story ${index + 1}`,
  paragraphs: ["Our story."],
  image: "/home.jpg",
  alt: "A home",
  caption: `Chapter ${index + 1}`,
}));

describe("About story scroll behavior", () => {
  let positions: number[];
  let desktopMotion: boolean;
  let height: number;
  let scheduled: FrameRequestCallback | undefined;

  beforeEach(() => {
    positions = [200, 800, 1400];
    desktopMotion = true;
    height = 420;
    vi.stubGlobal("innerHeight", 768);
    vi.stubGlobal(
      "matchMedia",
      vi.fn(() => ({
        matches: desktopMotion,
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
      })),
    );
    vi.stubGlobal(
      "requestAnimationFrame",
      vi.fn((callback: FrameRequestCallback) => {
        scheduled = callback;
        return 1;
      }),
    );
    vi.stubGlobal("cancelAnimationFrame", vi.fn());
    vi.spyOn(HTMLElement.prototype, "offsetHeight", "get").mockImplementation(() => height);
    vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(function (
      this: Element,
    ) {
      const index = Number(this.id.replace("about-chapter-", "")) - 1;
      return { top: positions[index] ?? 0 } as DOMRect;
    });
  });

  function openStory() {
    render(
      <MemoryRouter>
        <AboutStory chapters={chapters} />
      </MemoryRouter>,
    );
  }

  function scroll() {
    act(() => {
      fireEvent.scroll(window);
      scheduled?.(0);
    });
  }

  it("stacks on a 768px desktop viewport, scales covered cards, and updates progress", () => {
    openStory();
    const cards = screen.getAllByRole("article");
    expect(cards[0]).toHaveClass("sticky");
    expect(screen.getByRole("link", { name: /Where we began/ })).toHaveAttribute(
      "aria-current",
      "step",
    );
    positions = [-400, 204, 800];
    scroll();
    expect(Number(cards[0].style.transform.match(/[\d.]+/)?.[0])).toBeLessThan(1);
    expect(screen.getByRole("link", { name: /Beyond the keys/ })).toHaveAttribute(
      "aria-current",
      "step",
    );
    positions = [-1000, -400, 216];
    scroll();
    expect(screen.getByRole("link", { name: /03.*AV Services/ })).toHaveAttribute(
      "aria-current",
      "step",
    );
    positions = [200, 800, 1400];
    scroll();
    expect(cards[0]).toHaveStyle({ transform: "scale(1)" });
    expect(screen.getByRole("link", { name: /Where we began/ })).toHaveAttribute(
      "aria-current",
      "step",
    );
    expect(cards[1].querySelector("figure")).toHaveClass("lg:order-2");
  });

  it("keeps progress tracking without animation on mobile or reduced motion", () => {
    desktopMotion = false;
    openStory();
    positions = [-400, 100, 900];
    scroll();
    expect(screen.getByRole("link", { name: /Beyond the keys/ })).toHaveAttribute(
      "aria-current",
      "step",
    );
    for (const card of screen.getAllByRole("article")) {
      expect(card).not.toHaveClass("sticky");
      expect(card.style.transform).toBe("");
    }
  });

  it("moves the chapter bar upward as soon as the final card reaches the top and restores it scrolling back", () => {
    openStory();
    const navigation = screen.getByRole("navigation", { name: "Our story chapters" });
    positions = [-1000, -400, 230];
    scroll();
    expect(navigation).toHaveStyle({ transform: "translateY(0px)" });
    positions = [-1014, -414, 216];
    scroll();
    expect(navigation).toHaveStyle({ transform: "translateY(0px)" });
    positions = [-1134, -534, 96];
    scroll();
    expect(navigation).toHaveStyle({ transform: "translateY(-120px)" });
    expect(screen.getByRole("link", { name: /03.*AV Services/ })).toHaveAttribute(
      "aria-current",
      "step",
    );
    positions = [-1000, -400, 230];
    scroll();
    expect(navigation).toHaveStyle({ transform: "translateY(0px)" });
  });

  it("releases the stack when resized cards no longer fit the viewport", () => {
    openStory();
    height = 650;
    act(() => {
      fireEvent.resize(window);
      scheduled?.(0);
    });
    for (const card of screen.getAllByRole("article")) {
      expect(card).not.toHaveClass("sticky");
      expect(card.style.transform).toBe("");
    }
    expect(screen.getByRole("navigation", { name: "Our story chapters" }).style.transform).toBe("");
  });
});
