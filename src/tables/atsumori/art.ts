// 檯面底圖：以 canvas 程序化繪製的浮世繪風格圖案（青海波、霞、松、雪）。
// 呼叫時 ctx 已設為區塊座標（1 單位 = 1 cm，y 朝上），範圍 x∈[-26,26]、y∈[-4, 區塊高度]。

type G = CanvasRenderingContext2D;

const SERIF = '"Shippori Mincho B1", "Noto Serif TC", serif';

function rand(seed: number) {
  let s = seed;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

export function text(g: G, str: string, x: number, y: number, size: number, color: string, vertical = false) {
  g.save();
  g.translate(x, y);
  g.scale(1, -1);
  g.fillStyle = color;
  g.font = `700 ${size}px ${SERIF}`;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  if (vertical) {
    [...str].forEach((ch, i) => g.fillText(ch, 0, (i - (str.length - 1) / 2) * size * 1.05));
  } else g.fillText(str, 0, 0);
  g.restore();
}

function washi(g: G, base: string, seed: number, top: number) {
  g.fillStyle = base;
  g.fillRect(-30, -6, 60, top + 10);
  const r = rand(seed);
  g.lineWidth = 0.04;
  for (let i = 0; i < 11 * top; i++) {
    const x = -27 + r() * 54;
    const y = -5 + r() * (top + 8);
    const a = r() * Math.PI;
    const l = 0.4 + r() * 1.6;
    g.strokeStyle = r() < 0.5 ? 'rgba(255,255,255,0.10)' : 'rgba(60,40,20,0.07)';
    g.beginPath();
    g.moveTo(x, y);
    g.quadraticCurveTo(x + Math.cos(a) * l * 0.5 + r() * 0.3, y + Math.sin(a) * l * 0.5, x + Math.cos(a) * l, y + Math.sin(a) * l);
    g.stroke();
  }
}

function seigaiha(g: G, y0: number, y1: number, color: string, line: string) {
  g.fillStyle = color;
  g.fillRect(-30, y0, 60, y1 - y0);
  const R = 2.4;
  g.lineWidth = 0.18;
  for (let row = 0, y = y1; y > y0 - R; row++, y -= R * 0.5) {
    for (let x = -30 + (row % 2) * R; x < 30 + R; x += R * 2) {
      for (let k = 4; k >= 1; k--) {
        g.beginPath();
        g.arc(x, y, (R * k) / 4, Math.PI, 0, true);
        g.fillStyle = k === 4 ? color : 'transparent';
        if (k === 4) g.fill();
        g.strokeStyle = line;
        g.stroke();
      }
    }
  }
}

function kasumi(g: G, y: number, w: number, x: number, color: string) {
  g.fillStyle = color;
  g.beginPath();
  const h = 2.2;
  g.moveTo(x - w / 2 + h, y);
  g.lineTo(x + w / 2 - h, y);
  g.arc(x + w / 2 - h, y + h / 2, h / 2, -Math.PI / 2, Math.PI / 2);
  g.lineTo(x - w / 2 + h, y + h);
  g.arc(x - w / 2 + h, y + h / 2, h / 2, Math.PI / 2, (3 * Math.PI) / 2);
  g.fill();
}

function pine(g: G, x: number, y: number, s: number, color: string) {
  g.strokeStyle = color;
  g.fillStyle = color;
  g.lineWidth = 0.6 * s;
  g.beginPath();
  g.moveTo(x, y);
  g.bezierCurveTo(x + 2 * s, y + 4 * s, x - 2 * s, y + 7 * s, x + 1 * s, y + 11 * s);
  g.stroke();
  for (const [dx, dy, w] of [
    [1, 11, 6],
    [-2, 8, 5],
    [2.5, 6, 4.5],
  ]) {
    g.beginPath();
    g.ellipse(x + dx * s, y + dy * s, w * s * 0.5, 1.1 * s, 0, 0, Math.PI * 2);
    g.fill();
  }
}

function ship(g: G, x: number, y: number, s: number) {
  g.fillStyle = '#2b2420';
  g.beginPath();
  g.moveTo(x - 2.4 * s, y);
  g.lineTo(x + 2.4 * s, y);
  g.lineTo(x + 1.8 * s, y - 0.8 * s);
  g.lineTo(x - 1.8 * s, y - 0.8 * s);
  g.fill();
  g.fillRect(x - 0.08 * s, y, 0.16 * s, 3.4 * s);
  g.fillStyle = '#b3342a';
  g.fillRect(x - 1.1 * s, y + 0.9 * s, 2.2 * s, 2.2 * s);
}

function frameBorder(g: G, color: string, top: number) {
  g.strokeStyle = color;
  g.lineWidth = 0.35;
  g.strokeRect(-25.6, -3.6, 51.2, top + 3.2);
}

export function artA(g: G) {
  const top = 152;
  washi(g, '#ead9b4', 11, top);
  // 海：越往上越深，遠方是平家的船
  const sea = g.createLinearGradient(0, 40, 0, top);
  sea.addColorStop(0, '#2c4f7c');
  sea.addColorStop(1, '#101c36');
  seigaiha(g, 36, top + 2, '#24426b', 'rgba(220,230,240,0.35)');
  g.fillStyle = sea;
  g.globalAlpha = 0.45;
  g.fillRect(-30, 36, 60, top - 34);
  g.globalAlpha = 1;
  // 夕陽與船
  g.fillStyle = '#c8442f';
  g.beginPath();
  g.arc(4, 138, 3.6, 0, Math.PI * 2);
  g.fill();
  ship(g, 13, 132, 0.9);
  ship(g, 17, 140, 0.7);
  ship(g, -12, 137, 0.6);
  ship(g, 2, 86, 0.8);
  // 浪頭（白泡）
  g.fillStyle = '#f3ecdc';
  for (const y of [36, 88]) {
    for (let x = -27; x < 27; x += 3) {
      g.beginPath();
      g.arc(x, y, y === 36 ? 1.6 : 1, 0, Math.PI, true);
      g.fill();
    }
  }
  // 沙灘
  g.fillStyle = '#e3c98f';
  g.fillRect(-30, -6, 60, 41);
  const r = rand(5);
  g.fillStyle = 'rgba(120,80,30,0.25)';
  for (let i = 0; i < 400; i++) g.fillRect(-27 + r() * 54, -5 + r() * 40, 0.15, 0.15);
  pine(g, -21, 26, 0.9, '#3d4a32');
  kasumi(g, 30, 22, 10, 'rgba(214,104,82,0.55)');
  kasumi(g, 94, 18, -14, 'rgba(214,104,82,0.4)');
  text(g, '須磨', 15, 22, 7, 'rgba(60,40,30,0.22)', true);
  // 斜坡入口的引導
  text(g, '入海', 8, 56, 3, 'rgba(240,230,210,0.8)');
  frameBorder(g, '#7a2f22', top);
}

/** 高台「沖」：深海 */
export function deckOki(g: G) {
  seigaiha(g, 98, 130, '#173253', 'rgba(220,230,240,0.3)');
  text(g, '沖', -13, 124.5, 4, 'rgba(240,230,210,0.55)');
}

export function artB(g: G) {
  washi(g, '#e8d6ad', 23, 82);
  seigaiha(g, 70, 84, '#2a4a74', 'rgba(220,230,240,0.3)');
  g.fillStyle = '#f3ecdc';
  for (let x = -27; x < 27; x += 3) {
    g.beginPath();
    g.arc(x, 70, 1.5, 0, Math.PI, true);
    g.fill();
  }
  // 決鬥圈
  g.strokeStyle = 'rgba(160,40,30,0.55)';
  g.lineWidth = 0.5;
  g.beginPath();
  g.arc(0, 44, 15, 0, Math.PI * 2);
  g.stroke();
  g.fillStyle = 'rgba(190,60,40,0.12)';
  g.fill();
  text(g, '組討', 0, 44, 11, 'rgba(40,25,20,0.16)', true);
  pine(g, -22, 50, 0.8, '#3d4a32');
  pine(g, 21, 52, 0.7, '#3d4a32');
  // 左右靶的引導箭
  g.fillStyle = 'rgba(30,70,140,0.5)';
  text(g, '助', -13, 24, 3.2, 'rgba(30,70,140,0.7)');
  text(g, '斬', 13, 24, 3.2, 'rgba(160,40,30,0.75)');
  kasumi(g, 14, 30, 0, 'rgba(214,104,82,0.4)');
  frameBorder(g, '#7a2f22', 82);
}

export function artC(g: G) {
  const top = 142;
  washi(g, '#1f2b49', 37, top);
  const sky = g.createLinearGradient(0, 0, 0, top);
  sky.addColorStop(0, 'rgba(10,15,35,0.6)');
  sky.addColorStop(1, 'rgba(50,70,120,0.3)');
  g.fillStyle = sky;
  g.fillRect(-30, -6, 60, top + 10);
  // 新月
  g.fillStyle = '#f1e6c4';
  g.beginPath();
  g.arc(-12, 122, 3.2, 0, Math.PI * 2);
  g.fill();
  g.fillStyle = '#1f2b49';
  g.beginPath();
  g.arc(-10.8, 122.8, 3, 0, Math.PI * 2);
  g.fill();
  kasumi(g, 104, 22, -12, 'rgba(200,160,70,0.3)');
  kasumi(g, 56, 26, -8, 'rgba(200,160,70,0.35)');
  kasumi(g, 30, 34, 6, 'rgba(200,160,70,0.3)');
  kasumi(g, 18, 22, -10, 'rgba(200,160,70,0.25)');
  // 火把
  const r = rand(9);
  for (let i = 0; i < 26; i++) {
    g.fillStyle = `rgba(240,${120 + r() * 60},60,${0.4 + r() * 0.4})`;
    g.beginPath();
    g.arc(-22 + r() * 44, 3 + r() * 10, 0.25 + r() * 0.3, 0, Math.PI * 2);
    g.fill();
  }
  text(g, '三途', 0, 40, 10, 'rgba(240,230,200,0.12)', true);
  // 「影」斜坡入口的金線
  g.strokeStyle = 'rgba(220,180,90,0.6)';
  g.lineWidth = 0.25;
  g.setLineDash([0.8, 0.6]);
  g.beginPath();
  g.moveTo(3, 14);
  g.lineTo(-8.5, 60);
  g.stroke();
  g.setLineDash([]);
  text(g, '影', -9, 57, 3, 'rgba(240,220,160,0.85)');
  frameBorder(g, '#c9a24a', top);
}

/** 高台「闇」 */
export function deckYami(g: G) {
  kasumi(g, 118, 14, 8, 'rgba(200,160,70,0.25)');
  text(g, '闇', 8, 122, 4, 'rgba(240,220,160,0.4)');
}

export function artD(g: G) {
  const top = 152;
  washi(g, '#d9dde0', 41, top);
  const sky = g.createLinearGradient(0, 20, 0, top);
  sky.addColorStop(0, 'rgba(120,140,165,0.15)');
  sky.addColorStop(1, 'rgba(50,65,95,0.6)');
  g.fillStyle = sky;
  g.fillRect(-30, -6, 60, top + 10);
  // 山
  g.fillStyle = 'rgba(60,70,90,0.35)';
  g.beginPath();
  g.moveTo(-26, 70);
  g.lineTo(-12, 96);
  g.lineTo(-2, 82);
  g.lineTo(10, 118);
  g.lineTo(26, 88);
  g.lineTo(26, 70);
  g.fill();
  // 最上方的寺院屋頂（滾道就在簷下）
  g.fillStyle = '#2d2a2e';
  g.beginPath();
  g.moveTo(-20, 136);
  g.quadraticCurveTo(-10, 138, -5, 143);
  g.lineTo(5, 143);
  g.quadraticCurveTo(10, 138, 20, 136);
  g.lineTo(20, 134.5);
  g.lineTo(-20, 134.5);
  g.fill();
  g.fillStyle = '#a8322a';
  g.fillRect(-16, 128, 1, 6.5);
  g.fillRect(15, 128, 1, 6.5);
  // 梅枝
  g.strokeStyle = '#3a2a22';
  g.lineWidth = 0.6;
  g.beginPath();
  g.moveTo(26, 30);
  g.bezierCurveTo(18, 32, 16, 38, 10, 37);
  g.moveTo(18, 33);
  g.quadraticCurveTo(16, 28, 12, 27);
  g.stroke();
  g.fillStyle = '#e59aa0';
  for (const [x, y] of [
    [11, 37],
    [14, 36.5],
    [12.5, 27.5],
    [17, 33.5],
    [20, 31.5],
  ]) {
    g.beginPath();
    g.arc(x, y, 0.8, 0, Math.PI * 2);
    g.fill();
  }
  // 雪
  const r = rand(77);
  g.fillStyle = 'rgba(255,255,255,0.85)';
  for (let i = 0; i < 280; i++) {
    g.beginPath();
    g.arc(-26 + r() * 52, -4 + r() * (top + 4), 0.12 + r() * 0.22, 0, Math.PI * 2);
    g.fill();
  }
  text(g, '發心', -14, 30, 8, 'rgba(40,40,60,0.18)', true);
  text(g, '山道', -8, 56, 3, 'rgba(40,40,60,0.75)');
  frameBorder(g, '#2d2a2e', top);
}

/** 高台「山門」 */
export function deckSanmon(g: G) {
  g.fillStyle = '#a8322a';
  g.fillRect(7.5, 104, 0.8, 8);
  g.fillRect(19.7, 104, 0.8, 8);
  g.fillRect(6.8, 111.2, 14.4, 0.9);
  text(g, '山門', 14, 108, 2.6, 'rgba(250,235,210,0.6)');
}
