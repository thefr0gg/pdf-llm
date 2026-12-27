import { type RouteConfig, index, route } from "@react-router/dev/routes";

export default [
  route("login", "routes/login.tsx"),
  index("routes/dashboard.tsx", { id: "home" }),
  route("overview", "routes/dashboard.tsx", { id: "overview" }),
  route("documents", "routes/dashboard.tsx", { id: "documents" }),
  route("settings", "routes/dashboard.tsx", { id: "settings" }),
  route("settings/appearance", "routes/dashboard.tsx", { id: "settings-appearance" }),
  route("settings/password", "routes/dashboard.tsx", { id: "settings-password" }),
  route("settings/devices", "routes/dashboard.tsx", { id: "settings-devices" }),
  route("users", "routes/dashboard.tsx", { id: "users" }),
  route("review", "routes/dashboard.tsx", { id: "review" }),
  route("model", "routes/dashboard.tsx", { id: "model" }),
  route("*", "routes/not-found.tsx", { id: "not-found" }),
] satisfies RouteConfig;
