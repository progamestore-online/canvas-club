// All mark geometry is normalized to a one-unit stamp. Pointer input only
// positions and turns these motifs. The brush never draws a raw pointer path.
const pigments = {
  cream: [255, 240, 208],
  amber: [241, 172, 65],
  rose: [218, 107, 85],
  teal: [85, 177, 168],
  ink: [28, 28, 55],
};

function readColor(hex) {
  const value = Number.parseInt(hex.slice(1), 16);
  return [value >> 16, (value >> 8) & 255, value & 255];
}

function mix(color, other, ratio) {
  const channels = color.map((channel, index) => Math.round(channel + (other[index] - channel) * ratio));
  return `rgb(${channels.join(' ')})`;
}

function generator(seed) {
  let state = seed >>> 0;
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

function ellipse(ctx, x, y, rx, ry, angle, fill) {
  ctx.fillStyle = fill;
  ctx.beginPath();
  ctx.ellipse(x, y, rx, ry, angle, 0, Math.PI * 2);
  ctx.fill();
}

function polygon(ctx, points, fill) {
  ctx.fillStyle = fill;
  ctx.beginPath();
  ctx.moveTo(...points[0]);
  for (const point of points.slice(1)) ctx.lineTo(...point);
  ctx.closePath();
  ctx.fill();
}

function organicPath(ctx, random, radius, count = 9) {
  const points = Array.from({ length: count }, (_, index) => {
    const angle = 2 * Math.PI * index / count;
    const reach = radius * (.77 + random() * .23);
    return [Math.cos(angle) * reach, Math.sin(angle) * reach];
  });
  const [endX, endY] = points.at(-1);
  const [startX, startY] = points[0];
  ctx.beginPath();
  ctx.moveTo((endX + startX) / 2, (endY + startY) / 2);
  points.forEach(([x, y], index) => {
    const [nextX, nextY] = points[(index + 1) % count];
    ctx.quadraticCurveTo(x, y, (x + nextX) / 2, (y + nextY) / 2);
  });
  ctx.closePath();
}

// A loaded bristle bundle leaves a sculpted edge and several curved ridges.
function brushLoad(ctx, color, random) {
  const bend = .13 + random() * .14;
  const width = .055 + random() * .027;
  ctx.beginPath();
  ctx.moveTo(-.42, .035);
  ctx.bezierCurveTo(-.14, -.14 - bend, .21, -.13 - bend, .44, -.045);
  ctx.bezierCurveTo(.28, -.10, -.06, -.04 - bend, -.34, .095);
  ctx.quadraticCurveTo(-.43, .105, -.42, .035);
  ctx.closePath();
  ctx.fillStyle = mix(color, pigments.ink, .32);
  ctx.fill();
  ctx.save();
  ctx.clip();
  ctx.lineCap = 'round';
  for (let ridge = 0; ridge < 10; ridge++) {
    const offset = width * (ridge - 2) / 4;
    const neighbor = ridge < 2 ? pigments.ink : ridge === 4 ? pigments.amber : pigments.cream;
    ctx.strokeStyle = mix(color, neighbor, .12 + random() * .49);
    ctx.lineWidth = .006 + random() * .015;
    ctx.beginPath();
    ctx.moveTo(-.40 + random() * .075, .06 + offset);
    ctx.bezierCurveTo(-.12, -.1 - bend + offset, .20, -.11 - bend + offset, .40, -.055 + offset);
    ctx.stroke();
  }
  ctx.restore();
}

function impasto(ctx, color, random) {
  const layers = [[.0, .28, .08], [-.02, .10, -.12], [.02, -.075, .15], [.01, -.23, -.17]];
  for (const [x, y, angle] of layers) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(angle + (random() - .5) * .25);
    ctx.scale(.78 + random() * .28, .83 + random() * .19);
    brushLoad(ctx, color, random);
    ctx.restore();
  }
}

