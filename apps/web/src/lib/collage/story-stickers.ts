type Context = CanvasRenderingContext2D;

/** Deterministic vector decorations keep preview and PNG export identical. */
export function drawBougainvillea(ctx: Context, width: number, height: number) {
  ctx.save();
  ctx.shadowColor = "#231e1d55";
  ctx.shadowBlur = 15;
  for (let cluster = 0; cluster < 21; cluster++) {
    const x = width * ((cluster * 0.17) % 1.08) - width * 0.04;
    const y = height * (0.025 + (cluster % 4) * 0.029);
    const size = 20 + (cluster % 4) * 6;
    ctx.fillStyle = cluster % 3 === 0 ? "#335f36" : "#577643";
    for (let leaf = 0; leaf < 3; leaf++) {
      ctx.save(); ctx.translate(x, y); ctx.rotate(leaf * 2.1 + cluster * 0.3);
      ctx.beginPath(); ctx.ellipse(size * 0.75, 0, size * 0.76, size * 0.3, 0, 0, Math.PI * 2); ctx.fill(); ctx.restore();
    }
    ctx.fillStyle = cluster % 5 === 0 ? "#fff4ea" : cluster % 2 === 0 ? "#d31968" : "#a90e50";
    for (let petal = 0; petal < 5; petal++) {
      ctx.save(); ctx.translate(x, y); ctx.rotate(petal * Math.PI * 2 / 5);
      ctx.beginPath(); ctx.ellipse(0, -size * 0.55, size * 0.36, size * 0.5, 0, 0, Math.PI * 2); ctx.fill(); ctx.restore();
    }
    ctx.beginPath(); ctx.arc(x, y, size * 0.22, 0, Math.PI * 2);
    ctx.fillStyle = "#e7c864"; ctx.fill();
  }
  ctx.restore();
}

export function drawCamera(ctx: Context, width: number, height: number) {
  const x = width * 0.62, y = height * 0.055, w = width * 0.34, h = height * 0.255;
  ctx.save();
  ctx.translate(x + w / 2, y + h / 2);
  ctx.rotate(0.09);
  ctx.translate(-(x + w / 2), -(y + h / 2));
  ctx.shadowColor = "#16131399"; ctx.shadowBlur = 18; ctx.shadowOffsetY = 10;
  ctx.lineWidth = 22; ctx.strokeStyle = "#25292c";
  ctx.strokeRect(x, y, w, h);
  ctx.shadowColor = "transparent";
  ctx.fillStyle = "#303337"; ctx.fillRect(x, y, w, h * 0.19);
  ctx.fillStyle = "#d1d1c8";
  ctx.fillRect(x + w * 0.05, y + h * 0.025, w * 0.18, h * 0.055);
  ctx.fillRect(x + w * 0.78, y + h * 0.025, w * 0.1, h * 0.055);
  ctx.font = "bold 18px monospace"; ctx.fillText("REC", x + w * 0.32, y + h * 0.13);
  for (let i = 0; i < 3; i++) {
    ctx.beginPath(); ctx.arc(x + w * 0.91, y + h * (0.35 + i * 0.18), 8, 0, Math.PI * 2);
    ctx.fillStyle = "#9ca5a2"; ctx.fill();
  }
  ctx.restore();
}

export function drawTape(ctx: Context, x: number, y: number, width: number, height: number, angle: number) {
  ctx.save();
  ctx.translate(x, y); ctx.rotate(angle);
  ctx.fillStyle = "#e4c79bbf";
  ctx.fillRect(-width / 2, -height / 2, width, height);
  ctx.strokeStyle = "#fff8e877"; ctx.lineWidth = 2;
  for (let stripe = -width / 2 + 12; stripe < width / 2; stripe += 15) {
    ctx.beginPath(); ctx.moveTo(stripe, -height / 2); ctx.lineTo(stripe + height * 0.5, height / 2); ctx.stroke();
  }
  ctx.restore();
}
