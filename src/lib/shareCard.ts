import type { NightPlan } from '../types/skycast';

function seededRand(seed: number): () => number {
  let s = seed % 2147483647;
  if (s <= 0) s += 2147483646;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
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

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

/**
 * Generates and downloads a 1080×1350 shareable night-plan card PNG
 * strictly using only the fields inside the provided NightPlan object.
 */
export async function downloadNightPlanShareCard(plan: NightPlan): Promise<void> {
  if (typeof document !== 'undefined' && document.fonts?.ready) {
    try {
      await document.fonts.ready;
    } catch {
      // Proceed with fallback system fonts if webfont loading fails
    }
  }

  const width = 1080;
  const height = 1350;
  const padX = 76;
  const innerW = width - padX * 2;

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Could not create the share card image in this browser.');
  }

  const serif = '"Cormorant Garamond", Georgia, "Times New Roman", serif';
  const sans = '"Space Grotesk", ui-sans-serif, system-ui, sans-serif';

  // Background midnight sky gradient
  const bg = ctx.createLinearGradient(0, 0, width * 0.35, height);
  bg.addColorStop(0, '#0B1020');
  bg.addColorStop(0.5, '#070A13');
  bg.addColorStop(1, '#04060B');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, width, height);

  // Subtle nebula glow accents
  const auraTop = ctx.createRadialGradient(width * 0.85, height * 0.1, 20, width * 0.85, height * 0.1, 460);
  auraTop.addColorStop(0, 'rgba(212, 175, 106, 0.16)');
  auraTop.addColorStop(0.55, 'rgba(184, 179, 230, 0.06)');
  auraTop.addColorStop(1, 'rgba(5, 7, 11, 0)');
  ctx.fillStyle = auraTop;
  ctx.fillRect(0, 0, width, height);

  const auraBottom = ctx.createRadialGradient(width * 0.16, height * 0.78, 10, width * 0.16, height * 0.78, 420);
  auraBottom.addColorStop(0, 'rgba(120, 115, 205, 0.11)');
  auraBottom.addColorStop(1, 'rgba(5, 7, 11, 0)');
  ctx.fillStyle = auraBottom;
  ctx.fillRect(0, 0, width, height);

  // Deterministic delicate star field
  const rand = seededRand(4219);
  for (let i = 0; i < 165; i++) {
    const sx = rand() * width;
    const sy = rand() * height;
    const sr = rand() < 0.85 ? rand() * 1.15 + 0.35 : rand() * 1.8 + 1.1;
    const sa = rand() * 0.55 + 0.12;
    ctx.globalAlpha = sa;
    ctx.fillStyle = i % 7 === 0 ? '#F2DFB4' : i % 5 === 0 ? '#D7D2F7' : '#F2F4F8';
    ctx.beginPath();
    ctx.arc(sx, sy, sr, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;

  // Decorative outer hairline frame
  drawRoundedRect(ctx, 28, 28, width - 56, height - 56, 30);
  ctx.strokeStyle = 'rgba(242, 244, 248, 0.12)';
  ctx.lineWidth = 1.5;
  ctx.stroke();

  // Header wordmark
  let y = 84;
  ctx.fillStyle = '#D4AF6A';
  ctx.font = `600 18px ${sans}`;
  ctx.fillText('SKYCAST', padX, y);

  ctx.textAlign = 'right';
  ctx.fillStyle = '#B8B3E6';
  ctx.font = `500 16px ${sans}`;
  ctx.fillText('TONIGHT’S VIEWING PLAN', width - padX, y);
  ctx.textAlign = 'left';

  // Decorative shooting star arc in top-right corner
  const mGrad = ctx.createLinearGradient(width - 210, 128, width - 92, 174);
  mGrad.addColorStop(0, 'rgba(184,179,230,0)');
  mGrad.addColorStop(0.65, 'rgba(212,175,106,0.45)');
  mGrad.addColorStop(1, 'rgba(255,250,235,0.92)');
  ctx.strokeStyle = mGrad;
  ctx.lineWidth = 2;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(width - 210, 128);
  ctx.lineTo(width - 92, 174);
  ctx.stroke();
  ctx.fillStyle = '#FFF8E7';
  ctx.beginPath();
  ctx.arc(width - 92, 174, 2.8, 0, Math.PI * 2);
  ctx.fill();

  // Best window line
  y += 58;
  ctx.fillStyle = '#D4AF6A';
  ctx.font = `500 22px ${sans}`;
  const windowLines = wrapText(ctx, `Best window · ${plan.bestWindow}`, innerW, 2);
  for (const line of windowLines) {
    ctx.fillText(line, padX, y);
    y += 30;
  }

  // Main verdict title
  y += 18;
  ctx.fillStyle = '#FFFFFF';
  ctx.font = `500 56px ${serif}`;
  const verdictLines = wrapText(ctx, plan.verdict, innerW, 2);
  for (const line of verdictLines) {
    ctx.fillText(line, padX, y);
    y += 62;
  }

  // Summary paragraph
  y += 8;
  ctx.fillStyle = '#D6DCEA';
  ctx.font = `400 24px ${sans}`;
  const summaryLines = wrapText(ctx, plan.summary, innerW, 3);
  for (const line of summaryLines) {
    ctx.fillText(line, padX, y);
    y += 34;
  }

  // Hairline divider
  y += 20;
  ctx.strokeStyle = 'rgba(242, 244, 248, 0.14)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(padX, y);
  ctx.lineTo(width - padX, y);
  ctx.stroke();

  // Timeline stops (dynamically sized to stay inside the card above footer)
  const stops = plan.stops.slice(0, 4);
  const bringsReserve = plan.whatToBring.length > 0 ? 112 : 0;
  const safetyReserve = plan.safetyNote ? 102 : 0;
  const footerReserve = 56;
  const availableStopsH = Math.max(240, height - y - 34 - bringsReserve - safetyReserve - footerReserve);

  y += 34;
  if (stops.length > 0) {
    const gap = 18;
    const cardH = Math.min(148, Math.max(114, Math.floor((availableStopsH - gap * (stops.length - 1)) / stops.length)));
    const railX = padX + 20;

    // Vertical timeline rail
    const railTop = y + cardH / 2;
    const railBottom = y + (stops.length - 1) * (cardH + gap) + cardH / 2;
    if (stops.length > 1) {
      const railGrad = ctx.createLinearGradient(0, railTop, 0, railBottom);
      railGrad.addColorStop(0, 'rgba(212, 175, 106, 0.85)');
      railGrad.addColorStop(0.55, 'rgba(184, 179, 230, 0.6)');
      railGrad.addColorStop(1, 'rgba(242, 244, 248, 0.25)');
      ctx.strokeStyle = railGrad;
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.moveTo(railX, railTop);
      ctx.lineTo(railX, railBottom);
      ctx.stroke();
    }

    const cardX = padX + 58;
    const cardW = innerW - 58;

    stops.forEach((stop, idx) => {
      const cy = y + cardH / 2;

      // Node glow + numbered circle
      const nodeGlow = ctx.createRadialGradient(railX, cy, 4, railX, cy, 26);
      nodeGlow.addColorStop(0, 'rgba(212, 175, 106, 0.42)');
      nodeGlow.addColorStop(1, 'rgba(212, 175, 106, 0)');
      ctx.fillStyle = nodeGlow;
      ctx.beginPath();
      ctx.arc(railX, cy, 26, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = '#090D16';
      ctx.strokeStyle = '#D4AF6A';
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.arc(railX, cy, 17, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = '#F7E7C0';
      ctx.font = `600 17px ${sans}`;
      ctx.textAlign = 'center';
      ctx.fillText(String(idx + 1), railX, cy + 6);
      ctx.textAlign = 'left';

      // Stop card panel
      drawRoundedRect(ctx, cardX, y, cardW, cardH, 18);
      ctx.fillStyle = 'rgba(13, 18, 32, 0.86)';
      ctx.fill();
      ctx.strokeStyle = 'rgba(242, 244, 248, 0.12)';
      ctx.lineWidth = 1.2;
      ctx.stroke();

      const tx = cardX + 26;
      const tw = cardW - 52;
      ctx.fillStyle = '#B8B3E6';
      ctx.font = `500 18px ${sans}`;
      const timeLine = wrapText(ctx, `${stop.bestTime}  ·  ${stop.whereToLook}`, tw, 1)[0] ?? '';
      ctx.fillText(timeLine, tx, y + 34);

      ctx.fillStyle = '#FFFFFF';
      ctx.font = `500 32px ${serif}`;
      const nameLine = wrapText(ctx, stop.name, tw, 1)[0] ?? stop.name;
      ctx.fillText(nameLine, tx, y + 70);

      ctx.fillStyle = '#C4CBE0';
      ctx.font = `400 18px ${sans}`;
      const tipMax = cardH >= 136 ? 2 : 1;
      const tipLines = wrapText(ctx, stop.tip, tw, tipMax);
      let tipY = y + 98;
      for (const tl of tipLines) {
        ctx.fillText(tl, tx, tipY);
        tipY += 23;
      }

      y += cardH + gap;
    });
    y += 12;
  }

  // What to bring chips
  if (plan.whatToBring.length > 0) {
    let bx = padX;
    let by = height - footerReserve - safetyReserve - 78;
    ctx.fillStyle = '#98A1B8';
    ctx.font = `600 14px ${sans}`;
    ctx.fillText('WHAT TO BRING', padX, by - 14);

    ctx.font = `500 18px ${sans}`;
    for (const item of plan.whatToBring.slice(0, 4)) {
      const label = item.length > 28 ? `${item.slice(0, 27)}…` : item;
      const pillW = Math.min(innerW, ctx.measureText(label).width + 32);
      if (bx + pillW > width - padX) {
        bx = padX;
        by += 44;
        if (by > height - footerReserve - safetyReserve - 16) break;
      }
      drawRoundedRect(ctx, bx, by, pillW, 36, 18);
      ctx.fillStyle = 'rgba(255, 255, 255, 0.06)';
      ctx.fill();
      ctx.strokeStyle = 'rgba(242, 244, 248, 0.14)';
      ctx.lineWidth = 1;
      ctx.stroke();
      ctx.fillStyle = '#E6EAF4';
      ctx.fillText(label, bx + 16, by + 24);
      bx += pillW + 12;
    }
  }

  // Safety note box
  if (plan.safetyNote) {
    const sy = height - footerReserve - 92;
    drawRoundedRect(ctx, padX, sy, innerW, 76, 16);
    ctx.fillStyle = 'rgba(212, 175, 106, 0.08)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(212, 175, 106, 0.28)';
    ctx.lineWidth = 1;
    ctx.stroke();

    ctx.fillStyle = '#F0CC83';
    ctx.font = `400 17px ${sans}`;
    const safeLines = wrapText(ctx, plan.safetyNote, innerW - 44, 2);
    let lineY = sy + 32;
    for (const sl of safeLines) {
      ctx.fillText(sl, padX + 22, lineY);
      lineY += 23;
    }
  }

  // Footer
  ctx.fillStyle = '#7D869E';
  ctx.font = `400 15px ${sans}`;
  ctx.fillText('Created with SKYCAST · Personal Stargazing Guide', padX, height - 42);

  // Convert to PNG blob and download cleanly
  const blob = await new Promise<Blob | null>((resolve) =>
    canvas.toBlob((b) => resolve(b), 'image/png')
  );
  if (!blob) {
    throw new Error('Could not export the share card image.');
  }

  const url = URL.createObjectURL(blob);
  try {
    const link = document.createElement('a');
    link.href = url;
    link.download = 'skycast-night-plan.png';
    document.body.appendChild(link);
    link.click();
    link.remove();
  } finally {
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
}
