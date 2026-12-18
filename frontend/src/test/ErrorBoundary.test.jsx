import { describe, it, expect, vi } from "vitest";
import { render, screen } from "./render.jsx";
import ErrorBoundary from "../components/ErrorBoundary";

function Boom() {
  throw new Error("kaboom");
}

describe("ErrorBoundary", () => {
  it("renders children when there is no error", () => {
    render(
      <ErrorBoundary>
        <p>hello world</p>
      </ErrorBoundary>,
    );
    expect(screen.getByText("hello world")).toBeInTheDocument();
  });

  it("renders fallback UI when a child throws", () => {
    // Suppress React's noisy error log for this test.
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    render(
      <ErrorBoundary>
        <Boom />
      </ErrorBoundary>,
    );
    expect(screen.getByRole("alert")).toBeInTheDocument();
    expect(screen.getByText(/Something went wrong/i)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /reload/i })).toBeInTheDocument();
    spy.mockRestore();
  });
  it("recovers on navigation without requiring a page reload", () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      const { rerender } = render(
        <ErrorBoundary compact label="Research" resetKey="curve">
          <Boom />
        </ErrorBoundary>,
      );
      expect(screen.getByRole("alert")).toHaveTextContent("Research");
      rerender(
        <ErrorBoundary compact label="Research" resetKey="perp">
          <p>Contract details</p>
        </ErrorBoundary>,
      );
      expect(screen.queryByRole("alert")).toBeNull();
      expect(screen.getByText("Contract details")).toBeVisible();
    } finally {
      spy.mockRestore();
    }
  });
});
