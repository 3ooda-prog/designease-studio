import "./loader.css";

// What shows while a page or list loads: a plan drawing itself, the way a project builds up in DesignEase. The plot
// boundary is traced, the walls go in with a door left open, then one room is tiled. It loops until the page arrives.
// With reduced motion the finished drawing shows, still.
export default function Loader({ label = "Loading", size = "page" }: { label?: string; size?: "page" | "inline" }) {
  // the floor of the right-hand room, tiled in a 4 by 3 grid
  const tiles = [];
  for (let r = 0; r < 3; r++) for (let c = 0; c < 4; c++) tiles.push({ x: 67 + c * 9, y: 25 + r * 10, i: r * 4 + c });
  return (
    <div className={`ldr ${size}`} role="status" aria-live="polite">
      <svg viewBox="0 0 120 80" aria-hidden="true">
        <g className="ldr-tiles">
          {tiles.map((t) => <rect key={t.i} x={t.x} y={t.y} width={8.2} height={9.2} rx={0.6} style={{ animationDelay: `${1.15 + t.i * 0.05}s` }} />)}
        </g>
        {/* the plot, slightly out of square like a real parcel */}
        <path className="ldr-plot" pathLength={1} d="M10 70 L14 12 L110 6 L106 74 Z" />
        {/* outer walls, then the wall between the rooms with its door gap */}
        <path className="ldr-walls" pathLength={1} d="M26 20 H102 V58 H26 Z" />
        <path className="ldr-wall" pathLength={1} d="M64 20 V35 M64 46 V58" />
      </svg>
      <span>{label}</span>
    </div>
  );
}
