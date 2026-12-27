# PDF LLM frontend

React Router 7, TypeScript, and Tailwind CSS 4.

```bash
npm install
npm run dev        # http://localhost:5173
npm run typecheck
npm run build      # output in ./build
npm run start      # serve the build
```

`VITE_API_URL` in `.env.local` is the backend address, without a path. It is compiled into the bundle, so rebuild after changing it.

Structure and conventions: [docs/frontend.rst](../docs/frontend.rst). Running the whole stack: [docs/installation.rst](../docs/installation.rst).
