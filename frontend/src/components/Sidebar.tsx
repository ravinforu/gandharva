import { NavLink } from "react-router-dom";

const routes = [
  ["/", "Dashboard"],
  ["/create", "Create Song"],
  ["/analyze", "Analyze Song"],
  ["/studio", "AI Studio"],
  ["/mixer", "Stem Mixer"],
  ["/models", "Model Manager"],
  ["/daw", "DAW Export"],
  ["/export", "Export"],
  ["/settings", "Settings"],
  ["/raga", "Raga Explorer"],
  ["/tala", "Tala Explorer"],
] as const;

export function Sidebar() {
  return (
    <aside className="w-64 border-r border-slate-800 bg-black/20 p-4">
      <h1 className="mb-6 text-xl font-semibold text-studio-accent">Gandharva</h1>
      <nav className="space-y-2">
        {routes.map(([path, label]) => (
          <NavLink
            key={path}
            to={path}
            className={({ isActive }) =>
              `block rounded-lg px-3 py-2 text-sm transition ${
                isActive ? "bg-studio-accent/20 text-studio-accent" : "text-studio-text hover:bg-slate-800"
              }`
            }
          >
            {label}
          </NavLink>
        ))}
      </nav>
    </aside>
  );
}
