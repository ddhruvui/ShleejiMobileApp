import React from "react";
import { Text } from "react-native";
import { render, screen, fireEvent } from "@testing-library/react-native";
import PageBoundary from "../components/PageBoundary";

let broken;
function Page({ name = "All time" }) {
  if (broken) throw new TypeError("Cannot read property 'length' of undefined");
  return <Text>{`${name} page`}</Text>;
}
const boundary = (resetKey, name) => (
  <PageBoundary resetKey={resetKey}>
    <Page name={name} />
  </PageBoundary>
);

describe("PageBoundary", () => {
  beforeEach(() => {
    broken = true;
    // React logs every caught error; here it is the point of the test
    jest.spyOn(console, "error").mockImplementation(() => {});
  });
  afterEach(() => console.error.mockRestore());

  it("draws its page when nothing is wrong", () => {
    broken = false;
    render(boundary("alltime-0"));
    expect(screen.getByText("All time page")).toBeTruthy();
  });

  it("says what went wrong instead of taking the app down, and tries again", () => {
    render(boundary("alltime-0"));
    expect(screen.getByText(/Cannot read property 'length' of undefined/)).toBeTruthy();
    expect(screen.getByText("The rest of the app still works.")).toBeTruthy();

    fireEvent.press(screen.getByRole("button", { name: "Retry" }));
    expect(screen.getByText("Failed to load")).toBeTruthy();

    broken = false;
    fireEvent.press(screen.getByRole("button", { name: "Retry" }));
    expect(screen.getByText("All time page")).toBeTruthy();
  });

  it("starts clean on another page", () => {
    const { rerender } = render(boundary("alltime-0"));
    expect(screen.getByText("Failed to load")).toBeTruthy();
    broken = false;
    rerender(boundary("alltime-0"));
    expect(screen.getByText("Failed to load")).toBeTruthy();
    rerender(boundary("coach-0", "Coach"));
    expect(screen.getByText("Coach page")).toBeTruthy();
  });
});
