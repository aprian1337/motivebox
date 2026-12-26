// One picture for each look, drawn the way its words say. See `../render-looks.mjs`.
export default {
  "old-comic": () => [
    all("#1B66C9"), sunrays(480, 380, 800, 14, { fill: "#3E86E0" }),
    star(470, 350, 330, 200, 13, { fill: "#FFFFFF", stroke: "ink", width: 14, join: "miter" }),
    star(470, 350, 275, 165, 13, { fill: "#FFD21F", stroke: "ink", width: 8, join: "miter" }),
    text("POW!", 470, 356, { size: 210, weight: 400, align: "center", fill: "accent", stroke: "ink", width: 22, rotate: 0 }),
    N(9, (i) => line(60 + i * 24, 700 - i * 8, 170 + i * 14, 560 - i * 5, { stroke: "ink", width: 9 - i * 0.7 })),
  ],
  chalkboard: () => [
    all("bg"), specks(2600, [0, 0, W, H], () => 0.5, 1.6, { fill: "#FFFFFF16" }),
    sketch(ring(330, 380, 150), { stroke: "ink", width: 7 }, { closed: true, off: 5 }),
    inside(circle(330, 380, 148), hatch([180, 230, 300, 300], -0.8, 17, { stroke: "#FFE27ACC", width: 6 }, { wave: 5, skip: 0.1 })),
    N(10, (i) => sketch([[330 + Math.cos(i * 0.628) * 185, 380 + Math.sin(i * 0.628) * 185], [330 + Math.cos(i * 0.628) * 235, 380 + Math.sin(i * 0.628) * 235]], { stroke: "accent", width: 7 })),
    sketch([[600, 380], [690, 350], [790, 372]], { stroke: "highlight", width: 7 }), sketch([[755, 335], [796, 374], [750, 408]], { stroke: "highlight", width: 7 }),
    text("E = mc²", 560, 200, { size: 120, weight: 700 }), sketch([[560, 262], [700, 270], [850, 258]], { stroke: "accent", width: 7 }),
    text("light!", 690, 470, { size: 88, weight: 600, fill: "highlight" }),
  ],
  "pencil-sketch": () => [
    all("bg"), sketch(ring(500, 290, 128), { stroke: "#2B2A2955", width: 2 }, { closed: true, off: 6, times: 3 }),
    sketch(ring(440, 460, 210, 150), { stroke: "#2B2A2944", width: 2 }, { closed: true, off: 7, times: 3 }),
    line(180, 610, 700, 120, { stroke: "#2B2A2933", width: 2 }), line(320, 290, 720, 280, { stroke: "#2B2A2933", width: 2 }),
    ...[0, 1].map((k) => {
      const body = [[590, 210], [622, 270], [730, 300], [625, 325], [640, 450], [560, 580], [400, 610], [250, 580], [90, 660], [190, 520], [290, 400], [390, 310], [420, 215], [500, 170]];
      return [k ? [] : inside(path(smooth(body, true)), hatch([80, 380, 560, 280], -0.9, 9, { stroke: "#2B2A2999", width: 2.4 }, { wave: 5 }), hatch([200, 480, 420, 180], -0.6, 8, { stroke: "#2B2A29AA", width: 2.4 }, { wave: 6 })), sketch(body, { stroke: "ink", width: 3 + k }, { closed: true, off: 6 - k * 3, seed: k + 1 })];
    }),
    sketch([[300, 420], [420, 400], [510, 460], [430, 560], [270, 560]], { stroke: "ink", width: 4 }, { off: 5 }),
    circle(560, 250, 13, { fill: "ink" }), circle(564, 245, 4, { fill: "bg" }),
    sketch([[470, 605], [480, 690]], { width: 4 }), sketch([[410, 612], [405, 690]], { width: 4 }),
    sketch(ring(560, 250, 44), { stroke: "accent", width: 5 }, { closed: true, off: 4 }),
    text("look here", 660, 190, { size: 54, weight: 600, fill: "accent", rotate: 0 }),
  ],
  "ballpoint-notes": () => {
    const b = "#1F3FA8";
    const scrib = (x, y, w, h, c = b) => path(smooth(N(40, (i) => [x + (i / 39) * w, y + (i % 2 ? h : 0) + R(-6, 6, i)])), { stroke: c, width: 3.4 });
    return [all("bg"), N(15, (i) => line(0, 60 + i * 48, W, 60 + i * 48, { stroke: "#9DBBE0", width: 2 })), line(130, 0, 130, H, { stroke: "#E88A8A", width: 3 }),
      group({ around: [520, 380], rotate: 24 },
        inside(path("M520 130C600 220 610 400 580 520L460 520C430 400 440 220 520 130Z"), scrib(450, 300, 140, 120), scrib(450, 430, 140, 80)),
        sketch([[520, 130], [590, 270], [600, 410], [580, 520], [460, 520], [440, 410], [450, 270]], { stroke: b, width: 4 }, { closed: true, off: 3 }),
        sketch(ring(520, 275, 36), { stroke: b, width: 4 }, { closed: true, off: 3 }),
        sketch([[450, 420], [370, 520], [380, 570], [462, 510]], { stroke: b, width: 4 }), sketch([[590, 420], [670, 520], [660, 570], [578, 510]], { stroke: b, width: 4 }),
        N(5, (i) => sketch([[470 + i * 25, 540], [462 + i * 28, 600 + (i % 2) * 40]], { stroke: "#D23B3B", width: 4 }))),
      N(6, (i) => star(200 + R(0, 640, i), 110 + R(0, 160, i + 9), 22, 9, 5, { stroke: b, width: 3 })),
      text("3... 2... 1...", 170, 610, { size: 80, weight: 600, fill: b }), sketch([[170, 660], [330, 668], [500, 655]], { stroke: "#D23B3B", width: 4 })];
  },
  stipple: () => {
    const light = (x, y, cx, cy, r) => clamp(((x - cx) * 0.6 + (y - cy) * 0.75) / r * 0.62 + 0.42);
    return [all("bg"),
      specks(17000, [250, 110, 460, 460], (x, y) => (Math.hypot(x - 480, y - 340) < 225 ? Math.max(light(x, y, 480, 340, 225) ** 1.8, Math.hypot(x - 480, y - 340) > 214 ? 0.42 : 0.03) : 0), (i) => R(1.3, 2.7, i), { fill: "ink" }),
      specks(5000, [180, 540, 620, 90], (x, y) => 0.9 * clamp(1 - Math.hypot((x - 530) / 270, (y - 580) / 34)), 2, { fill: "ink" }, 5),
      specks(3400, [430, 40, 260, 130], (x, y) => (Math.abs(y - 128 + (x - 480) * 0.28 + ((x - 560) / 90) ** 2 * 22) < 30 * (1 - Math.abs(x - 560) / 120) ? 0.85 : 0), 2, { fill: "accent" }, 9),
      specks(700, [470, 90, 18, 60], () => 0.9, 2, { fill: "ink" }, 3)];
  },
  crosshatch: () => {
    const tower = poly([[430, 610], [456, 230], [544, 230], [570, 610]], { closed: true });
    return [all("bg"), hatch([0, 0, W, 330], 0, 13, { width: 2 }, { wave: 5, skip: 0.22 }), circle(730, 150, 66, { fill: "bg", stroke: "ink", width: 3 }),
      as(ridge(600, 26, 4, 9), { fill: "bg" }), inside(ridge(600, 26, 4, 9), hatch([0, 560, W, 200], 0.9, 9, {}), hatch([0, 600, W, 200], -0.7, 9, {}), hatch([0, 640, W, 100], 0.1, 7, {})),
      as(tower, { fill: "bg", stroke: "ink", width: 6 }), inside(tower, hatch([500, 220, 90, 400], 0.8, 8, { width: 2.4 }), hatch([530, 220, 60, 400], -0.8, 8, { width: 2.4 }), rect(420, 330, 170, 62, { fill: "accent" }), rect(420, 470, 170, 62, { fill: "accent" }), hatch([520, 220, 70, 400], 0.8, 8, { width: 2.4 })),
      rect(444, 208, 112, 24, { fill: "ink" }), rect(464, 140, 72, 68, { fill: "bg", stroke: "ink", width: 6 }), poly([[450, 140], [500, 86], [550, 140]], { closed: true, fill: "ink" }),
      line(500, 140, 500, 208, { width: 5 }), poly([[464, 160], [60, 90], [60, 230], [464, 190]], { closed: true, fill: "bg" }), line(464, 158, 40, 86, { width: 3 }), line(464, 192, 40, 236, { width: 3 }),
      N(4, (i) => path(smooth([[760 + i * 38, 320 + i * 26], [776 + i * 38, 306 + i * 26], [790 + i * 38, 322 + i * 26], [806 + i * 38, 304 + i * 26], [824 + i * 38, 318 + i * 26]]), { width: 4 }))];
  },
  charcoal: () => [
    all("bg"), specks(5000, [0, 0, W, H], () => 0.6, 1.8, { fill: "#1C1A191C" }), ellipse(480, 560, 560, 120, { fill: "#1C1A1977", filter: { blur: 40 } }),
    ellipse(560, 230, 260, 150, { fill: "#1C1A1955", filter: { blur: 46 } }), as(ridge(570, 20, 3), { fill: "#2B2826", filter: { blur: 5 } }),
    tube(limb(450, 600, 380, -1.5, (u) => 0.9 - u * 1.6), (u) => lerp(46, 9, u), { fill: "#141211" }),
    [[440, 420, 280, -2.5, 1.2], [470, 350, 300, -0.7, -0.9], [480, 300, 250, -1.9, -1], [505, 270, 220, -0.9, 0.9], [360, 320, 160, -1.4, -1.2], [610, 260, 170, -1.3, 1.2]].map(([x, y, l, a, b], i) => [
      tube(limb(x, y, l, a, () => b), (u) => lerp(18, 3, u), { fill: "#141211" }),
      N(6, (j) => { const p = along(limb(x, y, l, a, () => b), 0.4 + j * 0.11); return tube(limb(p.x, p.y, R(50, 110, i * 9 + j), p.angle + (j % 2 ? 0.8 : -0.8), () => 0.5), (u) => lerp(6, 1.4, u), { fill: "#1C1A19" }); })]),
    path("M120 660C300 628 560 700 880 640", { stroke: "#EFEBE3", width: 13, alpha: 0.8 }), path("M610 130C680 100 760 118 800 150", { stroke: "#F3EFE8", width: 16, alpha: 0.75 }),
  ],
  crayon: () => {
    const wax = (shape, [x, y, w, h], c, a = -0.7, g = 12) => [inside(shape, hatch([x - 20, y - 20, w + 40, h + 40], a, g, { stroke: c, width: 11, alpha: 0.92 }, { wave: 6 }), specks(900, [x, y, w, h], () => 0.6, 2, { fill: "bg" })), as(shape, { stroke: c, width: 9 })];
    return [all("bg"), hatch([0, -30, W, 120], 0.03, 17, { stroke: "#4C9BE8", width: 12 }, { wave: 10, skip: 0.05 }), wax(path(smooth(ring(140, 150, 74), true)), [60, 70, 160, 160], "#F7B500"),
      N(9, (i) => line(140 + Math.cos(i * 0.7) * 95, 150 + Math.sin(i * 0.7) * 95, 140 + Math.cos(i * 0.7) * 140, 150 + Math.sin(i * 0.7) * 140, { stroke: "#F7B500", width: 11 })),
      wax(ridge(600, 10, 2, 8), [0, 590, W, 140], "#3FA34D", 1.4, 13), wax(poly([[320, 360], [640, 366], [634, 612], [326, 606]], { closed: true }), [320, 360, 320, 250], "#2468C8", 0.1, 13),
      wax(poly([[280, 366], [470, 210], [690, 370]], { closed: true }), [280, 210, 410, 160], "accent"), wax(rect(450, 480, 70, 128), [450, 480, 70, 128], "#7B4A2A", 1.5, 11), rect(356, 420, 70, 64, { fill: "#FFE94A", stroke: "#2B2440", width: 8 }), rect(548, 420, 66, 64, { fill: "#FFE94A", stroke: "#2B2440", width: 8 }),
      circle(792, 440, 48, { fill: "#FBC9A2", stroke: "#2B2440", width: 8 }), [776, 808].map((x) => circle(x, 432, 5, { fill: "ink" })), arc(792, 446, 20, 0.3, 2.8, { width: 6 }), wax(poly([[792, 488], [740, 600], [848, 600]], { closed: true }), [740, 488, 108, 112], "#E0489A"), line(770, 600, 768, 655, { width: 8 }), line(815, 600, 818, 655, { width: 8 }), line(764, 530, 704, 496, { width: 8 }), line(822, 530, 884, 500, { width: 8 })];
  },
  highlighter: () => [
    all("bg"), text("Sleep cleans the brain", 90, 118, { size: 74, weight: 600, valign: "middle" }),
    N(8, (i) => N(5, (j) => (i === 7 && j > 2 ? null : rect(90 + j * 158 + R(0, 10, i + j), 212 + i * 52, 140 - R(0, 50, i * 5 + j), 12, { fill: "#16181D33", r: 6 })))),
    line(84, 128, 560, 122, { stroke: "#FFE94A", width: 62, cap: "butt", blend: "multiply" }), line(560, 128, 836, 120, { stroke: "#FF9BD0", width: 62, cap: "butt", blend: "multiply" }),
    line(84, 322, 700, 318, { stroke: "#FFE94A", width: 40, cap: "butt", blend: "multiply" }), line(84, 374, 460, 370, { stroke: "#FFE94A", width: 40, cap: "butt", blend: "multiply" }), line(300, 482, 620, 474, { stroke: "#8CF0B4", width: 40, cap: "butt", blend: "multiply" }),
    path(smooth(ring(700, 580, 150, 52), true), { stroke: "accent", width: 8 }), text("why?", 700, 582, { size: 58, weight: 700, align: "center", fill: "accent" }), path("M60 300C36 320 36 372 60 392", { stroke: "accent", width: 7 }),
  ],
  "one-line": () => [
    all("bg"), blob(560, 330, 190, { fill: "accent", wobble: 0.1, seed: 3 }),
    path(smooth([[-20, 600], [140, 590], [260, 620], [350, 560], [330, 470], [270, 380], [280, 250], [370, 150], [500, 120], [610, 180], [630, 260], [690, 330], [650, 350], [664, 380], [640, 396], [656, 420], [630, 450], [560, 460], [540, 540], [600, 600], [560, 500], [470, 430], [400, 380], [420, 300], [470, 330], [440, 390], [380, 330], [420, 230], [520, 200], [580, 262], [540, 284], [520, 262], [590, 250], [640, 160], [740, 120], [800, 190], [740, 260], [690, 200], [780, 140], [860, 230], [800, 400], [820, 560], [900, 610], [990, 590]]), { width: 7 }),
  ],
  "storybook-ink": () => {
    const f = "#C9733E", l = { stroke: "ink", width: 4 };
    return [all("bg"), ellipse(480, 400, 430, 300, { fill: "#CFE0CC", filter: { blur: 26 } }), circle(700, 180, 56, { fill: "#F4C95D99" }), blob(250, 620, 260, { fill: "#8FB58A99", squash: 0.3 }), blob(660, 640, 300, { fill: "#7FA97F99", squash: 0.3, seed: 4 }),
      path("M560 520C700 560 760 430 690 380C720 460 640 470 560 440Z", { fill: "#C9733EDD" }), path("M690 380C720 400 720 430 700 450L664 420Z", { fill: "#FFF7EA" }),
      path("M430 330C390 420 390 560 400 600L590 600C600 540 580 420 530 340Z", { fill: "#4C7A5BDD" }), path("M360 210L400 90L450 170L520 168L566 84L600 210C600 300 530 350 480 380C430 350 362 300 360 210Z", { fill: f }), path("M380 246C430 240 460 290 480 380C500 290 530 240 582 246C570 310 520 356 480 380C440 356 392 310 380 246Z", { fill: "#FFF7EA" }),
      sketch([[360, 210], [400, 90], [450, 170], [520, 168], [566, 84], [600, 210], [560, 320], [480, 380], [400, 320]], l, { closed: true, off: 3 }), sketch([[430, 350], [398, 460], [400, 600], [495, 606], [590, 600], [584, 460], [530, 345]], l, { off: 3 }), sketch([[590, 540], [700, 530], [735, 450], [690, 380], [700, 450], [640, 470], [588, 455]], l, { off: 3 }),
      [434, 526].map((x) => circle(x, 232, 9, { fill: "ink" })), ellipse(480, 372, 16, 11, { fill: "ink" }), path("M410 362C450 400 520 400 552 356L560 392C520 424 440 424 404 396Z", { fill: "accent", ...l }), N(3, (i) => circle(495, 450 + i * 46, 6, { fill: "ink" })),
      N(46, (i) => { const x = R(40, 920, i), h = R(20, 60, i + 80); return path(`M${x} 680Q${x + 4} ${680 - h / 2} ${x + R(-16, 16, i + 7)} ${680 - h}`, { stroke: "#4C6B45", width: 3 }); }), N(7, (i) => [circle(120 + i * 122, 625 + (i % 3) * 14, 9, { fill: i % 2 ? "accent" : "#F4C95D", stroke: "ink", width: 2 })])];
  },
  whiteboard: () => {
    const k = { width: 8 }, r = { stroke: "accent", width: 8 }, b = { stroke: "highlight", width: 8 };
    const man = (x, y, s, st) => [path(smooth(ring(x, y - 76 * s, 22 * s), true), st), line(x, y - 54 * s, x, y, st), line(x, y, x - 24 * s, y + 52 * s, st), line(x, y, x + 24 * s, y + 52 * s, st), line(x - 34 * s, y - 24 * s, x, y - 42 * s, st), line(x, y - 42 * s, x + 34 * s, y - 20 * s, st)];
    return [all(linear(0, 0, W, H, ["#FFFFFF", "#EDF1F5", "#FFFFFF"])), poly([[600, -20], [760, -20], [440, 760], [280, 760]], { closed: true, fill: "#FFFFFF" }), line(300, 690, 660, 640, { stroke: "#15181E0D", width: 60 }),
      sketch(box(80, 270, 210, 180), k, { closed: true, off: 3, times: 1 }), man(185, 385, 0.95, k), text("YOU", 185, 500, { size: 56, weight: 400, align: "center" }),
      sketch([[315, 350], [400, 300], [500, 330]], r, { times: 1 }), path("M470 300L506 332L464 352", r), text("PAYS", 408, 252, { size: 50, weight: 400, fill: "accent", align: "center" }), sketch([[500, 410], [410, 450], [320, 410]], b, { times: 1 }), path("M356 392L318 408L346 444", b), text("DATA", 412, 496, { size: 50, weight: 400, fill: "highlight", align: "center" }),
      path("M560 460L560 330L640 380L640 330L720 380L720 290L770 290L770 460Z", k), rect(590, 410, 36, 30, k), rect(670, 410, 36, 30, k), text("THEM", 668, 512, { size: 56, weight: 400, align: "center" }), text("HOW IT WORKS", 80, 120, { size: 82, weight: 400 }), sketch([[80, 178], [320, 186], [560, 172]], r, { times: 1 }), text("$ $ $", 800, 250, { size: 56, weight: 400, fill: "accent", align: "center", rotate: 0 })];
  },
  storyboard: () => {
    const fr = (x, y, w, h, n, ...c) => [group({ clip: [x, y, w, h] }, rect(x, y, w, h, { fill: "#FAF9F5" }), ...c), sketch(box(x, y, w, h).filter((_, i) => i % 2 === 0).flatMap((p) => [p, p, p]), { width: 5 }, { closed: true, off: 1.5 }), text(n, x + 4, y + h + 32, { size: 32, weight: 600 }), line(x + 50, y + h + 34, x + w * 0.7, y + h + 30, { stroke: "#17191B66", width: 4 })];
    const g = (a) => ["#C9C7C1", "#96958F", "#55565A"][a];
    return [all("bg"), fr(60, 56, 540, 380, "12", rect(60, 300, 540, 140, { fill: g(0) }), poly([[60, 310], [230, 160], [380, 310]], { closed: true, fill: g(1) }), poly([[330, 310], [470, 200], [640, 310]], { closed: true, fill: g(0) }), path("M300 400L330 250L390 250L420 400Z", { fill: g(2) }), circle(360, 215, 34, { fill: g(2) }), sketch([[300, 400], [330, 250], [390, 250], [420, 400]], { width: 4 }), sketch(ring(360, 215, 35), { width: 4 }, { closed: true })),
      fr(650, 56, 250, 170, "13", rect(650, 56, 250, 170, { fill: g(1) }), circle(775, 150, 62, { fill: "#FAF9F5" }), sketch(ring(775, 150, 62), { width: 4 }, { closed: true }), circle(757, 142, 7, { fill: "ink" }), circle(795, 142, 7, { fill: "ink" })), fr(650, 300, 250, 170, "14", rect(650, 420, 250, 60, { fill: g(2) }), rect(720, 350, 100, 80, { fill: g(0) }), sketch(box(720, 350, 100, 80), { width: 4 }, { closed: true })),
      path("M110 620C260 540 420 660 560 590", { stroke: "accent", width: 22, cap: "butt" }), poly([[546, 546], [640, 566], [576, 640]], { closed: true, fill: "accent" }), path("M470 360C520 330 540 270 530 210", { stroke: "accent", width: 14 }), poly([[504, 220], [530, 170], [558, 218]], { closed: true, fill: "accent" }), text("PUSH IN", 680, 610, { size: 56, weight: 700, fill: "accent" })];
  },
  manga: () => {
    const ray = N(60, (i) => { const a = (i / 60) * TAU + R(-0.04, 0.04, i); return poly([[300 + Math.cos(a) * 1000, 560 + Math.sin(a) * 1000], [300 + Math.cos(a + 0.05) * 1000, 560 + Math.sin(a + 0.05) * 1000], [300 + Math.cos(a) * R(150, 230, i), 560 + Math.sin(a) * R(110, 160, i)]], { closed: true, fill: "ink" }); });
    const p1 = poly([[24, 24], [936, 24], [936, 250], [24, 370]], { closed: true }), p2 = poly([[24, 396], [560, 326], [470, 696], [24, 696]], { closed: true }), p3 = poly([[588, 322], [936, 276], [936, 696], [498, 696]], { closed: true });
    const eye = (x, f) => group({ x, y: 180, sx: f }, path("M-120 10C-60 -80 60 -80 130 -10C70 60 -50 70 -120 10Z", { fill: "bg" }), circle(6, -8, 52, { fill: linear(0, -60, 0, 50, ["#0B0B0D", "#5C6068"]) }), circle(6, -8, 22, { fill: "ink" }), circle(-14, -30, 15, { fill: "bg" }), circle(28, 14, 8, { fill: "bg" }), path("M-126 10C-60 -92 60 -92 140 -14", { width: 17 }), path("M-90 40C-40 66 40 64 90 34", { width: 5 }), path("M-130 -90C-60 -140 50 -134 130 -90", { width: 14 }));
    return [all("bg"), inside(p1, rect(0, 0, W, 400, { fill: "#FFFFFF" }), poly([[0, 0], [430, 0], [360, 130], [300, 0]], { fill: "ink", closed: true }), poly([[560, 0], [W, 0], [W, 80], [640, 110]], { fill: "ink", closed: true }), eye(290, 1), eye(690, -1), hatch([360, 220, 240, 70], 1.2, 13, { width: 3 })), inside(p2, ray), inside(p3, rect(480, 260, 480, 460, { fill: "ink" }), path("M760 280L640 470L710 480L610 690L830 440L750 430L860 280Z", { fill: "accent" })),
      [p1, p2, p3].map((p) => as(p, { stroke: "ink", width: 7, join: "miter" })), text("!!", 270, 560, { size: 210, weight: 400, align: "center", stroke: "bg", width: 16 })];
  },
  graffiti: () => [
    all("#3A3C44"), N(16, (j) => N(10, (i) => rect(i * 104 - (j % 2) * 52, j * 47, 100, 43, { fill: mix("#4A4C55", "#33343B", rand(i * 3 + j * 7)) }))), blob(230, 230, 230, { fill: "#8A3FFC55", filter: { blur: 20 } }), blob(760, 470, 220, { fill: "#27E0C044", filter: { blur: 24 } }),
    group({ around: [480, 380], rotate: -6 }, text("WAKE", 494, 398, { size: 272, weight: 400, align: "center", fill: "#000000", stroke: "#000000", width: 54 }), text("WAKE", 480, 380, { size: 272, weight: 400, align: "center", fill: linear(0, 240, 0, 510, ["#FFE14A", "#FF5A1F", "#E3186B"]), stroke: "#FFFFFF", width: 26 }), N(7, (i) => line(190 + i * 92, 290 + (i % 2) * 20, 214 + i * 92, 282 + (i % 2) * 20, { stroke: "#FFFFFF", width: 11 }))),
    N(9, (i) => { const x = 140 + i * 82, y = 470 + R(0, 50, i); return [line(x, y, x, y + R(40, 170, i + 3), { stroke: i % 2 ? "#E3186B" : "highlight", width: 9 })]; }), specks(900, [80, 120, 800, 520], () => 0.5, (i) => R(1, 4.5, i), { fill: "#27E0C0AA" }), path("M90 170C240 90 420 130 560 80", { stroke: "highlight", width: 24, alpha: 0.9, filter: { blur: 3 } }),
  ],
};
