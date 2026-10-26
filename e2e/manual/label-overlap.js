// グラフの名前の重なりを数える計測（ブラウザの中で動かす。手動の確認 S1-2-40・T1-5-06 用。確認手順書 C1-40・C1-506）
//
// 使い方（どちらか）
//   (a) 開発者ツールのコンソールに、このファイルの中身をそのまま貼って実行する（結果は戻り値と console.table に出る）
//   (b) e2e/manual/measure-labels.mjs から Playwright の page.evaluate で実行する（画素比 1・2・3 の文脈を作れる）
// 前提: 開発用の画面（http://localhost:5173、Vite の開発サーバー）でログインし、グラフが出ている。
//       名前の出し分けの期待値は、画面と同じ純関数（/src/graph/scale.ts・/src/graph/labels.ts）を読み込んで求める
//
// 数えるもの（サイクル1 動作確認 R2 と同じ方法。docs/sprints/reports/sprint-1-C1-check-R2.md §3.1）
//   - overlapPairs: 名前が出ている2人の、名前の箱どうしが 4px² を超えて重なる組（graph-style.md §9 の基準）
//   - coveredByFront: 名前の箱に、その人より手前（z-index が大きい）の人の円がかかる件数（不具合2の「円に隠れる」）
//   - coveredBySameZ: z-index が同じ人の円がかかる件数（どちらが手前か決まらないので別に数える）
//   - touchesBehind: 名前が奥（z-index が小さい）の人の円にかかる件数（仕様で許される「名前が下の円の端にかかる」。参考）
//   - classMismatches: クラス label-hidden の有無が、labelVisibility(scale.ringY, 拡大率) の期待と違う人
//   - shownByHop: 名前が出ている人数（hop ごと）。選択中の人は label-hidden でも名前が出る
//   - horizontalScroll: ページに横スクロールが出ているか
// 箱・円は画面上の px（rendered）で比べる。円は枠を含む外側の大きさ
(async () => {
  const OVERLAP_MIN_AREA = 4;
  const TOUCH_MARGIN = 0.5;

  const container = document.querySelector('.graph-canvas');
  if (!container) throw new Error('.graph-canvas がありません（ログインしてグラフの画面を開いてください）');
  const cy = container._cyreg?.cy;
  if (!cy) throw new Error('Cytoscape.js の図が見つかりません（グラフの読み込みが終わってから実行してください）');

  const { graphScale } = await import('/src/graph/scale.ts');
  const { labelVisibility, isLabelHidden } = await import('/src/graph/labels.ts');

  const width = container.clientWidth;
  const height = container.clientHeight;
  const scale = graphScale(width, height);
  const zoom = cy.zoom();
  const vis = labelVisibility(scale.ringY, zoom);

  const LABEL_ONLY = {
    includeNodes: false,
    includeEdges: false,
    includeLabels: true,
    includeMainLabels: true,
    includeSourceLabels: false,
    includeTargetLabels: false,
    includeOverlays: false,
  };

  const people = cy
    .nodes()
    .filter((n) => n.data('hop') !== undefined)
    .map((n) => {
      const label = String(n.style('label') ?? '');
      const p = n.renderedPosition();
      return {
        id: n.id(),
        name: String(n.data('name')),
        hop: Number(n.data('hop')),
        z: Number.parseFloat(n.style('z-index')),
        selected: n.hasClass('is-selected'),
        hiddenClass: n.hasClass('label-hidden'),
        shown: label !== '',
        box: label !== '' ? n.renderedBoundingBox(LABEL_ONLY) : null,
        cx: p.x,
        cy: p.y,
        r: n.renderedOuterWidth() / 2,
      };
    });

  function overlapArea(a, b) {
    const w = Math.min(a.x2, b.x2) - Math.max(a.x1, b.x1);
    const h = Math.min(a.y2, b.y2) - Math.max(a.y1, b.y1);
    return w > 0 && h > 0 ? w * h : 0;
  }

  function circleHitsBox(c, box) {
    const nx = Math.min(Math.max(c.cx, box.x1), box.x2);
    const ny = Math.min(Math.max(c.cy, box.y1), box.y2);
    return Math.hypot(c.cx - nx, c.cy - ny) < c.r - TOUCH_MARGIN;
  }

  const shown = people.filter((p) => p.shown);
  const overlapPairs = [];
  for (let i = 0; i < shown.length; i++) {
    for (let j = i + 1; j < shown.length; j++) {
      const area = overlapArea(shown[i].box, shown[j].box);
      if (area > OVERLAP_MIN_AREA) {
        overlapPairs.push({ a: shown[i].name, aHop: shown[i].hop, b: shown[j].name, bHop: shown[j].hop, area: Math.round(area) });
      }
    }
  }

  const coveredByFront = [];
  const coveredBySameZ = [];
  const touchesBehind = [];
  for (const p of shown) {
    for (const q of people) {
      if (q.id === p.id || !circleHitsBox(q, p.box)) continue;
      const row = { label: p.name, labelHop: p.hop, circle: q.name, circleHop: q.hop, labelZ: p.z, circleZ: q.z };
      if (q.z > p.z) coveredByFront.push(row);
      else if (q.z === p.z) coveredBySameZ.push(row);
      else touchesBehind.push(row);
    }
  }

  const classMismatches = people
    .filter((p) => p.hiddenClass !== isLabelHidden(Math.min(p.hop, 3), vis))
    .map((p) => ({ name: p.name, hop: p.hop, hiddenClass: p.hiddenClass }));

  const shownByHop = { 0: 0, 1: 0, 2: 0, 3: 0 };
  for (const p of shown) shownByHop[Math.min(p.hop, 3)] += 1;
  const totalByHop = { 0: 0, 1: 0, 2: 0, 3: 0 };
  for (const p of people) totalByHop[Math.min(p.hop, 3)] += 1;

  // 名前の箱がキャンバスの外にはみ出す人（横の端で名前が切れる。参考）
  const outsideCanvas = shown
    .filter((p) => p.box.x1 < 0 || p.box.y1 < 0 || p.box.x2 > width || p.box.y2 > height)
    .map((p) => ({ name: p.name, hop: p.hop }));

  const result = {
    viewport: { width: window.innerWidth, height: window.innerHeight, devicePixelRatio: window.devicePixelRatio },
    canvas: { width, height },
    scale: {
      ringX: Number(scale.ringX.toFixed(3)),
      ringY: Number(scale.ringY.toFixed(3)),
      initialZoom: Number(scale.zoom.toFixed(3)),
    },
    zoom: Number(zoom.toFixed(3)),
    expected: vis,
    totalByHop,
    shownByHop,
    overlapPairs: overlapPairs.length,
    coveredByFront: coveredByFront.length,
    coveredBySameZ: coveredBySameZ.length,
    touchesBehind: touchesBehind.length,
    classMismatches: classMismatches.length,
    outsideCanvas: outsideCanvas.length,
    horizontalScroll: document.documentElement.scrollWidth > document.documentElement.clientWidth,
    selected: people.filter((p) => p.selected).map((p) => ({ name: p.name, shown: p.shown })),
    details: { overlapPairs, coveredByFront, coveredBySameZ, touchesBehind, classMismatches, outsideCanvas },
  };
  if (typeof console.table === 'function') {
    console.table({
      overlapPairs: result.overlapPairs,
      coveredByFront: result.coveredByFront,
      coveredBySameZ: result.coveredBySameZ,
      classMismatches: result.classMismatches,
    });
  }
  return result;
})();
