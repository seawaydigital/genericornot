import { render, screen, fireEvent } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, it, expect, vi, beforeEach } from "vitest";

vi.mock("next-auth/react", () => ({
  useSession: vi.fn(() => ({ data: null, status: "unauthenticated" })),
  signIn: vi.fn(),
  signOut: vi.fn(),
}));

const mockUsePathname = vi.fn(() => "/");

vi.mock("next/navigation", () => ({
  useRouter: vi.fn(() => ({ push: vi.fn() })),
  usePathname: () => mockUsePathname(),
}));

vi.mock("next/link", () => ({
  default: ({ href, children, ...props }: { href: string; children: React.ReactNode; [key: string]: unknown }) => (
    <a href={href} {...props}>{children}</a>
  ),
}));

import { useSession } from "next-auth/react";
import { Navbar } from "../Navbar";

const signedIn = {
  data: { user: { name: "Andrew", username: "andrew-austin-468", image: null } },
  status: "authenticated",
};

beforeEach(() => {
  vi.mocked(useSession).mockReturnValue({ data: null, status: "unauthenticated" } as never);
  mockUsePathname.mockReturnValue("/");
});

describe("Navbar", () => {
  it("renders the logo linking home", () => {
    render(<Navbar />);
    const logo = screen.getByRole("link", { name: /generic\s*or\s*not/i });
    expect(logo).toHaveAttribute("href", "/");
  });

  it.each([
    ["Categories", "/categories"],
    ["Top Rated", "/top-rated"],
    ["New", "/new"],
    ["Pharmacy", "/categories/health-otc"],
    ["About", "/about"],
    ["Add an item", "/submit"],
  ])("links %s to %s", (label, href) => {
    render(<Navbar />);
    const link = screen.getAllByRole("link", { name: label })[0];
    expect(link).toHaveAttribute("href", href);
  });

  it("surfaces Top Rated and New, which were previously unreachable", () => {
    render(<Navbar />);
    expect(screen.getAllByRole("link", { name: "Top Rated" })[0]).toBeInTheDocument();
    expect(screen.getAllByRole("link", { name: "New" })[0]).toBeInTheDocument();
  });

  it("does not render duplicate links to the same destination", () => {
    render(<Navbar />);
    const hrefs = screen
      .getAllByRole("link")
      .map((el) => el.getAttribute("href"))
      .filter((href): href is string => href !== null && href !== "/auth/signin");
    expect(new Set(hrefs).size).toBe(hrefs.length);
  });

  it("marks the current route with aria-current", () => {
    mockUsePathname.mockReturnValue("/categories");
    render(<Navbar />);
    expect(screen.getAllByRole("link", { name: "Categories" })[0]).toHaveAttribute("aria-current", "page");
    expect(screen.getAllByRole("link", { name: "About" })[0]).not.toHaveAttribute("aria-current");
  });

  it("marks a nested route as active", () => {
    mockUsePathname.mockReturnValue("/categories/grocery");
    render(<Navbar />);
    expect(screen.getAllByRole("link", { name: "Categories" })[0]).toHaveAttribute("aria-current", "page");
  });

  it("renders Sign In when not authenticated", () => {
    render(<Navbar />);
    const signIn = screen.getAllByRole("link", { name: /sign in/i })[0];
    expect(signIn).toHaveAttribute("href", "/auth/signin");
  });

  describe("account menu", () => {
    beforeEach(() => {
      vi.mocked(useSession).mockReturnValue(signedIn as never);
    });

    it("is closed until clicked", () => {
      render(<Navbar />);
      expect(screen.getByRole("button", { name: /andrew/i })).toHaveAttribute("aria-expanded", "false");
      expect(screen.queryByRole("menu")).not.toBeInTheDocument();
    });

    it("opens on click rather than hover, so touch and keyboard can reach it", async () => {
      const user = userEvent.setup();
      render(<Navbar />);
      await user.click(screen.getByRole("button", { name: /andrew/i }));
      expect(screen.getByRole("menu")).toBeInTheDocument();
      expect(screen.getByRole("button", { name: /andrew/i })).toHaveAttribute("aria-expanded", "true");
    });

    it("closes on Escape", async () => {
      const user = userEvent.setup();
      render(<Navbar />);
      await user.click(screen.getByRole("button", { name: /andrew/i }));
      fireEvent.keyDown(document, { key: "Escape" });
      expect(screen.queryByRole("menu")).not.toBeInTheDocument();
    });

    it("closes when clicking outside", async () => {
      const user = userEvent.setup();
      render(<Navbar />);
      await user.click(screen.getByRole("button", { name: /andrew/i }));
      fireEvent.mouseDown(document.body);
      expect(screen.queryByRole("menu")).not.toBeInTheDocument();
    });

    it("offers profile and sign out", async () => {
      const user = userEvent.setup();
      render(<Navbar />);
      await user.click(screen.getByRole("button", { name: /andrew/i }));
      expect(screen.getByRole("menuitem", { name: /your profile/i })).toHaveAttribute(
        "href",
        "/user/andrew-austin-468"
      );
      expect(screen.getByRole("menuitem", { name: /sign out/i })).toBeInTheDocument();
    });
  });

  describe("mobile menu", () => {
    it("reports its expanded state", async () => {
      const user = userEvent.setup();
      render(<Navbar />);
      const toggle = screen.getByRole("button", { name: /toggle menu/i });
      expect(toggle).toHaveAttribute("aria-expanded", "false");
      await user.click(toggle);
      expect(toggle).toHaveAttribute("aria-expanded", "true");
    });

    it("includes a search field, which mobile previously had no access to", async () => {
      const user = userEvent.setup();
      render(<Navbar />);
      expect(screen.queryByRole("searchbox")).not.toBeInTheDocument();
      await user.click(screen.getByRole("button", { name: /toggle menu/i }));
      expect(screen.getByRole("searchbox")).toBeInTheDocument();
    });
  });
});
