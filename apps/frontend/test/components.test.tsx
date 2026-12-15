import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { api, ApiError } from "@/lib/api";
import { TicketList } from "@/components/ticket-list";
import { TicketAttachments } from "@/components/ticket-attachments";
import { AuthForm } from "@/components/auth-form";
import { CreateTicket } from "@/components/create-ticket";
import { DashboardView } from "@/components/dashboard";
import { UsersView } from "@/components/users";
import { loginSchema, registerSchema, ticketSchema } from "@/lib/schemas";
const navigation = vi.hoisted(() => ({
  push: vi.fn(),
  replace: vi.fn(),
  refresh: vi.fn(),
}));
vi.mock("next/navigation", () => ({
  useRouter: () => navigation,
  useSearchParams: () => new URLSearchParams(),
  usePathname: () => "/tickets",
}));
const employee = {
  id: "00000000-0000-4000-8000-000000000001",
  name: "Test Employee",
  email: "employee@example.test",
  role: "EMPLOYEE" as const,
  createdAt: "2026-12-01",
  updatedAt: "2026-12-01",
};
beforeEach(() => {
  vi.spyOn(api, "me").mockResolvedValue(employee);
});
function renderQuery(ui: ReactNode) {
  const client = new QueryClient({
    defaultOptions: {
      queries: { retry: false, gcTime: 0 },
      mutations: { retry: false },
    },
  });
  client.setQueryData(["session"], employee);
  return render(
    <QueryClientProvider client={client}>{ui}</QueryClientProvider>,
  );
}
describe("frontend states and forms", () => {
  it("shows empty screenshots and blocks oversized files before uploading", async () => {
    vi.spyOn(api, "attachments").mockResolvedValue({ items: [], total: 0, pageSize: 5, page: 1, totalPages: 0 });
    const send = vi.spyOn(api, "upload");
    renderQuery(<TicketAttachments ticketId={employee.id} />);
    expect(await screen.findByText("No screenshots attached yet.")).toBeVisible();
    const file = new File([new Uint8Array(5242881)], "screen.png", { type: "image/png" });
    await userEvent.upload(screen.getByLabelText("Choose screenshot"), file);
    expect(screen.getByRole("alert")).toHaveTextContent("5 MiB");
    expect(screen.getByRole("button", { name: "Attach screenshot" })).toBeDisabled();
    expect(send).not.toHaveBeenCalled();
  });
  it("uses the API pagination contract and resets page when changing filters", async () => {
    const tickets = vi
      .spyOn(api, "tickets")
      .mockResolvedValue({
        items: [],
        total: 21,
        page: 1,
        pageSize: 10,
        totalPages: 3,
      });
    renderQuery(<TicketList />);
    const user = userEvent.setup();
    await user.click(
      await screen.findByRole("button", { name: "Next tickets page" }),
    );
    expect(navigation.push).toHaveBeenLastCalledWith("/tickets?page=2");
    await user.selectOptions(screen.getByLabelText("Status"), "OPEN");
    expect(navigation.push).toHaveBeenLastCalledWith(
      "/tickets?status=OPEN&page=1",
    );
    await user.selectOptions(screen.getByLabelText("Created date"), "asc");
    expect(navigation.push).toHaveBeenLastCalledWith(
      "/tickets?sort=asc&page=1",
    );
    expect(tickets).toHaveBeenCalledWith(
      expect.objectContaining({ pageSize: 10, page: 1, sort: "desc" }),
    );
  });
  it("shows ticket loading state", () => {
    vi.spyOn(api, "tickets").mockReturnValue(new Promise(() => {}));
    renderQuery(<TicketList />);
    expect(
      screen.getByRole("status", { name: "Loading tickets" }),
    ).toBeInTheDocument();
  });
  it("shows a useful empty ticket state", async () => {
    vi.spyOn(api, "tickets").mockResolvedValue({
      items: [],
      total: 0,
      page: 1,
      pageSize: 10,
      totalPages: 0,
    });
    renderQuery(<TicketList />);
    expect(await screen.findByText("No tickets found")).toBeInTheDocument();
  });
  it("shows API error with a retry control", async () => {
    vi.spyOn(api, "tickets").mockRejectedValue(
      new ApiError(503, "Please try again later."),
    );
    renderQuery(<TicketList />);
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Please try again later.",
    );
    expect(
      screen.getByRole("button", { name: "Try again" }),
    ).toBeInTheDocument();
  });
  it("validates login before submitting and displays credential failure", async () => {
    const login = vi
      .spyOn(api, "login")
      .mockRejectedValue(new ApiError(401, "Invalid email or password."));
    renderQuery(<AuthForm mode="login" />);
    const user = userEvent.setup();
    await user.click(screen.getByRole("button", { name: "Sign in" }));
    expect(login).not.toHaveBeenCalled();
    await user.type(
      screen.getByLabelText("Email address"),
      "employee@example.test",
    );
    await user.type(
      screen.getByLabelText("Password"),
      "incorrect-password-123",
    );
    await user.click(screen.getByRole("button", { name: "Sign in" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Invalid email or password.",
    );
  });
  it("keeps existing logins valid and checks new password requirements", () => {
    renderQuery(<AuthForm mode="register" />);
    expect(screen.queryByLabelText("Role")).not.toBeInTheDocument();
    const user = { name: "Employee", email: "a@example.test" };
    const accepts = (password: string) =>
      registerSchema.safeParse({ ...user, password }).success;
    expect(accepts("Abcd1!")).toBe(true);
    expect(accepts("A1!" + "a".repeat(69))).toBe(true);
    for (const invalid of [
      "Abc1!", "abcd1!", "Abcde!", "Abcd12", "Abcd1 ", "Abc1😀",
      "A1!" + "é".repeat(35),
    ]) expect(accepts(invalid)).toBe(false);
    expect(loginSchema.safeParse({ ...user, password: "a".repeat(16) }).success).toBe(true);
  });
  it("populates categories from the API and requires a category", async () => {
    vi.spyOn(api, "categories").mockResolvedValue([
      { id: employee.id, name: "Network" },
    ]);
    renderQuery(<CreateTicket />);
    expect(
      await screen.findByRole("option", { name: "Network" }),
    ).toBeInTheDocument();
    expect(
      ticketSchema.safeParse({
        title: "Issue",
        description: "Details",
        categoryId: "",
        priority: "MEDIUM",
      }).success,
    ).toBe(false);
  });
  it("denies employee dashboard and user-management pages without loading privileged data", () => {
    const dashboard = vi.spyOn(api, "dashboard");
    const users = vi.spyOn(api, "users");
    const rendered = renderQuery(<DashboardView />);
    expect(screen.getByRole("alert")).toHaveTextContent("Access restricted");
    rendered.unmount();
    renderQuery(<UsersView />);
    expect(screen.getByRole("alert")).toHaveTextContent("Only Admins");
    expect(dashboard).not.toHaveBeenCalled();
    expect(users).not.toHaveBeenCalled();
  });
});
