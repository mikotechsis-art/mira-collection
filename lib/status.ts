// Shared by server and browser code.
export const STATUSES = ["pending", "ordered", "arrived", "delivered", "cancelled"] as const;
export type Status = (typeof STATUSES)[number];
export const LABEL: Record<Status, string> = { pending: "Pending", ordered: "Ordered", arrived: "Arrived", delivered: "Delivered", cancelled: "Cancelled" };
export const PAY_METHODS = ["Cash", "Telebirr", "CBE", "Other bank"] as const;
