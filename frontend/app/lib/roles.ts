/** Accounts carry their roles as a comma-separated `scopes` string. */

export type Role = "user" | "reviewer" | "admin";

/** The one role to show for an account; admin outranks reviewer. */
export function roleOf(scopes: string): Role {
  const list = scopes.split(",");
  return list.includes("admin") ? "admin" : list.includes("reviewer") ? "reviewer" : "user";
}
