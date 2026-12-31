import { CONSTELLATION_LINES } from '../data/starCatalog';
import type { SkyMapObject } from '../types/skycast';

export interface BirthdaySkyPosterData {
  city: string;
  latitude: number;
  longitude: number;
  localDateLabel: string;
  localTimeLabel: string;
  moonPhaseName: string;
  moonPhaseAngleDeg: number;
  moonIlluminationPct: number;
  objects: SkyMapObject[];
  aiDescription: string | null;
}

function wrapText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxLines: number
): string[] {
  const words = text.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return [];
  const lines: string[] = [];
  let current = words[0];

  for (let i = 1; i < words.length; i++) {
    const candidate = `${current} ${words[i]}`;
    if (ctx.measureText(candidate).width <= maxWidth) {
      current = candidate;
    } else {
      lines.push(current);
      if (lines.length === maxLines - 1) {
        let rest = words.slice(i).join(' ');
        while (rest.length > 0 && ctx.measureText(`${rest}…`).width > maxWidth) {
          rest = rest.slice(0, -1).trimEnd();
        }
        lines.push(rest.length < words.slice(i).join(' ').length ? `${rest}…` : rest);
        return lines;
      }
      current = words[i];
    }
  }
  lines.push(current);
  return lines;
}

function drawMoonOnCanvas(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  r: number,
  phaseAngleDeg: number
) {
  const angle = ((phaseAngleDeg % 360) + 360) % 360;
  const rad = (angle * Math.PI) / 180;
  const illum = (1 - Math.cos(rad)) / 2;

  ctx.save();
  // Soft outer aura
  const aura = ctx.createRadialGradient(cx, cy, r * 0.7, cx, cy, r * 1.9);
  aura.addColorStop(0, 'rgba(235, 224, 198, 0.25)');
  aura.addColorStop(1, 'rgba(235, 224, 198, 0)');
  ctx.fillStyle = aura;
  ctx.beginPath();
  ctx.arc(cx, cy, r * 1.9, 0, Math.PI * 2);
  ctx.fill();

  // Clip disk
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.clip();

  // Dark earthshine hemisphere
  const darkGrad = ctx.createRadialGradient(cx - r * 0.2, cy - r * 0.2, 2, cx, cy, r);
  darkGrad.addColorStop(0, '#272E40');
  darkGrad.addColorStop(1, '#0F131F');
  ctx.fillStyle = darkGrad;
  ctx.fillRect(cx - r, cy - r, r * 2, r * 2);

  if (illum > 0.01) {
    const isWaxing = angle <= 180;
    const terminatorRx = Math.abs(Math.cos(rad)) * r;

    ctx.beginPath();
    if (angle > 179 && angle < 181) {
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
    } else {
      const startAngle = -Math.PI / 2;
      const endAngle = Math.PI / 2;
      ctx.arc(cx, cy, r, startAngle, endAngle, !isWaxing);
      const isGibbous = angle > 90 && angle < 270;
      const innerAnticlockwise = isWaxing ? !isGibbous : isGibbous;
      ctx.ellipse(
        cx,
        cy,
        Math.max(0.5, terminatorRx),
        r,
        0,
        endAngle,
        startAngle,
        innerAnticlockwise
      );
      ctx.closePath();
    }

    const litGrad = ctx.createRadialGradient(cx - r * 0.15, cy - r * 0.2, 2, cx, cy, r);
    litGrad.addColorStop(0, '#FAF7EF');
    litGrad.addColorStop(0.6, '#DCD5C4');
    litGrad.addColorStop(1, '#9E9788');
    ctx.fillStyle = litGrad;
    ctx.fill();
  }
  ctx.restore();

  // Fine rim outline
  ctx.strokeStyle = 'rgba(242, 244, 248, 0.22)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.stroke();
}

