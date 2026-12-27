import type { CSSProperties } from "react";

/*
 * Line art behind the sign-in form: a page read by OCR on one side, a model
 * turning it into fields on the other. Colours come from the theme tokens.
 */

// A solid line that draws itself once, `delay` milliseconds after load.
const draw = (delay: number) => ({
  pathLength: 1,
  className: "draw-line",
  style: { "--delay": `${delay}ms` } as CSSProperties,
});

const LAYERS = [
  [70, 150, 230],
  [40, 110, 190, 260],
  [110, 190],
];
const LAYER_X = [40, 130, 220];

function DocumentArt({ className }: { className: string }) {
  return (
    <svg
      viewBox="0 0 320 460"
      className={className}
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
    >
      {/* The sheets behind, then the page with its folded corner. */}
      <path d="M70 34H250L292 76V368" opacity="0.35" {...draw(200)} />
      <path d="M56 48H236L278 90V382" opacity="0.6" {...draw(100)} />
      <path d="M40 62H220L262 104V398H40Z" fill="var(--theme-surface)" />
      <path d="M40 62H220L262 104V398H40Z" {...draw(0)} />
      <path d="M220 62V104H262" {...draw(400)} />
      <rect x="58" y="80" width="52" height="24" rx="2" />
      <text
        x="84"
        y="97"
        textAnchor="middle"
        fill="currentColor"
        stroke="none"
        fontSize="13"
        fontWeight="600"
      >
        PDF
      </text>

      {/* Lines of text */}
      <path
        d="M62 134H180M62 156H232M62 178H206M62 236H232M62 258H190M62 316H148M62 338H214M62 360H170"
        strokeWidth="5"
        opacity="0.22"
      />

      {/* What the OCR boxed; one of them needs checking. */}
      <rect x="54" y="146" width="188" height="42" strokeDasharray="5 4" />
      <rect
        x="54"
        y="306"
        width="104"
        height="21"
        fill="var(--theme-highlight)"
        stroke="var(--theme-highlight-line)"
      />
      <path d="M62 316H148" strokeWidth="5" opacity="0.55" />
      <path d="M54 139v-6h6M242 139v-6h-6M54 195v6h6M242 195v6h-6" {...draw(900)} />

      {/* Text leaving the page as tokens */}
      <path d="M242 167H286" strokeDasharray="3 4" />
      <path d="M278 161l8 6-8 6" />
      <g fill="var(--theme-surface)">
        <rect x="284" y="196" width="22" height="14" />
        <rect x="296" y="218" width="14" height="14" />
        <rect x="278" y="240" width="30" height="14" />
      </g>

      {/* Vector space: passages close in meaning sit together. */}
      <path d="M30 448V420M30 448H132" />
      <g fill="currentColor" stroke="none">
        <circle cx="52" cy="436" r="2.5" />
        <circle cx="63" cy="430" r="2.5" />
        <circle cx="58" cy="441" r="2.5" />
        <circle cx="96" cy="422" r="2.5" />
        <circle cx="108" cy="428" r="2.5" />
        <circle cx="118" cy="438" r="2.5" />
      </g>
      <circle cx="58" cy="435" r="13" strokeDasharray="3 3" />
    </svg>
  );
}

function ModelArt({ className }: { className: string }) {
  return (
    <svg
      viewBox="0 0 320 460"
      className={className}
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
    >
      {/* A sequence of tokens */}
      {[0, 1, 2, 3, 4, 5].map((index) => (
        <rect
          key={index}
          x={40 + index * 34}
          y="14"
          width="26"
          height="14"
          fill={index === 3 ? "var(--theme-highlight)" : "none"}
        />
      ))}
      <path d="M131 36V58" strokeDasharray="3 4" />

      {/* The network */}
      <g transform="translate(20 40)">
        <g opacity="0.35" strokeWidth="1">
          {LAYERS.slice(0, -1).flatMap((layer, i) =>
            layer.flatMap((from) =>
              LAYERS[i + 1].map((to) => (
                <path
                  key={`${i}-${from}-${to}`}
                  d={`M${LAYER_X[i]} ${from}L${LAYER_X[i + 1]} ${to}`}
                  {...draw(300 + i * 350)}
                />
              )),
            ),
          )}
        </g>
        {LAYERS.flatMap((layer, i) =>
          layer.map((y) => (
            <circle key={`${i}-${y}`} cx={LAYER_X[i]} cy={y} r="9" fill="var(--theme-surface)" />
          )),
        )}
      </g>

      {/* Its answer: structured fields */}
      <path d="M150 312V334" strokeDasharray="3 4" />
      <path d="M144 327l6 8 6-8" />
      <path
        d="M62 344c-14 0-14 8-14 20v14c0 8-4 12-12 12 8 0 12 4 12 12v14c0 12 0 20 14 20"
        {...draw(1100)}
      />
      <path
        d="M248 344c14 0 14 8 14 20v14c0 8 4 12 12 12-8 0-12 4-12 12v14c0 12 0 20-14 20"
        {...draw(1100)}
      />
      <g strokeWidth="6">
        <path d="M78 362H112M78 390H128M78 418H104" />
        <path d="M140 362H226M140 390H198M140 418H214" opacity="0.28" />
      </g>
    </svg>
  );
}

export function LoginBackdrop() {
  return (
    <div
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 overflow-hidden text-brand"
    >
      {/* Ruled dot grid, fading out behind the form. */}
      <div className="absolute inset-0 bg-[radial-gradient(var(--theme-line)_1px,transparent_1px)] bg-[size:24px_24px] [mask-image:radial-gradient(ellipse_at_center,transparent_20%,black_75%)]" />
      {/* Small in the corners on a phone, full height beside the form on wide screens. */}
      <DocumentArt className="absolute -right-6 -top-6 w-36 opacity-50 lg:left-[3vw] lg:right-auto lg:top-1/2 lg:w-[min(25vw,420px)] lg:-translate-y-1/2 lg:-rotate-3 lg:opacity-80" />
      <ModelArt className="absolute bottom-2 left-2 w-36 opacity-50 lg:bottom-auto lg:left-auto lg:right-[3vw] lg:top-1/2 lg:w-[min(25vw,420px)] lg:-translate-y-1/2 lg:opacity-80" />
    </div>
  );
}
