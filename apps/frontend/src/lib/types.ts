export const roles = ["EMPLOYEE", "AGENT", "ADMIN"] as const;
export const statuses = ["OPEN", "IN_PROGRESS", "RESOLVED", "CLOSED"] as const;
export const priorities = ["LOW", "MEDIUM", "HIGH", "URGENT"] as const;
export type Role = (typeof roles)[number];
export type Status = (typeof statuses)[number];
export type Priority = (typeof priorities)[number];
export interface Person {
  id: string;
  name: string;
}
export interface User extends Person {
  email: string;
  role: Role;
  createdAt: string;
  updatedAt: string;
}
export interface Category extends Person {}
export interface Ticket {
  id: string;
  title: string;
  description: string;
  status: Status;
  priority: Priority;
  categoryId: string;
  createdById: string;
  assigneeId: string | null;
  createdAt: string;
  updatedAt: string;
  category: Category;
  createdBy: Person;
  assignee: Person | null;
}
export interface Attachment {
  id: string;
  ticketId: string;
  filename: string;
  contentType: "image/png" | "image/jpeg";
  sizeBytes: number;
  uploadedBy: Person;
  uploadedById: string;
  createdAt: string;
}
export interface Comment {
  id: string;
  body: string;
  author: Person;
  authorId: string;
  ticketId: string;
  createdAt: string;
}
export interface History {
  id: string;
  ticketId: string;
  actorId: string;
  actor: Person;
  field: string;
  oldValue: string | null;
  newValue: string | null;
  createdAt: string;
}
export interface Page<T> {
  items: T[];
  total: number;
  page: number;
  pageSize: number;
  totalPages: number;
}
export interface Dashboard {
  byStatus: Record<Status, number>;
  unassigned: number;
}
export const labels: Record<string, string> = {
  EMPLOYEE: "Employee",
  AGENT: "Agent",
  ADMIN: "Admin",
  OPEN: "Open",
  IN_PROGRESS: "In progress",
  RESOLVED: "Resolved",
  CLOSED: "Closed",
  LOW: "Low",
  MEDIUM: "Medium",
  HIGH: "High",
  URGENT: "Urgent",
};
export const nextStatus: Partial<Record<Status, Status>> = {
  OPEN: "IN_PROGRESS",
  IN_PROGRESS: "RESOLVED",
  RESOLVED: "CLOSED",
};
export const isSupport = (role?: Role) => role === "AGENT" || role === "ADMIN";
export const dateTime = (value: string) =>
  new Intl.DateTimeFormat("en", {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(new Date(value));