export async function downloadBirthdaySkyPoster(data: BirthdaySkyPosterData): Promise<void> {
  if (typeof document !== 'undefined' && document.fonts?.ready) {
    try {
      await document.fonts.ready;
    } catch {
      // Fallback system fonts
    }
  }

  const width = 1080;
  const height = 1350;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Could not generate the poster image in this browser.');
  }

  const serif = '"Cormorant Garamond", Georgia, "Times New Roman", serif';
  const sans = '"Space Grotesk", ui-sans-serif, system-ui, sans-serif';

  // Deep midnight gradient
  const bg = ctx.createLinearGradient(0, 0, 0, height);
  bg.addColorStop(0, '#070B16');
  bg.addColorStop(0.5, '#04060D');
  bg.addColorStop(1, '#070912');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, width, height);

  // Outer museum frame
  ctx.strokeStyle = 'rgba(212, 175, 106, 0.34)';
  ctx.lineWidth = 1.5;
  ctx.strokeRect(36, 36, width - 72, height - 72);
  ctx.strokeStyle = 'rgba(242, 244, 248, 0.1)';
  ctx.lineWidth = 1;
  ctx.strokeRect(48, 48, width - 96, height - 96);

  // Subtle top label
  ctx.textAlign = 'center';
  ctx.fillStyle = '#D4AF6A';
  ctx.font = `500 18px ${sans}`;
  ctx.fillText('SKYCAST  ·  THE SKY THAT MOMENT', width / 2, 104);

  // Star dome geometry
  const cx = width / 2;
  const cy = 500;
  const radius = 330;

  const project = (altDeg: number, azDeg: number) => {
    const clamped = Math.max(-2, altDeg);
    const rr = ((90 - clamped) / 90) * radius;
    const theta = ((azDeg - 90) * Math.PI) / 180;
    return {
      x: cx - Math.cos(theta) * rr,
      y: cy + Math.sin(theta) * rr,
    };
  };

  // Dome background
  const domeGrad = ctx.createRadialGradient(cx, cy, 10, cx, cy, radius);
  domeGrad.addColorStop(0, '#121A30');
  domeGrad.addColorStop(0.7, '#070B15');
  domeGrad.addColorStop(1, '#04060C');
  ctx.fillStyle = domeGrad;
  ctx.beginPath();
  ctx.arc(cx, cy, radius, 0, Math.PI * 2);
  ctx.fill();

  // Clip inside dome
  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, radius, 0, Math.PI * 2);
  ctx.clip();

  // Grid rings
  ctx.strokeStyle = 'rgba(242, 244, 248, 0.08)';
  ctx.lineWidth = 1;
  ctx.setLineDash([3, 7]);
  for (const alt of [30, 60]) {
    ctx.beginPath();
    ctx.arc(cx, cy, ((90 - alt) / 90) * radius, 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.setLineDash([]);

  // Constellation lines
  const byId = new Map(data.objects.map((o) => [o.id, o]));
  ctx.strokeStyle = 'rgba(184, 179, 230, 0.42)';
  ctx.lineWidth = 1.25;
  for (const group of CONSTELLATION_LINES) {
    for (const [aId, bId] of group.segments) {
      const a = byId.get(aId);
      const b = byId.get(bId);
      if (!a || !b || (a.altitudeDeg < -4 && b.altitudeDeg < -4)) continue;
      const p1 = project(a.altitudeDeg, a.azimuthDeg);
      const p2 = project(b.altitudeDeg, b.azimuthDeg);
      ctx.beginPath();
      ctx.moveTo(p1.x, p1.y);
      ctx.lineTo(p2.x, p2.y);
      ctx.stroke();
    }
  }

  // Real calculated objects above horizon
  for (const obj of data.objects) {
    if (obj.altitudeDeg < 0) continue;
    const pt = project(obj.altitudeDeg, obj.azimuthDeg);
    const isMajor = obj.type === 'moon' || obj.type === 'sun' || obj.type === 'planet';
    const mag = obj.magnitude ?? 2;
    const r =
      obj.type === 'sun'
        ? 9
        : obj.type === 'moon'
          ? 8.5
          : obj.type === 'planet'
            ? 5.6
            : Math.max(2, Math.min(4.2, 3.8 - mag * 0.55));

    if (isMajor) {
      const g = ctx.createRadialGradient(pt.x, pt.y, 1, pt.x, pt.y, r * 3.4);
      g.addColorStop(0, obj.color);
      g.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.globalAlpha = 0.55;
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, r * 3.4, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha = 1;
    }

    ctx.fillStyle = obj.color;
    ctx.beginPath();
    ctx.arc(pt.x, pt.y, r, 0, Math.PI * 2);
    ctx.fill();

    if (isMajor || mag <= 1.2) {
      ctx.fillStyle = isMajor ? '#FFFFFF' : '#C8D0E4';
      ctx.font = isMajor ? `600 15px ${sans}` : `400 12px ${sans}`;
      ctx.textAlign = 'left';
      ctx.fillText(obj.name, pt.x + r + 6, pt.y + 4);
    }
  }
  ctx.restore();

  // Gold & hairline horizon rings
  ctx.strokeStyle = 'rgba(212, 175, 106, 0.72)';
  ctx.lineWidth = 1.8;
  ctx.beginPath();
  ctx.arc(cx, cy, radius, 0, Math.PI * 2);
  ctx.stroke();

  ctx.strokeStyle = 'rgba(242, 244, 248, 0.14)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.arc(cx, cy, radius + 12, 0, Math.PI * 2);
  ctx.stroke();

  // Compass letters
  ctx.textAlign = 'center';
  ctx.font = `600 18px ${sans}`;
  ctx.fillStyle = '#D4AF6A';
  ctx.fillText('N', cx, cy - radius - 22);
  ctx.fillStyle = '#DCE1EE';
  ctx.fillText('S', cx, cy + radius + 34);
  ctx.fillText('E', cx - radius - 28, cy + 6);
  ctx.fillText('W', cx + radius + 28, cy + 6);

  // Title + date/time/city
  ctx.fillStyle = '#FFFFFF';
  ctx.font = `400 54px ${serif}`;
  ctx.fillText(data.localDateLabel, width / 2, 922);

  ctx.fillStyle = '#D4AF6A';
  ctx.font = `500 22px ${sans}`;
  ctx.fillText(`${data.localTimeLabel}  ·  ${data.city}`, width / 2, 964);

  ctx.fillStyle = '#98A1B8';
  ctx.font = `400 16px ${sans}`;
  const latLabel = `${Math.abs(data.latitude).toFixed(2)}° ${data.latitude >= 0 ? 'N' : 'S'}`;
  const lonLabel = `${Math.abs(data.longitude).toFixed(2)}° ${data.longitude >= 0 ? 'E' : 'W'}`;
  ctx.fillText(`${latLabel}  ·  ${lonLabel}`, width / 2, 994);

  // Divider
  ctx.strokeStyle = 'rgba(242, 244, 248, 0.14)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(140, 1028);
  ctx.lineTo(width - 140, 1028);
  ctx.stroke();

  // Moon phase graphic + caption
  drawMoonOnCanvas(ctx, 196, 1126, 46, data.moonPhaseAngleDeg);
  ctx.textAlign = 'left';
  ctx.fillStyle = '#B8B3E6';
  ctx.font = `500 14px ${sans}`;
  ctx.fillText('MOON PHASE', 268, 1112);
  ctx.fillStyle = '#FFFFFF';
  ctx.font = `400 32px ${serif}`;
  ctx.fillText(data.moonPhaseName, 268, 1148);
  ctx.fillStyle = '#C7CDE0';
  ctx.font = `400 17px ${sans}`;
  ctx.fillText(`${data.moonIlluminationPct}% lit`, 268, 1174);

  // Optional 3-line Gemini description (strictly astronomical facts)
  if (data.aiDescription) {
    ctx.textAlign = 'left';
    ctx.fillStyle = '#DCE1EE';
    ctx.font = `400 19px ${sans}`;
    const lines = wrapText(ctx, data.aiDescription, 460, 4);
    let ly = 1104;
    for (const line of lines) {
      ctx.fillText(line, 512, ly);
      ly += 26;
    }
  } else {
    ctx.textAlign = 'left';
    ctx.fillStyle = '#98A1B8';
    ctx.font = `400 17px ${sans}`;
    ctx.fillText('Calculated from real planetary & lunar ephemeris.', 512, 1134);
  }

  // Footer
  ctx.textAlign = 'center';
  ctx.fillStyle = '#7D869E';
  ctx.font = `400 14px ${sans}`;
  ctx.fillText('SKYCAST  ·  Calculated with astronomy-engine', width / 2, height - 68);

  const blob = await new Promise<Blob | null>((resolve) =>
    canvas.toBlob((b) => resolve(b), 'image/png')
  );
  if (!blob) {
    throw new Error('Could not export the poster PNG.');
  }

  const url = URL.createObjectURL(blob);
  try {
    const link = document.createElement('a');
    link.href = url;
    link.download = `skycast-birthday-sky-${data.localDateLabel.replace(/[^a-zA-Z0-9]+/g, '-').toLowerCase()}.png`;
    document.body.appendChild(link);
    link.click();
    link.remove();
  } finally {
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
}
