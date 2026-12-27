Frontend
========

A React Router 7 application with server-side rendering, styled with Tailwind
CSS 4, in ``frontend/``.

Layout
------

.. list-table::
   :header-rows: 1
   :widths: 40 60

   * - Path under ``app/``
     - Contents
   * - ``routes.ts``
     - Route table
   * - ``routes/dashboard.tsx``
     - All signed-in pages; selects the tab from the address
   * - ``routes/login.tsx``, ``routes/not-found.tsx``
     - Sign-in and 404 pages
   * - ``components/dashboard/``
     - Settings, users, review panel, page viewer
   * - ``components/``
     - Shared controls, layout, notifications
   * - ``services/``
     - Typed API wrappers: ``auth``, ``user``, ``pdf``
   * - ``lib/``
     - HTTP client, endpoint constants, hooks, theme, OCR view model
   * - ``app.css``
     - Theme tokens

Talking to the backend
----------------------

* ``lib/api.ts`` sends cookies with each request. JSON requests and file or page
  fetches retry once after refreshing on ``401``; multipart uploads do not.
* Endpoint paths are defined in ``lib/constants.ts``.
* Extraction progress uses a WebSocket that reconnects with backoff. If it is
  unavailable, extraction still works without progress.

Conventions
-----------

**Language.** Write ``<Bilingual fr="…" en="…">``. Only the French string is
rendered today; supply both.

**Colour.** Use the semantic classes (``bg-surface``, ``text-ink``,
``border-line``), not palette colours, so that dark mode works. Tokens are
defined as ``--theme-*`` in ``app.css`` and switched by ``data-theme``.

**Types.** Response types in ``services/`` mirror
``backend/backend/route_models/``. Change both together.

Commands
--------

.. code-block:: powershell

   npm install --prefix frontend
   npm run dev --prefix frontend
   npm run typecheck --prefix frontend
   npm run build --prefix frontend

There is no frontend test suite or linter. Verify interface changes in a
browser.
