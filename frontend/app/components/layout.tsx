/**
 * Header/Navigation Component
 */

import { Link } from "react-router";
import { HeaderClient } from "./header-client";

export function Header() {
  return (
    <header className="border-b border-[#b3b5b7] bg-[#f5f3f4] shadow-sm">
      <nav className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-4 flex items-center justify-between">
        <Link to="/" className="text-2xl font-bold text-primary-600">
          webapp-template
        </Link>

        <HeaderClient />
      </nav>
    </header>
  );
}

export function Footer() {
  return (
    <footer className="mt-12 border-t border-[#b3b5b7] bg-[#d3d3d3] py-8">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="flex flex-col md:flex-row justify-between items-center">
          <p className="text-[#62686c] text-sm">
            © {new Date().getFullYear()} webapp-template. All rights reserved.
          </p>
          <div className="flex gap-6 mt-4 md:mt-0">
            <a href="#" className="text-[#62686c] hover:text-[#161a1d] text-sm">
              Privacy
            </a>
            <a href="#" className="text-[#62686c] hover:text-[#161a1d] text-sm">
              Terms
            </a>
            <a href="#" className="text-[#62686c] hover:text-[#161a1d] text-sm">
              Contact
            </a>
          </div>
        </div>
      </div>
    </footer>
  );
}
