"use client";

import { useId, useLayoutEffect, useMemo, useRef, useState } from "react";
import styles from "./car-illustration.module.css";
import {
  buildCar,
  polyPathOf,
  roundedZonePathOf,
  VIEW_H,
  VIEW_W,
  type CarPart,
  type Zone,
  type ZoneHint,
} from "@/lib/iso/car";
import type { Flat } from "@/lib/iso/iso-kit";
import { RASTER_CARS, type RasterCar, type RasterZone } from "@/lib/iso/raster-cars";
import type { BodyType, SystemCategory } from "@/lib/types";
import { useT } from "@/lib/i18n/react";

type ZoneState = "ok" | "attention" | "critical" | "unknown";

type Props = {
  bodyType?: BodyType;
  rasterOverride?: RasterCar;
  activeZone?: SystemCategory | null;
  zoneStates?: Partial<Record<SystemCategory, ZoneState>>;
  availableZones?: SystemCategory[];
  onZoneClick?: (zone: SystemCategory) => void;
};


// Room kept around the drawn car for the hover label and the badge halos.
const CROP_PAD = 22;

const FILL_CLASS: Record<string, string> = {
  paper: "iso-fill",
  face: styles.fillFace,
  "shade-0": styles.fillShade0,
  "shade-1": styles.fillShade1,
  "shade-2": styles.fillShade2,
  "shade-3": styles.fillShade3,
  top: "iso-top",
  "lit-top": styles.fillLitTop,
};

// Pointer wiring shared by the vector and the picture zones. The zones are a
// shortcut for the mouse and the finger only: keyboard and screen-reader users
// reach every system, with its state, through the ledger and the chips under
// the car, so the zones don't add a second tab stop per system.
function useZoneHandlers(onZoneClick: Props["onZoneClick"]) {
  const [hovered, setHovered] = useState<SystemCategory | null>(null);
  const handlersFor = (id: SystemCategory) =>
    onZoneClick
      ? {
          onClick: () => onZoneClick(id),
          onPointerEnter: (event: React.PointerEvent<SVGPathElement>) => {
            if (event.pointerType !== "touch") setHovered(id);
          },
          onPointerLeave: (event: React.PointerEvent<SVGPathElement>) => {
            if (event.pointerType !== "touch") setHovered((current) => current === id ? null : current);
          },
        }
      : {};
  return { hovered, handlersFor };
}

function ZonePaths({ id, polygons, inset, lit, handlers }: {
  id: Zone;
  polygons: Flat[][];
  inset: number;
  lit: boolean;
  handlers: React.DOMAttributes<SVGPathElement>;
}) {
  const clipId = useId();
  const { target, outline } = useMemo(() => ({
    target: polygons.map(polyPathOf).join(" "),
    outline: polygons.map((polygon) => roundedZonePathOf(polygon, inset)).join(" "),
  }), [polygons, inset]);

  return (
    <g data-zone={id}>
      <defs>
        <clipPath id={clipId}>
          <path d={outline} clipRule="evenodd" />
        </clipPath>
      </defs>
      <path className={styles.zoneTarget} d={target} {...handlers} />
      <path
        className={styles.zone}
        d={outline}
        clipPath={`url("#${clipId}")`}
        data-lit={lit ? "" : undefined}
        vectorEffect="non-scaling-stroke"
      />
    </g>
  );
}

function labelAnchor(id: Zone, zone: Pick<ZoneHint, "anchor" | "polygons">): Flat {
  if (id !== "transmission") return zone.anchor;
  const top = Math.min(...zone.polygons.flatMap((polygon) => polygon.map(([, y]) => y)));
  return [zone.anchor[0], top];
}

export default function CarIllustration(props: Props) {
  const raster = props.rasterOverride ?? (props.bodyType ? RASTER_CARS[props.bodyType] : undefined);
  return raster ? <RasterCarIllustration {...props} raster={raster} /> : <VectorCarIllustration {...props} />;
}

