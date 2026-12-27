import { type RouteConfig, index, layout, route } from "@react-router/dev/routes";

export default [
  route("login", "routes/login.tsx"),
  // Every page that needs a signed-in account.
  layout("routes/app-layout.tsx", [
    index("routes/home.tsx"),
    route("overview", "routes/overview.tsx"),
    route("documents", "routes/documents.tsx"),
    route("settings", "routes/settings.tsx", { id: "settings" }),
    route("settings/appearance", "routes/settings.tsx", { id: "settings-appearance" }),
    route("settings/password", "routes/settings.tsx", { id: "settings-password" }),
    route("settings/devices", "routes/settings.tsx", { id: "settings-devices" }),
    route("users", "routes/users.tsx"),
    route("review", "routes/review.tsx"),
    route("model", "routes/model.tsx"),
  ]),
  route("*", "routes/not-found.tsx", { id: "not-found" }),
] satisfies RouteConfig;
