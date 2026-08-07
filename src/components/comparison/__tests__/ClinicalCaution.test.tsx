import { render, screen } from "@testing-library/react";
import { describe, it, expect } from "vitest";
import { ClinicalCaution, MedicalDisclaimer } from "../ClinicalCaution";

const NTI_CAUTION =
  "This medication has a narrow therapeutic index: small differences in " +
  "absorption can affect how well it works. Talk to your pharmacist before changing.";

describe("ClinicalCaution", () => {
  it("renders the caution text", () => {
    render(<ClinicalCaution caution={NTI_CAUTION} />);
    expect(screen.getByText(/narrow therapeutic index/i)).toBeInTheDocument();
  });

  it("renders nothing when there is no caution", () => {
    const { container } = render(<ClinicalCaution caution={null} />);
    expect(container).toBeEmptyDOMElement();
  });

  it("is announced to assistive technology rather than being decorative", () => {
    render(<ClinicalCaution caution={NTI_CAUTION} />);
    expect(screen.getByRole("note")).toBeInTheDocument();
  });

  it("carries a visible heading so it is not mistaken for body copy", () => {
    render(<ClinicalCaution caution={NTI_CAUTION} />);
    expect(screen.getByRole("heading", { name: /before you switch/i })).toBeInTheDocument();
  });

  it("uses warning styling, not the neutral card treatment", () => {
    const { container } = render(<ClinicalCaution caution={NTI_CAUTION} />);
    expect(container.querySelector(".bg-amber-50, .border-amber-200")).toBeTruthy();
  });
});

describe("MedicalDisclaimer", () => {
  it("tells the reader this is not medical advice", () => {
    render(<MedicalDisclaimer />);
    expect(screen.getByText(/not medical advice/i)).toBeInTheDocument();
  });

  it("points at a professional", () => {
    render(<MedicalDisclaimer />);
    expect(screen.getByText(/pharmacist|doctor/i)).toBeInTheDocument();
  });

  it("never tells the reader a switch is safe", () => {
    const { container } = render(<MedicalDisclaimer />);
    expect((container.textContent ?? "").toLowerCase()).not.toContain("safe to switch");
  });
});
