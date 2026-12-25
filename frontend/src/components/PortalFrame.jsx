import { useQuery } from "@tanstack/react-query";
import { NavLink } from "react-router";
import { Moon, Sun } from "lucide-react";
import { api } from "../lib/api";
import { toggleTheme, useTheme } from "../lib/theme";
import { useTitle } from "../lib/title";
import { Button, Logo } from "./ui";

export function usePortalConfig() {
  const { data } = useQuery({
    queryKey: ["portal-config"],
    queryFn: () => api.get("/public/config"),
    staleTime: 10 * 60 * 1000,
  });
  return data || { companyName: "", categories: [] };
}

export default function PortalFrame({ title, children }) {
  const theme = useTheme();
  const { companyName } = usePortalConfig();
  useTitle(title, companyName);

  return (
    <div className="portal">
      <header className="portal-head">
        <NavLink to="/" className="portal-brand">
          <Logo />
          {companyName}
        </NavLink>
        <nav aria-label="Support">
          <NavLink to="/" end>
            Report a problem
          </NavLink>
          <NavLink to="/track">Track progress</NavLink>
        </nav>
        <Button
          variant="quiet"
          icon={theme === "dark" ? Sun : Moon}
          onClick={toggleTheme}
          aria-label={theme === "dark" ? "Use the light theme" : "Use the dark theme"}
        />
      </header>
      {children}
      <footer className="portal-foot">
        <NavLink to="/login">Staff sign-in</NavLink>
      </footer>
    </div>
  );
}