function knife(ctx, color, random) {
  for (let index = 0; index < 4; index++) {
    const y = (index - 1.5) * .155;
    const left = -.29 - random() * .14;
    const right = .26 + random() * .16;
    const peak = y - .12 - random() * .06;
    const tip = [right, y - .095];
    const pigment = index % 2 === 0 ? pigments.cream : pigments.teal;
    polygon(ctx, [[left, y + .095], [left + .105, peak], tip, [right - .09, y + .06], [.02, y + .113]], mix(color, pigments.ink, .16 + random() * .29));
    polygon(ctx, [[left + .105, peak], tip, [right - .09, y + .043], [left + .013, y + .065]], mix(color, pigment, .32 + random() * .38));
    polygon(ctx, [[left + .12, peak + .009], [right - .03, y - .081], [left + .145, peak + .032]], mix(color, pigments.cream, .81));
    for (let scrape = 0; scrape < 3; scrape++) {
      ellipse(ctx, left + .11 + random() * .48, y + random() * .062, .022 + random() * .067, .004, -.13, mix(color, pigments.cream, .45));
    }
  }
}

function impressionism(ctx, color, random) {
  const neighbors = [pigments.cream, pigments.rose, pigments.amber, pigments.teal, pigments.ink];
  for (let index = 0; index < 22; index++) {
    const angle = index * 2.39996;
    const distance = Math.sqrt(index / 22) * (.37 + random() * .12);
    const x = Math.cos(angle) * distance;
    const y = Math.sin(angle) * distance * .82;
    const size = .025 + random() * .065;
    const turn = (random() - .5) * 2.2;
    const neighbor = neighbors[index % neighbors.length];
    ellipse(ctx, x, y, size, size * .65, turn, mix(color, neighbor, .22 + random() * .61));
    ellipse(ctx, x - .008, y - .012, size * .68, size * .36, turn, mix(color, pigments.cream, .28 + random() * .43));
  }
}

function watercolor(ctx, color, random) {
  // Overlapping transparent puddles, dark tide marks, and pigment granulation.
  for (let pass = 0; pass < 5; pass++) {
    ctx.save();
    const radius = .19 + random() * .145;
    const angle = 2.4 * pass;
    ctx.translate(Math.cos(angle) * .125, Math.sin(angle) * .125);
    organicPath(ctx, random, radius);
    const hue = mix(color, pass % 2 ? pigments.teal : pigments.rose, .08 + random() * .3);
    const wash = ctx.createRadialGradient(-radius * .13, -radius * .14, 0, 0, 0, radius);
    wash.addColorStop(0, hue);
    wash.addColorStop(.59, mix(color, pigments.cream, .24));
    wash.addColorStop(1, hue);
    ctx.globalAlpha = .24;
    ctx.fillStyle = wash;
    ctx.fill();
    ctx.globalAlpha = .21;
    ctx.strokeStyle = mix(color, pigments.ink, .19);
    ctx.lineWidth = .012;
    ctx.stroke();
    ctx.clip();
    for (let grain = 0; grain < 30; grain++) {
      const scatter = random() * Math.PI * 2;
      const distance = Math.sqrt(random()) * radius;
      const size = .0015 + random() * .005;
      ellipse(ctx, Math.cos(scatter) * distance, Math.sin(scatter) * distance, size, size * .63, scatter, hue);
    }
    ctx.restore();
  }
}

function ornament(ctx, color, random) {
  const petalCount = random() > .52 ? 8 : 10;
  const gold = mix(color, pigments.amber, .52);
  const shadow = mix(color, pigments.ink, .5);
  const light = mix(color, pigments.cream, .72);
  for (let petal = 0; petal < petalCount; petal++) {
    ctx.save();
    ctx.rotate(petal * 2 * Math.PI / petalCount);
    ctx.fillStyle = shadow;
    ctx.beginPath();
    ctx.moveTo(.083, 0);
    ctx.bezierCurveTo(.24, -.20, .45, -.064, .46, 0);
    ctx.bezierCurveTo(.40, .081, .21, .133, .083, 0);
    ctx.fill();
    ctx.fillStyle = gold;
    ctx.beginPath();
    ctx.moveTo(.122, -.002);
    ctx.bezierCurveTo(.26, -.15, .415, -.052, .425, -.007);
    ctx.bezierCurveTo(.365, .032, .24, .043, .122, -.002);
    ctx.fill();
    ellipse(ctx, .294, -.032, .074, .014, .057, light);
    ellipse(ctx, .386, .097, .015, .015, 0, gold);
    ctx.restore();
  }
  ellipse(ctx, 0, 0, .078, .078, 0, shadow);
  ellipse(ctx, -.008, -.008, .052, .052, 0, gold);
  ellipse(ctx, -.017, -.021, .022, .017, -.48, light);
}

