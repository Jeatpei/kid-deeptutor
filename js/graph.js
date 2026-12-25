// 互動式台灣 108 課綱知識圖譜渲染器（SVG 階層星圖）

const SVG_NS = 'http://www.w3.org/2000/svg';

const GRADE_LABELS = {
  1: '一年級',
  2: '二年級',
  3: '三年級',
  4: '四年級',
  5: '五年級',
  6: '六年級'
};

const STATUS_BADGE = {
  new: '🌱',
  learning: '🧭',
  needs_help: '🩹',
  mastered: '🌟'
};

function el(tag, attrs = {}) {
  const node = document.createElementNS(SVG_NS, tag);
  for (const [k, v] of Object.entries(attrs)) {
    node.setAttribute(k, String(v));
  }
  return node;
}

function splitTitleLines(title) {
  if (title.length <= 8) return [title];
  // 嘗試於標點或中間切分，讓兩行視覺均衡
  const mid = Math.ceil(title.length / 2);
  const punctuation = ['、', '與', '的', '和'];
  for (const p of punctuation) {
    const idx = title.indexOf(p);
    if (idx >= 3 && idx <= title.length - 3) {
      return [title.slice(0, idx + 1), title.slice(idx + 1)];
    }
  }
  return [title.slice(0, mid), title.slice(mid)];
}

/**
 * 渲染互動式 SVG 知識圖譜
 * @param {SVGSVGElement} svgEl
 * @param {object} opts
 */
