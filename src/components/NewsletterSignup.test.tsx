import { afterEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import NewsletterSignup from "@/components/NewsletterSignup";

afterEach(() => vi.unstubAllGlobals());

describe("NewsletterSignup", () => {
  it("renders nothing until the newsletter is enabled", () => {
    const { container } = render(<NewsletterSignup source="home" enabled={false} />);
    expect(container).toBeEmptyDOMElement();
  });

  it("posts the email and source, and confirms", async () => {
    const fetchMock = vi.fn().mockResolvedValue({ ok: true, json: async () => ({ ok: true }) });
    vi.stubGlobal("fetch", fetchMock);
    render(<NewsletterSignup source="pick-of-the-week-page" enabled />);
    fireEvent.change(screen.getByLabelText("Email address"), { target: { value: "joe@example.com" } });
    fireEvent.click(screen.getByRole("button", { name: "Sign up" }));
    await waitFor(() => expect(screen.getByRole("status")).toHaveTextContent("You're in"));
    expect(fetchMock).toHaveBeenCalledWith("/api/newsletter/subscribe", expect.objectContaining({ method: "POST" }));
    expect(JSON.parse(fetchMock.mock.calls[0][1].body)).toEqual({ email: "joe@example.com", source: "pick-of-the-week-page", company: "" });
  });

  it("shows the server's error", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: false, json: async () => ({ ok: false, error: "The newsletter is not set up yet." }) }));
    render(<NewsletterSignup source="home" enabled />);
    fireEvent.change(screen.getByLabelText("Email address"), { target: { value: "joe@example.com" } });
    fireEvent.click(screen.getByRole("button", { name: "Sign up" }));
    await waitFor(() => expect(screen.getByRole("status")).toHaveTextContent("not set up yet"));
  });
});
