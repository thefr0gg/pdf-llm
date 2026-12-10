/**
 * Client-side Header Navigation
 * This component handles client-only auth checks using hooks
 */

"use client";

import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router";
import { isAuthenticated as checkAuthenticated } from "~/lib/auth";
import { AuthService } from "~/services/auth.service";
import { Button } from "./common";

export function HeaderClient() {
  const [isAuthenticated, setIsAuthenticated] = useState(false);
  const navigate = useNavigate();

  useEffect(() => {
    let cancelled = false;
    checkAuthenticated().then((result) => {
      if (!cancelled) setIsAuthenticated(result);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  const handleLogout = async () => {
    await AuthService.logout().catch(() => {});
    setIsAuthenticated(false);
    navigate("/login");
  };

  return (
    <div className="flex gap-4">
      {isAuthenticated ? (
        <>
          <Link
            to="/overview"
            className="text-[#62686c] hover:text-[#161a1d] font-medium"
          >
            Dashboard
          </Link>
          <Button onClick={handleLogout} variant="secondary" size="sm">
            Logout
          </Button>
        </>
      ) : (
        <>
          <Link
            to="/login"
            className="text-[#62686c] hover:text-[#161a1d] font-medium"
          >
            Login
          </Link>
          <Link
            to="/register"
            className="text-[#62686c] hover:text-[#161a1d] font-medium"
          >
            Register
          </Link>
        </>
      )}
    </div>
  );
}
