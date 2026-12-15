import type {
  Attachment,
  Category,
  Comment,
  Dashboard,
  History,
  Page,
  Person,
  Priority,
  Role,
  Status,
  Ticket,
  User,
} from "./types";

export class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
    public requestId?: string,
  ) {
    super(message);
  }
}
export async function request<T>(
  path: string,
  method = "GET",
  body?: unknown,
  binary = false,
): Promise<T> {
  let response: Response;
  try {
    response = await fetch(`/api/backend/${path}`, {
      method,
      credentials: "same-origin",
      cache: "no-store",
      headers: {
        ...(method !== "GET"
          ? {
              "X-DeskFlow-Request": "1",
              ...(body instanceof FormData ? {} : { "Content-Type": "application/json" }),
            }
          : {}),
      },
      body: body instanceof FormData ? body : JSON.stringify(body),
    });
  } catch {
    throw new ApiError(
      0,
      "Unable to connect. Check your connection and try again.",
    );
  }
  if (binary && response.ok) return (await response.blob()) as T;
  const data =
    response.status === 204 ? null : await response.json().catch(() => null);
  if (!response.ok) {
    if (response.status === 401 && !path.startsWith("auth/login"))
      window.dispatchEvent(new Event("deskflow:unauthorized"));
    const message = Array.isArray(data?.message)
      ? data.message.join(" ")
      : data?.message;
    throw new ApiError(
      response.status,
      typeof message === "string"
        ? message
        : "The request could not be completed.",
      data?.requestId,
    );
  }
  return data as T;
}
const query = (values: Record<string, string | number | undefined>) =>
  new URLSearchParams(
    Object.entries(values)
      .filter(([, v]) => v !== undefined && v !== "")
      .map(([k, v]) => [k, String(v)]),
  ).toString();
export const api = {
  me: () => request<User>("users/me"),
  login: (data: { email: string; password: string }) =>
    request<{ authenticated: true }>("auth/login", "POST", data),
  register: (data: { name: string; email: string; password: string }) =>
    request<User>("auth/register", "POST", data),
  logout: () => request<void>("auth/logout", "POST"),
  categories: () => request<Category[]>("categories"),
  agents: () => request<Person[]>("tickets/agents"),
  tickets: (params: Record<string, string | number | undefined>) =>
    request<Page<Ticket>>(`tickets?${query(params)}`),
  ticket: (id: string) => request<Ticket>(`tickets/${id}`),
  createTicket: (data: {
    title: string;
    description: string;
    categoryId: string;
    priority: Priority;
  }) => request<Ticket>("tickets", "POST", data),
  updateTicket: (
    id: string,
    data: { status?: Status; priority?: Priority; assigneeId?: string | null },
  ) => request<Ticket>(`tickets/${id}`, "PATCH", data),
  attachments: (id: string, page: number) =>
    request<Page<Attachment>>(`tickets/${id}/attachments?page=${page}&pageSize=5`),
  upload: (id: string, file: File) => {
    const form = new FormData();
    form.append("file", file);
    return request<Attachment>(`tickets/${id}/attachments`, "POST", form);
  },
  download: (id: string, fileId: string) =>
    request<Blob>(`tickets/${id}/attachments/${fileId}`, "GET", undefined, true),
  comments: (id: string, page: number) =>
    request<Page<Comment>>(`tickets/${id}/comments?page=${page}&pageSize=10`),
  comment: (id: string, body: string) =>
    request<Comment>(`tickets/${id}/comments`, "POST", { body }),
  history: (id: string, page: number) =>
    request<Page<History>>(`tickets/${id}/history?page=${page}&pageSize=10`),
  dashboard: () => request<Dashboard>("dashboard"),
  users: (page: number) =>
    request<Page<User>>(`users?page=${page}&pageSize=20`),
  role: (id: string, role: Role) =>
    request<User>(`users/${id}/role`, "PATCH", { role }),
};