// The picture and zones share the picture's pixel coordinates. The HTML
// dots and labels keep their size at any width.
function RasterCarIllustration({
  raster,
  activeZone = null,
  zoneStates = {},
  availableZones,
  onZoneClick,
}: Props & { raster: RasterCar }) {
  const titleId = useId();
  const edgeFilterId = `${titleId}-edge`;
  const t = useT();
  const { hovered, handlersFor } = useZoneHandlers(onZoneClick);
  const { crop } = raster;
  const edgeTrim = raster.darkEdgeTrim;
  const viewBox = `${crop.x} ${crop.y} ${crop.w} ${crop.h}`;
  const at = ([x, y]: Flat) => ({
    left: `${((x - crop.x) / crop.w) * 100}%`,
    top: `${((y - crop.y) / crop.h) * 100}%`,
  });
  const zones = (Object.entries(raster.zones) as Array<[Zone, RasterZone]>).filter(
    ([id]) => !availableZones || availableZones.includes(id),
  );
  const shown = hovered ?? activeZone;

  return (
    <div
      className={`iso ${styles.raster}`}
      data-theme="light"
      data-touch-control
      style={{ "--car-ratio": `${crop.w} / ${crop.h}`, "--car-aspect": crop.w / crop.h } as React.CSSProperties}
    >
      {/* Only the picture is cropped; the label may pass the box's edge. */}
      <svg className={styles.pictureClip} viewBox={viewBox} aria-hidden="true" focusable="false">
        {edgeTrim && (
          <defs>
            <filter id={edgeFilterId}>
              <feMorphology in="SourceAlpha" operator="erode" radius={edgeTrim} result="trimmedAlpha" />
              <feComposite in="SourceGraphic" in2="trimmedAlpha" operator="in" />
            </filter>
          </defs>
        )}
        <image
          className={styles.picture}
          href={raster.src}
          width={raster.width}
          height={raster.height}
          style={edgeTrim ? { "--car-dark-filter": `url("#${edgeFilterId}")` } as React.CSSProperties : undefined}
        />
      </svg>
      <svg
        className={styles.rasterZones}
        viewBox={viewBox}
        role="img"
        aria-labelledby={titleId}
        focusable="false"
      >
        <title id={titleId}>{t.car.yourCar}</title>
        <g className={styles.zones} aria-hidden="true">
          {zones.map(([id, zone]) => (
            <ZonePaths
              key={id}
              id={id}
              polygons={zone.polygons}
              inset={20}
              lit={hovered === id || activeZone === id}
              handlers={handlersFor(id)}
            />
          ))}
        </g>
      </svg>

      <div className={styles.overlay} aria-hidden="true">
        {zones.flatMap(([id, zone]) => {
          const state = zoneStates[id];
          if (state !== "attention" && state !== "critical") return [];
          return zone.badges.map((p, i) => (
            <span key={`${id}-${i}`} className={`${styles.dot} ${styles[`dot-${state}`]}`} style={at(p)} />
          ));
        })}
        {zones.map(([id, zone]) => {
          const anchor = labelAnchor(id, zone);
          return (
            <span
              key={id}
              data-shown={id === shown ? "" : undefined}
              className={[
                styles.chip,
                styles.tooltip,
                id === "transmission" || zone.labelAbove ? styles.chipAbove : "",
                // Labels near the sides hang inward to stay inside the card.
                edgeOf(anchor[0], crop) ?? "",
              ].join(" ")}
              style={at(anchor)}
            >
              {t.common.systemName[id]}
            </span>
          );
        })}
      </div>
    </div>
  );
}

// Which way a label must hang to stay inside the picture: null in the middle.
function edgeOf(x: number, crop: RasterCar["crop"]): string | null {
  const f = (x - crop.x) / crop.w;
  if (f > 0.8) return styles.chipEnd;
  if (f < 0.2) return styles.chipStart;
  return null;
}

