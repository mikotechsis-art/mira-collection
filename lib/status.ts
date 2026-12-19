// Shared by server and browser code.
export const STATUSES = ["pending", "ordered", "arrived", "delivered", "cancelled"] as const;
export type Status = (typeof STATUSES)[number];
export const LABEL = { pending: "Pending", ordered: "Ordered", arrived: "Arrived", delivered: "Delivered", cancelled: "Cancelled" } as const satisfies Record<Status, string>;
export const PAY_METHODS = ["Cash", "Telebirr", "CBE", "Other bank"] as const;
export const EXPENSE_KINDS = { tax: "Tax", shipping: "Shipping", packaging: "Packaging", delivery: "Local delivery", ads: "Advertising", rent: "Rent", salary: "Salary", other: "Other" } as const;
export type ExpenseKind = keyof typeof EXPENSE_KINDS;
/** The usual next step for an order, and the words on its button. */
export const NEXT: Partial<Record<Status, [Status, "Mark as ordered" | "Mark as arrived" | "Mark as delivered"]>> = { pending: ["ordered", "Mark as ordered"], ordered: ["arrived", "Mark as arrived"], arrived: ["delivered", "Mark as delivered"] };
