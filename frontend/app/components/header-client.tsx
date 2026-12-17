/**
 * Client-side Header Navigation
 * This component handles client-only auth checks using hooks
 */

"use client";

import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router";
import { isAuthenticated as checkAuthenticated } from "~/lib/auth";
import { formatError } from "~/lib/utils";
import { AuthService } from "~/services/auth.service";
import { Button } from "./common";
import { Toast } from "./toast";
import { Bilingual } from "~/lib/i18n";

export function HeaderClient() {
  const [isAuthenticated, setIsAuthenticated] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const navigate = useNavigate();

  useEffect(() => {
    let cancelled = false;
    checkAuthenticated().then((result) => {
      if (!cancelled) setIsAuthenticated(result);
    }).catch((cause: unknown) => {
      if (!cancelled) setAuthError(formatError(cause));
    });
    return () => {
      cancelled = true;
    };
  }, []);

  const handleLogout = async () => {
    try {
      await AuthService.logout();
      setIsAuthenticated(false);
      navigate("/login");
    } catch (cause) {
      setAuthError(formatError(cause));
    }
  };

  return (
    <div className="flex gap-4">
      {isAuthenticated ? (
        <>
          <Link
            to="/overview"
            className="text-[#62686c] hover:text-[#161a1d] font-medium"
          >
            <Bilingual fr="Tableau de bord" en="Dashboard" />
          </Link>
          <Button onClick={handleLogout} variant="secondary" size="sm">
            <Bilingual fr="Déconnexion" en="Logout" />
          </Button>
        </>
      ) : (
        <>
          <Link
            to="/login"
            className="text-[#62686c] hover:text-[#161a1d] font-medium"
          >
            <Bilingual fr="Connexion" en="Login" />
          </Link>
          <Link
            to="/register"
            className="text-[#62686c] hover:text-[#161a1d] font-medium"
          >
            <Bilingual fr="S'inscrire" en="Register" />
          </Link>
        </>
      )}
      {authError && (
        <Toast
          message={authError}
          type="error"
          visible
          onClose={() => setAuthError(null)}
        />
      )}
    </div>
  );
}