function VectorCarIllustration({
  bodyType,
  activeZone = null,
  zoneStates = {},
  availableZones,
  onZoneClick,
}: Props) {
  const titleId = useId();
  const t = useT();
  const { hovered, handlersFor } = useZoneHandlers(onZoneClick);
  const car = useMemo(() => buildCar(bodyType), [bodyType]);
  const carZones = Object.entries(car.zones) as Array<[Zone, ZoneHint]>;
  const zones = carZones.filter(([id]) => !availableZones || availableZones.includes(id));
  const shown = hovered ?? activeZone;
  // The silhouettes are drawn on a shared canvas with generous margins; crop
  // the view to the car so it fills its column instead of floating in white.
  const carRef = useRef<SVGGElement>(null);
  const [viewBox, setViewBox] = useState(`0 0 ${VIEW_W} ${VIEW_H}`);
  useLayoutEffect(() => {
    const box = carRef.current?.getBBox();
    if (!box || box.width === 0) return;
    setViewBox(
      [box.x - CROP_PAD, box.y - CROP_PAD, box.width + CROP_PAD * 2, box.height + CROP_PAD * 2]
        .map((n) => Math.round(n))
        .join(" "),
    );
  }, [car]);

  return (
    <div className={`iso ${styles.wrap}`} data-theme="light" data-touch-control>
      <svg
        className={`iso-svg ${styles.svg}`}
        viewBox={viewBox}
        role="img"
        aria-labelledby={titleId}
        focusable="false"
      >
        <title id={titleId}>{t.car.yourCar}</title>

        <g ref={carRef} aria-hidden="true">
          {car.groups.map((group) => (
            <g key={group.key} className={styles[`g-${group.key}`]}>
              {group.parts.map((part, i) => renderPart(part, `${group.key}-${i}`))}
            </g>
          ))}
        </g>

        {/* Clickable zones (invisible until hover) */}
        <g className={styles.zones} aria-hidden="true">
          {zones.map(([id, zone]) => (
            <ZonePaths
              key={id}
              id={id}
              polygons={zone.polygons}
              inset={7}
              lit={hovered === id || activeZone === id}
              handlers={handlersFor(id)}
            />
          ))}
        </g>

        {/* Status badges — only attention/critical */}
        <g className={styles.badges}>
          {carZones.flatMap(([id, hint]) => {
            const state = zoneStates[id];
            if (!state || state === "ok" || state === "unknown") return [];
            const points = hint.badgeCentres ?? [hint.centre];
            return points.map(([cx, cy], i) => (
              <g key={`b-${id}-${i}`} className={styles[`badge-${state}`]}>
                <circle cx={cx} cy={cy} r={10} className={styles.badgeRipple} />
                <circle cx={cx} cy={cy} r={10} className={styles.badgePulse} />
                <circle cx={cx} cy={cy} r={5} className={styles.badgeDot} />
              </g>
            ));
          })}
        </g>

        {/* Hover label — also surfaces when a card outside the illustration is hovered */}
        {zones.map(([id, zone]) => {
          const [cx, y] = labelAnchor(id, zone);
          const cy = id === "transmission" ? y - 14 : y;
          return (
            <g key={id} className={styles.tooltip} data-shown={id === shown ? "" : undefined} aria-hidden="true">
              <rect
                x={cx - 60}
                y={cy - 14}
                width={120}
                height={22}
                rx={11}
                className={styles.labelBg}
              />
              <text
                x={cx}
                y={cy}
                textAnchor="middle"
                dominantBaseline="middle"
                className={styles.label}
              >
                {t.common.systemName[id]}
              </text>
            </g>
          );
        })}
      </svg>
    </div>
  );
}

function renderPart(part: CarPart, key: string): React.ReactNode {
  switch (part.kind) {
    case "halo":
      return <path key={key} className="iso-halo" d={part.d} />;

    case "solid": {
      const { paths, tone = "mid", crease = "faint", lit = false } = part;
      return (
        <g
          key={key}
          className="iso-solid"
          data-lit={lit ? "" : undefined}
          data-seamless={paths.seamless ? "" : undefined}
        >
          <path className="iso-fill" d={paths.fill} />
          {paths.shades.map((d, s) =>
            d ? <path key={s} className="iso-shade" data-shade={s} d={d} /> : null,
          )}
          <path className="iso-top" d={paths.top} />
          {crease !== "none" && paths.crease ? (
            <path className="iso-line iso-crease" data-tone={crease} d={paths.crease} />
          ) : null}
          {crease !== "none" && paths.bevel ? (
            <path className="iso-line iso-bevel" data-tone={crease} d={paths.bevel} />
          ) : null}
          <path className="iso-line iso-edge" data-tone={tone} d={paths.outline} />
        </g>
      );
    }

    // case "ellipse": {
    //   const angle = part.angle ?? 0;
    //   const transform = angle ? `rotate(${angle} ${part.cx} ${part.cy})` : undefined;
    //   const fillCls = FILL_CLASS[part.fill ?? "shade-2"] ?? "";
    //   return (
    //     <ellipse
    //       key={key}
    //       cx={part.cx}
    //       cy={part.cy}
    //       rx={part.rx}
    //       ry={part.ry}
    //       transform={transform}
    //       className={fillCls}
    //     />
    //   );
    // }

    case "poly": {
      const fillCls = FILL_CLASS[part.fill] ?? "iso-fill";
      return <path key={key} className={fillCls} d={part.d} />;
    }

    case "line":
      return (
        <path
          key={key}
          className="iso-line"
          data-tone={part.tone ?? "lo"}
          data-dotted={part.dotted ? "" : undefined}
          d={part.d}
        />
      );

    case "dots":
      return (
        <g key={key} className="iso-dots" data-tone={part.tone ?? "mid"}>
          {part.points.map(([x, y], i) => (
            <circle key={i} cx={x} cy={y} r={part.size ?? 0.6} />
          ))}
        </g>
      );

    // case "ticks":
    //   return <path key={key} className="iso-line" data-tone={part.tone ?? "lo"} d={part.d} />;

    default:
      return null;
  }
}
