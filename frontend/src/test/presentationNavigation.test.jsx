import { act, renderHook } from "@testing-library/react";
import { MemoryRouter, useNavigate } from "react-router-dom";
import { expect, it, vi } from "vitest";
import { useWorkspaceUrl } from "../workspace/state/useWorkspaceUrl.js";

it("discards a slide that finishes loading after exit but still lets Back revisit it", async () => {
  const apply = vi.fn();
  const { result, rerender, unmount } = renderHook(({ sites, slideId }) => {
    const navigate = useNavigate();
    useWorkspaceUrl({
      active: true, ready: { sites, places: true }, view: { mode: "mine" }, slideId, onNavigate: apply,
    });
    return navigate;
  }, {
    initialProps: { sites: false, slideId: "slide-1" },
    wrapper: ({ children }) => <MemoryRouter initialEntries={["/workspace?mode=mine"]}>{children}</MemoryRouter>,
  });
  apply.mockClear();
  await act(() => result.current("/workspace?mode=investigate&site=sylhet-haor-floods", {
    state: { presentationSlide: "slide-1" },
  }));
  expect(apply).not.toHaveBeenCalled();
  rerender({ sites: false, slideId: undefined });
  rerender({ sites: true, slideId: undefined });
  expect(apply).not.toHaveBeenCalled();

  await act(() => result.current(-1));
  expect(apply).toHaveBeenCalledWith(expect.objectContaining({ site: "sylhet-haor-floods" }), expect.objectContaining({ pop: true }));
  unmount();
});
