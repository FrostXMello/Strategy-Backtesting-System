import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import App from "../App";

describe("App smoke", () => {
  it("renders application title", () => {
    render(<App />);
    expect(screen.getByText("Advanced Trading Lab")).toBeInTheDocument();
  });
});