function mosaic(ctx, color, random) {
  const accents = [pigments.cream, pigments.teal, pigments.rose, pigments.amber];
  for (let row = -2; row <= 2; row++) {
    for (let col = -2; col <= 2; col++) {
      if (row * row + col * col > 5) continue;
      const size = .072 + random() * .014;
      const x = col * .173 + (random() - .5) * .022;
      const y = row * .165 + (random() - .5) * .021;
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate((random() - .5) * .41);
      const points = [[-size, -size * .86], [size * .95, -size], [size, size * .81], [-size * .88, size]];
      polygon(ctx, points, mix(color, pigments.ink, .49));
      const accent = accents[(row + col + 8) % accents.length];
      polygon(ctx, points.map(([u, v]) => [u * .87 - .008, v * .87 - .008]), mix(color, accent, random() * .73));
      polygon(ctx, [[-size * .76, -size * .73], [size * .74, -size * .81], [-size * .59, -size * .51]], mix(color, pigments.cream, .83));
      ctx.restore();
    }
  }
}

function marbling(ctx, color, random) {
  ctx.save();
  organicPath(ctx, random, .54, 11);
  ctx.fillStyle = mix(color, pigments.cream, .44);
  ctx.fill();
  ctx.clip();
  const veins = [pigments.ink, pigments.cream, pigments.teal, pigments.amber, pigments.cream];
  for (let band = 0; band < 14; band++) {
    const y = -.62 + band * .087;
    const wide = .01 + random() * .08;
    ctx.fillStyle = mix(color, veins[band % veins.length], .1 + random() * .74);
    ctx.beginPath();
    ctx.moveTo(-.60, y);
    ctx.bezierCurveTo(-.20, y - .325, .04, y + .355, .60, y - .10);
    ctx.bezierCurveTo(.05, y + .355 + wide, -.20, y - .32 + wide, -.60, y + wide);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();
}

function cutPaper(ctx, color, random) {
  const tints = [pigments.ink, pigments.teal, pigments.rose, pigments.cream, pigments.amber];
  for (let piece = 0; piece < 7; piece++) {
    const angle = piece * Math.PI * 2 / 7;
    ctx.save();
    ctx.rotate(angle);
    ctx.translate(.22 + random() * .075, 0);
    ctx.rotate((random() - .5) * 1.35);
    const points = [[-.19, -.05], [-.08, -.107], [.117, -.064], [.185, .031], [.09, .097], [-.075, .074]];
    polygon(ctx, points.map(([x, y]) => [x + .011, y + .016]), mix(color, pigments.ink, .68));
    polygon(ctx, points, mix(color, tints[piece % tints.length], .35 + random() * .40));
    for (let fibre = 0; fibre < 8; fibre++) {
      ellipse(ctx, (random() - .5) * .2, (random() - .5) * .075, .008 + random() * .01, .0018, angle, mix(color, pigments.cream, .55));
    }
    ctx.restore();
  }
}

// A loaded sumi brush sweeps from a wet, broad heel to a tapered tip, then
// breaks into dry bristle streaks and a few flicked droplets.
function sumie(ctx, color, random) {
  const ink = mix(color, pigments.ink, .62);
  const deep = mix(color, pigments.ink, .82);
  const sweep = (offset, scale) => {
    ctx.beginPath();
    ctx.moveTo(-.46, offset - .11 * scale);
    ctx.bezierCurveTo(-.22, offset - .2 * scale, .08, offset - .17 * scale, .47, offset - .015 * scale);
    ctx.bezierCurveTo(.2, offset + .015 * scale, -.05, offset + .13 * scale, -.4, offset + .12 * scale);
    ctx.quadraticCurveTo(-.49, offset + .01 * scale, -.46, offset - .11 * scale);
    ctx.closePath();
  };
  ctx.save();
  ctx.rotate((random() - .5) * .18);
  sweep(.01, 1.12);
  ctx.fillStyle = mix(color, pigments.ink, .38);
  ctx.globalAlpha = .35;
  ctx.fill();
  ctx.globalAlpha = 1;
  sweep(0, 1);
  ctx.fillStyle = ink;
  ctx.fill();
  ctx.save();
  ctx.clip();
  // Dry-brush streaks: gaps where the bristles ran out of ink near the tip.
  ctx.lineCap = 'round';
  for (let streak = 0; streak < 9; streak++) {
    const offset = -.1 + streak * .026 + (random() - .5) * .008;
    const start = -.05 + random() * .18;
    ctx.strokeStyle = streak % 3 === 0 ? mix(color, pigments.cream, .5) : deep;
    ctx.globalAlpha = streak % 3 === 0 ? .55 : .7;
    ctx.lineWidth = .004 + random() * .009;
    ctx.beginPath();
    ctx.moveTo(start, offset + .07);
    ctx.bezierCurveTo(start + .14, offset - .02, .3, offset - .05, .45 + random() * .03, offset - .012);
    ctx.stroke();
  }
  ctx.globalAlpha = .5;
  ctx.strokeStyle = mix(color, pigments.cream, .22);
  ctx.lineWidth = .018;
  ctx.beginPath();
  ctx.moveTo(-.4, -.07);
  ctx.bezierCurveTo(-.2, -.15, .06, -.14, .3, -.06);
  ctx.stroke();
  ctx.restore();
  ctx.globalAlpha = 1;
  for (let drop = 0; drop < 7; drop++) {
    const x = .2 + random() * .3;
    const y = .14 + random() * .26;
    const size = .006 + random() * .016;
    ellipse(ctx, x, y, size * (1 + random()), size, (random() - .5) * 1.2, drop % 3 ? ink : deep);
  }
  for (let drop = 0; drop < 3; drop++) {
    ellipse(ctx, -.36 - random() * .1, -.2 - random() * .16, .005 + random() * .01, .005 + random() * .008, 0, ink);
  }
  ctx.restore();
}

// A relief block prints a solid inked shape; the gouge carves pale grooves
// through it, with hatched cuts opening the lighter passages.
function linocut(ctx, color, random) {
  const block = mix(color, pigments.ink, .42);
  const paper = mix(color, pigments.cream, .9);
  const outline = () => {
    ctx.beginPath();
    ctx.moveTo(-.44, -.2);
    ctx.lineTo(-.3, -.36);
    ctx.lineTo(.12, -.4);
    ctx.lineTo(.42, -.26);
    ctx.lineTo(.46, .1);
    ctx.lineTo(.28, .36);
    ctx.lineTo(-.14, .4);
    ctx.lineTo(-.4, .24);
    ctx.closePath();
  };
  const turn = (random() - .5) * .12;
  ctx.save();
  ctx.rotate(turn);
  outline();
  ctx.fillStyle = block;
  ctx.fill();
  ctx.clip();
  ctx.lineCap = 'round';
  // Broad gouge sweeps carved across the block.
  for (let groove = 0; groove < 4; groove++) {
    const y = -.3 + groove * .19 + (random() - .5) * .03;
    ctx.strokeStyle = paper;
    ctx.lineWidth = .028 + random() * .022;
    ctx.beginPath();
    ctx.moveTo(-.5, y + .12);
    ctx.quadraticCurveTo(-.05, y - .16 - random() * .06, .5, y + .04);
    ctx.stroke();
  }
  // Fine hatching carved between the grooves.
  ctx.lineWidth = .007;
  ctx.strokeStyle = mix(color, pigments.cream, .78);
  for (let cut = 0; cut < 16; cut++) {
    const x = -.46 + cut * .06 + random() * .012;
    const top = .02 + random() * .08;
    ctx.beginPath();
    ctx.moveTo(x, top);
    ctx.lineTo(x + .07, top + .2 + random() * .12);
    ctx.stroke();
  }
  // Speckled unprinted flecks left by the block grain.
  for (let fleck = 0; fleck < 26; fleck++) {
    ellipse(ctx, (random() - .5) * .9, (random() - .5) * .8, .004 + random() * .008, .003 + random() * .005, random() * 3, paper);
  }
  ctx.restore();
  ctx.save();
  ctx.rotate(turn);
  ctx.strokeStyle = mix(color, pigments.ink, .7);
  ctx.lineWidth = .012;
  ctx.beginPath();
  ctx.moveTo(-.44, -.2);
  ctx.lineTo(-.3, -.36);
  ctx.lineTo(.12, -.4);
  ctx.lineTo(.42, -.26);
  ctx.stroke();
  ctx.restore();
}

// Soft smudged graphite underbody crossed by layered hatching strokes and
// velvety grain.
function charcoal(ctx, color, random) {
  const graphite = mix(color, pigments.ink, .66);
  const smudge = ctx.createRadialGradient(0, 0, .04, 0, 0, .5);
  smudge.addColorStop(0, mix(color, pigments.ink, .5));
  smudge.addColorStop(1, mix(color, pigments.ink, .2));
  ctx.save();
  ctx.globalAlpha = .28;
  organicPath(ctx, random, .5, 10);
  ctx.fillStyle = smudge;
  ctx.fill();
  ctx.globalAlpha = 1;
  ctx.lineCap = 'round';
  const layers = [[-.62, 11], [.58, 9], [-1.25, 6]];
  for (const [tilt, count] of layers) {
    ctx.save();
    ctx.rotate(tilt + (random() - .5) * .12);
    for (let line = 0; line < count; line++) {
      const y = (line - (count - 1) / 2) * .062 + (random() - .5) * .012;
      const reach = .4 * Math.sqrt(Math.max(.08, 1 - (y / .36) ** 2));
      ctx.strokeStyle = line % 3 === 1 ? mix(color, pigments.ink, .45) : graphite;
      ctx.globalAlpha = .55 + random() * .4;
      ctx.lineWidth = .008 + random() * .012;
      ctx.beginPath();
      ctx.moveTo(-reach + random() * .04, y + .02);
      ctx.quadraticCurveTo(0, y - .025 - random() * .02, reach - random() * .04, y - .015);
      ctx.stroke();
    }
    ctx.restore();
  }
  ctx.globalAlpha = .55;
  for (let grain = 0; grain < 70; grain++) {
    const angle = random() * Math.PI * 2;
    const distance = Math.sqrt(random()) * .46;
    const size = .002 + random() * .006;
    ellipse(ctx, Math.cos(angle) * distance, Math.sin(angle) * distance, size * 1.6, size, angle, grain % 4 ? graphite : mix(color, pigments.ink, .3));
  }
  ctx.restore();
}

// Jewel-toned glass pieces separated by dark lead cames, each lit from the
// upper left with a bright transmitted highlight.
function stainedGlass(ctx, color, random) {
  const lead = mix(color, pigments.ink, .86);
  const jewels = [pigments.amber, pigments.rose, pigments.teal, pigments.cream];
  const pieces = [[[-.07, -.05], [.06, -.08], [.09, .05], [-.03, .09], [-.1, .03]]];
  for (let ring = 0; ring < 2; ring++) {
    const inner = .12 + ring * .17;
    const outer = inner + .16 + random() * .02;
    const count = 6 + ring * 3;
    const twist = random() * .6;
    for (let piece = 0; piece < count; piece++) {
      const a0 = twist + piece * 2 * Math.PI / count;
      const a1 = twist + (piece + 1) * 2 * Math.PI / count;
      const mid = (a0 + a1) / 2;
      const wobble = .92 + random() * .12;
      pieces.push([
        [Math.cos(a0) * inner, Math.sin(a0) * inner * .9],
        [Math.cos(a0) * outer * .97, Math.sin(a0) * outer * .87],
        [Math.cos(mid) * outer * wobble, Math.sin(mid) * outer * .9 * wobble],
        [Math.cos(a1) * outer * .97, Math.sin(a1) * outer * .87],
        [Math.cos(a1) * inner, Math.sin(a1) * inner * .9],
      ]);
    }
  }
  ellipse(ctx, 0, 0, .49, .45, 0, lead);
  pieces.forEach((points, index) => {
    const cx = points.reduce((sum, [x]) => sum + x, 0) / points.length;
    const cy = points.reduce((sum, [, y]) => sum + y, 0) / points.length;
    const inset = points.map(([x, y]) => [cx + (x - cx) * .82, cy + (y - cy) * .82]);
    const jewel = jewels[index % jewels.length];
    const glass = mix(color, jewel, index === 0 ? .18 : .3 + random() * .45);
    polygon(ctx, inset, glass);
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(...inset[0]);
    for (const point of inset.slice(1)) ctx.lineTo(...point);
    ctx.closePath();
    ctx.clip();
    const glow = ctx.createRadialGradient(cx - .04, cy - .04, 0, cx, cy, .16);
    glow.addColorStop(0, mix(color, pigments.cream, .78));
    glow.addColorStop(1, glass);
    ctx.globalAlpha = .62;
    ctx.fillStyle = glow;
    ctx.fillRect(cx - .2, cy - .2, .4, .4);
    ctx.globalAlpha = .8;
    ellipse(ctx, cx - .025, cy - .03, .03, .009, -.6, mix(color, pigments.cream, .92));
    ctx.restore();
  });
}

// Dusty pastel dragged in soft layered strokes, broken up by the paper tooth.
function chalk(ctx, color, random) {
  ctx.save();
  ctx.rotate(-.18 + (random() - .5) * .2);
  ctx.lineCap = 'round';
  for (let layer = 0; layer < 5; layer++) {
    const y = (layer - 2) * .11 + (random() - .5) * .03;
    const length = .34 + random() * .1;
    ctx.strokeStyle = mix(color, layer % 2 ? pigments.cream : pigments.rose, .12 + random() * .38);
    ctx.globalAlpha = .3 + random() * .18;
    ctx.lineWidth = .1 + random() * .05;
    ctx.beginPath();
    ctx.moveTo(-length, y + .04);
    ctx.quadraticCurveTo(0, y - .07, length, y - .02);
    ctx.stroke();
  }
  ctx.globalAlpha = .42;
  ctx.strokeStyle = mix(color, pigments.cream, .6);
  ctx.lineWidth = .035;
  ctx.beginPath();
  ctx.moveTo(-.36, -.12);
  ctx.quadraticCurveTo(-.02, -.25, .38, -.16);
  ctx.stroke();
  // Paper tooth: tiny gaps and dust where the pastel skipped the surface.
  for (let tooth = 0; tooth < 150; tooth++) {
    const x = (random() - .5) * .92;
    const y = (random() - .5) * .66;
    if ((x / .46) ** 2 + (y / .33) ** 2 > 1) continue;
    const gap = random() > .45;
    const size = .003 + random() * .007;
    ctx.globalAlpha = gap ? .5 + random() * .35 : .45;
    ellipse(ctx, x, y, size * 1.3, size, random() * 3, gap ? '#f6efdf' : mix(color, pigments.cream, .7));
  }
  ctx.restore();
}

// A flung stroke throws a tapered arc of paint, trailing drips and a spray of
// micro-droplets along its direction of travel.
function splatter(ctx, color, random) {
  const body = mix(color, pigments.ink, .12);
  const shade = mix(color, pigments.ink, .38);
  const light = mix(color, pigments.cream, .5);
  ctx.save();
  ctx.rotate((random() - .5) * .3);
  ctx.beginPath();
  ctx.moveTo(-.42, .1);
  ctx.bezierCurveTo(-.2, -.2, .1, -.24, .34, -.08);
  ctx.bezierCurveTo(.12, -.12, -.12, -.04, -.3, .17);
  ctx.quadraticCurveTo(-.4, .2, -.42, .1);
  ctx.closePath();
  ctx.fillStyle = body;
  ctx.fill();
  ctx.strokeStyle = light;
  ctx.globalAlpha = .5;
  ctx.lineWidth = .012;
  ctx.beginPath();
  ctx.moveTo(-.34, .04);
  ctx.bezierCurveTo(-.16, -.14, .08, -.17, .26, -.1);
  ctx.stroke();
  ctx.globalAlpha = 1;
  for (let drip = 0; drip < 3; drip++) {
    const x = -.24 + drip * .2 + random() * .05;
    const length = .1 + random() * .2;
    const top = .08 + random() * .05;
    ctx.fillStyle = drip % 2 ? shade : body;
    ctx.beginPath();
    ctx.moveTo(x - .018, top);
    ctx.quadraticCurveTo(x - .012, top + length, x, top + length + .02);
    ctx.quadraticCurveTo(x + .014, top + length, x + .018, top);
    ctx.closePath();
    ctx.fill();
    ellipse(ctx, x, top + length + .02, .02, .024, 0, drip % 2 ? shade : body);
  }
  for (let drop = 0; drop < 34; drop++) {
    const travel = random();
    const x = -.1 + travel * .6;
    const spread = (random() - .5) * (.12 + travel * .5);
    const y = -.12 - travel * .18 + spread;
    const size = .003 + random() * .017 * (1 - travel * .5);
    const tint = drop % 5 === 0 ? light : drop % 3 === 0 ? shade : body;
    ellipse(ctx, x, y, size * (1.2 + travel), size, -.4, tint);
  }
  for (let fleck = 0; fleck < 8; fleck++) {
    ellipse(ctx, -.46 + random() * .2, .2 + random() * .22, .004 + random() * .01, .004 + random() * .008, random(), shade);
  }
  ctx.restore();
}

const media = [
  { id: 'vangogh', name: 'Van Gogh', description: 'Curved impasto with lifted bristle ridges', color: '#315bc3', draw: impasto },
  { id: 'knife', name: 'Palette Knife', description: 'Thick facets and scraped oil highlights', color: '#a74256', draw: knife },
  { id: 'impressionist', name: 'Impressionist', description: 'Broken color in clustered dabs', color: '#407f68', draw: impressionism },
  { id: 'watercolor', name: 'Watercolor', description: 'Wet blooms with pooled edges', color: '#325ca0', draw: watercolor },
  { id: 'ornament', name: 'Gold Ornament', description: 'Gilded petals and decorative rosettes', color: '#b9822e', draw: ornament },
  { id: 'mosaic', name: 'Mosaic', description: 'Cut tesserae with jewel-like faces', color: '#5c58a9', draw: mosaic },
  { id: 'marbling', name: 'Marbling', description: 'Flowing veins of suspended pigment', color: '#357f85', draw: marbling },
  { id: 'cutpaper', name: 'Cut Paper', description: 'Layered cutouts with soft shadows', color: '#c1524a', draw: cutPaper },
  { id: 'sumie', name: 'Sumi-e Ink', description: 'Tapered ink sweeps with dry-brush streaks', color: '#2f3148', draw: sumie },
  { id: 'linocut', name: 'Linocut', description: 'Carved relief block with pale gouge grooves', color: '#8c3b3b', draw: linocut },
  { id: 'charcoal', name: 'Charcoal', description: 'Layered cross-hatching over smudged graphite', color: '#3d3a45', draw: charcoal },
  { id: 'stainedglass', name: 'Stained Glass', description: 'Jewel-toned leaded facets with bright highlights', color: '#2f6fb0', draw: stainedGlass },
  { id: 'chalk', name: 'Pastel Chalk', description: 'Soft dusty strokes broken by paper tooth', color: '#c77f9b', draw: chalk },
  { id: 'splatter', name: 'Action Splatter', description: 'Flung paint arcs, drips and micro-droplets', color: '#d0602c', draw: splatter },
];

export const styles = media.map(({ id, name, description, color }) => ({ id, name, description, color }));
const markByStyle = Object.fromEntries(media.map(({ id, draw }) => [id, draw]));

export function paintMark(ctx, { style = 'vangogh', x, y, angle = 0, size, color, seed = 1 }) {
  const draw = Object.hasOwn(markByStyle, style) ? markByStyle[style] : impasto;
  const pigment = readColor(color);
  const random = generator(seed);
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angle);
  ctx.scale(size, size);
  draw(ctx, pigment, random);
  ctx.restore();
}
