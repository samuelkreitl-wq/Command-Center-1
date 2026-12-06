export function canAccessDeveloperConsole(role: unknown): boolean {
  return role === "developer" || role === "admin";
}
