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
     - Route table. Signed-in pages sit under one layout route
   * - ``routes/app-layout.tsx``
     - Access check, navigation, messages and sign-out
   * - ``routes/``
     - One file per page: it puts a feature's pieces together
   * - ``features/<area>/``
     - Components and hooks of one page: ``overview``, ``documents``,
       ``review``, ``settings``, ``users``, ``model``
   * - ``features/session/``
     - The signed-in account (``useSession``) and messages (``useNotify``)
   * - ``components/ui/``
     - Buttons, inputs, cards, dialogs, page headers
   * - ``components/layout/``
     - Navigation shell and notifications
   * - ``services/``
     - Typed API wrappers and the extraction progress socket
   * - ``lib/``
     - HTTP client, endpoint constants, formatting, roles, logging, theme,
       OCR view model
   * - ``app.css``
     - Theme tokens, sheet and stamp styles, animations

Working in the code
-------------------

**A page** loads only its own data and starts afresh each time it is opened.
State that has to outlive a page belongs in the layout, as
``features/documents/uploads-session.tsx`` does for this visit's uploads.

**Messages.** Call ``useNotify()``: ``success``, ``error`` for a message of your
own, and ``failure(cause)`` for a caught exception, which also logs it.

**Logging.** Use ``createLogger("Area")`` from ``lib/logger.ts`` rather than
``console``.

**A new page** needs a file in ``routes/``, an entry in ``routes.ts`` and, if it
has a navigation item, one in ``tabsFor`` in ``routes/app-layout.tsx``.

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

Design language
---------------

The interface is a **registry desk**: paperwork that is read, checked, and
stamped.

.. list-table::
   :header-rows: 1
   :widths: 30 70

   * - Colour
     - Used for
   * - Carbon blue (``brand``)
     - Actions and the current place
   * - Stamp red (``danger``)
     - Stamps and destructive actions
   * - Highlighter (``highlight``)
     - Text that needs checking, and nothing else. Put ``text-on-highlight``
       on it so it stays readable in dark mode.
   * - Green (``success``)
     - Confirmations

**Type.** Bricolage Grotesque for titles (``font-display``), IBM Plex Sans for
everything else, IBM Plex Mono for raw OCR text. The fonts are packaged with the
application.

**Shape.** ``Card`` is a sheet with a carbon-blue head. Capitals appear only in
``Stamp``.

**Motion.** CSS only: one reveal when a page first loads, a stamp when a result
is verified, a highlighter pass over uncertain text, and extraction stages that
fill as they run. All of it is switched off by ``prefers-reduced-motion``.

**Types.** Response types in ``services/`` mirror
``backend/backend/route_models/``. Change both together.

Commands
--------

.. code-block:: powershell

   npm install --prefix frontend
   npm run dev --prefix frontend
   npm run lint --prefix frontend
   npm run format --prefix frontend
   npm run typecheck --prefix frontend
   npm run build --prefix frontend

``lint`` runs ESLint and checks Prettier formatting; ``format`` applies it.
There is no frontend test suite. Verify interface changes in a browser.