export function renderKnowledgeGraph(svgEl, {
  nodes,
  progressMap,
  selectedId,
  onSelect
}) {
  svgEl.innerHTML = '';

  if (!nodes || nodes.length === 0) {
    svgEl.setAttribute('viewBox', '0 0 640 240');
    const emptyText = el('text', {
      x: 320,
      y: 124,
      fill: '#F7E8BD',
      'font-size': 16,
      'font-weight': 800,
      'text-anchor': 'middle'
    });
    emptyText.textContent = '這個篩選條件下沒有知識節點，試試看切換「全部 1–6 年級」！';
    svgEl.appendChild(emptyText);
    return;
  }

  // 依照年級分欄（左 → 右：一年級 → 六年級）
  const gradeMap = new Map();
  for (const n of nodes) {
    if (!gradeMap.has(n.grade)) gradeMap.set(n.grade, []);
    gradeMap.get(n.grade).push(n);
  }
  const grades = [...gradeMap.keys()].sort((a, b) => a - b);

  const nodeW = 148;
  const nodeH = 66;
  const colGap = 44;
  const rowGap = 28;
  const padX = 28;
  const headerH = 44;
  const padBottom = 26;

  const maxRows = Math.max(...grades.map((g) => gradeMap.get(g).length), 1);
  const contentW = grades.length * nodeW + Math.max(grades.length - 1, 0) * colGap + padX * 2;
  const width = Math.max(contentW, 640);
  const height = Math.max(headerH + maxRows * nodeH + Math.max(maxRows - 1, 0) * rowGap + padBottom, 270);

  // 若欄位少，置中排列
  const extraOffset = Math.max(0, (width - contentW) / 2);

  svgEl.setAttribute('viewBox', `0 0 ${width} ${height}`);
  svgEl.setAttribute('role', 'img');
  svgEl.setAttribute('aria-label', '國小知識圖譜：點選任何節點查看先備概念與三層鷹架學習');

  // Defs：箭頭與微光濾鏡
  const defs = el('defs');

  const mkArrow = (id, fill) => {
    const marker = el('marker', {
      id,
      viewBox: '0 0 10 10',
      refX: 8.5,
      refY: 5,
      markerWidth: 6.5,
      markerHeight: 6.5,
      orient: 'auto-start-reverse'
    });
    marker.appendChild(el('path', {
      d: 'M 0 1.2 L 9 5 L 0 8.8 z',
      fill
    }));
    return marker;
  };

  defs.appendChild(mkArrow('kg-arrow', 'rgba(247, 232, 189, 0.55)'));
  defs.appendChild(mkArrow('kg-arrow-lit', '#F5C342'));
  svgEl.appendChild(defs);

  // 計算每個節點的座標並繪製年級欄背景與標題
  const posMap = new Map();
  const bgLayer = el('g');
  const edgeLayer = el('g');
  const nodeLayer = el('g');

  grades.forEach((grade, colIdx) => {
    const list = gradeMap.get(grade);
    const colX = extraOffset + padX + colIdx * (nodeW + colGap);
    const colCenterX = colX + nodeW / 2;

    // 淡黑板分區線
    if (colIdx > 0) {
      const divX = colX - colGap / 2;
      bgLayer.appendChild(el('line', {
        x1: divX,
        y1: 14,
        x2: divX,
        y2: height - 14,
        stroke: 'rgba(247, 232, 189, 0.14)',
        'stroke-width': 1.2,
        'stroke-dasharray': '4 5'
      }));
    }

    // 年級標題膠囊
    const badgeW = 72;
    bgLayer.appendChild(el('rect', {
      x: colCenterX - badgeW / 2,
      y: 10,
      width: badgeW,
      height: 22,
      rx: 11,
      fill: 'rgba(255, 253, 249, 0.12)',
      stroke: 'rgba(247, 232, 189, 0.3)',
      'stroke-width': 1
    }));

    const headerText = el('text', {
      x: colCenterX,
      y: 25,
      fill: '#F7E8BD',
      'font-size': 11.5,
      'font-weight': 900,
      'text-anchor': 'middle'
    });
    headerText.textContent = GRADE_LABELS[grade] || `${grade}年級`;
    bgLayer.appendChild(headerText);

    // 垂直置中該欄位的節點
    const colTotalH = list.length * nodeH + Math.max(list.length - 1, 0) * rowGap;
    const availH = height - headerH - padBottom;
    const startY = headerH + Math.max(0, (availH - colTotalH) / 2);

    list.forEach((node, rowIdx) => {
      const x = colX;
      const y = startY + rowIdx * (nodeH + rowGap);
      posMap.set(node.id, {
        x,
        y,
        cx: x + nodeW / 2,
        cy: y + nodeH / 2,
        rightX: x + nodeW,
        leftX: x
      });
    });
  });

  // 繪製先備知識箭頭（曲線 Bézier）
  for (const node of nodes) {
    const to = posMap.get(node.id);
    if (!to || !node.prereqs) continue;

    for (const pid of node.prereqs) {
      const from = posMap.get(pid);
      if (!from) continue;

      const prereqStatus = progressMap[pid]?.status || 'new';
      const isLit = prereqStatus === 'mastered';

      let d;
      if (Math.abs(from.x - to.x) < 10) {
        // 同年級上下連線
        const x1 = from.cx;
        const y1 = from.y + nodeH;
        const x2 = to.cx;
        const y2 = to.y - 3;
        d = `M ${x1} ${y1} L ${x2} ${y2}`;
      } else {
        const x1 = from.rightX;
        const y1 = from.cy;
        const x2 = to.leftX - 4;
        const y2 = to.cy;
        const ctrlOffset = Math.max(28, (x2 - x1) * 0.45);
        d = `M ${x1} ${y1} C ${x1 + ctrlOffset} ${y1}, ${x2 - ctrlOffset} ${y2}, ${x2} ${y2}`;
      }

      const path = el('path', {
        d,
        class: `kg-edge${isLit ? ' lit' : ''}`,
        'marker-end': isLit ? 'url(#kg-arrow-lit)' : 'url(#kg-arrow)'
      });
      edgeLayer.appendChild(path);
    }
  }

  // 繪製節點卡片
  for (const node of nodes) {
    const p = posMap.get(node.id);
    if (!p) continue;
    const status = progressMap[node.id]?.status || 'new';
    const isSelected = node.id === selectedId;
    const badge = STATUS_BADGE[status] || '🌱';
    const lines = splitTitleLines(node.title);

    const g = el('g', {
      class: `kg-node-group status-${status}${isSelected ? ' selected' : ''}`,
      tabindex: '0',
      role: 'button',
      'data-node-id': node.id,
      'aria-label': `${GRADE_LABELS[node.grade]} ${node.title}`
    });

    // 若選中，外加一圈淺米白光環
    if (isSelected) {
      g.appendChild(el('rect', {
        x: p.x - 4,
        y: p.y - 4,
        width: nodeW + 8,
        height: nodeH + 8,
        rx: 17,
        fill: 'none',
        stroke: 'rgba(255, 246, 214, 0.55)',
        'stroke-width': 2.5
      }));
    }

    g.appendChild(el('rect', {
      x: p.x,
      y: p.y,
      width: nodeW,
      height: nodeH,
      class: 'kg-node-rect'
    }));

    // 上方狀態標籤＋年級
    const gradeEl = el('text', {
      x: p.cx,
      y: p.y + 18,
      class: 'kg-node-grade'
    });
    gradeEl.textContent = `${badge} ${GRADE_LABELS[node.grade]}`;
    g.appendChild(gradeEl);

    // 節點名稱（單行或雙行）
    if (lines.length === 1) {
      const t = el('text', {
        x: p.cx,
        y: p.y + 44,
        class: 'kg-node-title'
      });
      t.textContent = lines[0];
      g.appendChild(t);
    } else {
      const t1 = el('text', {
        x: p.cx,
        y: p.y + 37,
        class: 'kg-node-title'
      });
      t1.textContent = lines[0];
      const t2 = el('text', {
        x: p.cx,
        y: p.y + 54,
        class: 'kg-node-title'
      });
      t2.textContent = lines[1];
      g.appendChild(t1);
      g.appendChild(t2);
    }

    const triggerSelect = () => onSelect && onSelect(node.id);
    g.addEventListener('click', triggerSelect);
    g.addEventListener('keydown', (evt) => {
      if (evt.key === 'Enter' || evt.key === ' ') {
        evt.preventDefault();
        triggerSelect();
      }
    });

    nodeLayer.appendChild(g);
  }

  svgEl.appendChild(bgLayer);
  svgEl.appendChild(edgeLayer);
  svgEl.appendChild(nodeLayer);
}
