// 小樹苗 AI 伴學家教（Kid DeepTutor）主控程式

import { SUBJECTS, CURRICULUM_NODES } from '../data/curriculum.js';
import { renderKnowledgeGraph } from './graph.js';
import { askSocraticTutor, getApiKey, saveApiKey, hasApiKey } from './ai.js';

const STORAGE_KEY = 'kid_deeptutor_v1';

const GRADE_NAMES = {
  all: '全部 1–6 年級',
  1: '一年級',
  2: '二年級',
  3: '三年級',
  4: '四年級',
  5: '五年級',
  6: '六年級'
};

const STATUS_META = {
  new: { label: '🌱 未探索', cls: '' },
  learning: { label: '🧭 學習中', cls: 'honey' },
  needs_help: { label: '🩹 需加強鷹架', cls: 'coral' },
  mastered: { label: '🌟 已精熟點亮', cls: 'sage' }
};

const QUICK_ASKS = {
  math: ['通分怎麼算？', '1/2 + 1/3 怎麼做？', '6 × 7 忘記口訣怎麼辦？', '圓面積公式為什麼要半徑×半徑？'],
  chinese: ['什麼是譬喻和擬人法？', '怎麼找文章段落大意？', '成語畫蛇添足什麼意思？'],
  science: ['為什麼燈泡串聯比較暗？', '怎麼分辨酸性和鹼性？', '槓桿怎麼樣才會省力？'],
  social: ['台灣唯一不靠海是哪個縣市？', '荷蘭時代留下什麼古蹟？', '什麼是民主投票？']
};

const NODE_BY_ID = new Map(CURRICULUM_NODES.map((n) => [n.id, n]));
const SUBJECT_BY_ID = new Map(SUBJECTS.map((s) => [s.id, s]));

function loadState() {
  const defaults = {
    studentName: '小樹苗同學',
    selectedSubject: 'math',
    selectedGrade: 'all',
    selectedNodeId: 'm5_frac_add',
    activeTab: 'graph',
    ttsEnabled: true,
    progress: {
      m1_add: { status: 'mastered', mistakes: 0, attempts: 1, lastSeen: Date.now() - 86400000 },
      m2_mul: { status: 'mastered', mistakes: 0, attempts: 1, lastSeen: Date.now() - 43200000 }
    }
  };
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return defaults;
    const parsed = JSON.parse(raw);
    return {
      ...defaults,
      ...parsed,
      progress: parsed.progress && typeof parsed.progress === 'object' ? parsed.progress : defaults.progress
    };
  } catch {
    return defaults;
  }
}

const state = loadState();

// 鷹架教室即時互動狀態
let tutorSession = {
  nodeId: state.selectedNodeId,
  stepIdx: 0,
  stepCleared: false,
  completed: false,
  wrongPicked: new Set(),
  feedbackType: 'normal', // 'normal' | 'warn' | 'celebrate'
  feedbackText: ''
};

let chatHistory = [
  {
    role: 'tutor',
    text: '🦉 哈囉！我是貓頭鷹伴學老師。寫作業哪一題卡住了嗎？把題目或不懂的觀念打在下面，我會一步一步搭鷹架帶你自己想出答案！',
    matchedNodeId: null
  }
];

function saveState() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({
      studentName: state.studentName,
      selectedSubject: state.selectedSubject,
      selectedGrade: state.selectedGrade,
      selectedNodeId: state.selectedNodeId,
      ttsEnabled: state.ttsEnabled,
      progress: state.progress
    }));
  } catch {
    // ignore
  }
}

// =======================================================
// DOM References
// =======================================================
const $ = (sel) => document.querySelector(sel);
const $$ = (sel) => Array.from(document.querySelectorAll(sel));

const els = {
  greeting: $('#student-greeting'),
  aiStatusBtn: $('#btn-ai-settings'),
  ttsToggleBtn: $('#btn-tts-toggle'),
  gradePills: $('#grade-pills'),
  subjPills: $('#subject-pills'),
  modeTabs: $$('.mode-tab'),
  panels: {
    graph: $('#panel-graph'),
    tutor: $('#panel-tutor'),
    clinic: $('#panel-clinic')
  },
  kgSvg: $('#kg-svg'),
  graphHeading: $('#graph-heading'),
  nodeInspector: $('#node-inspector'),

  // Tab 2 Tutor
  tutorNodeTitle: $('#tutor-node-title'),
  tutorNodeMeta: $('#tutor-node-meta'),
  scaffoldLadder: $('#scaffold-ladder'),
  tutorProblem: $('#tutor-problem'),
  owlBubble: $('#owl-bubble'),
  owlFace: $('#owl-face'),
  owlMsg: $('#owl-msg'),
  prereqAlertBox: $('#tutor-prereq-alert'),
  choiceGrid: $('#choice-grid'),
  tutorNextRow: $('#tutor-next-row'),
  btnSpeakHint: $('#btn-speak-hint'),
  btnBackGraph: $('#btn-back-graph'),

  // Chat
  chatModeBadge: $('#chat-mode-badge'),
  quickAskRow: $('#quick-ask-row'),
  chatLog: $('#chat-log'),
  chatForm: $('#chat-form'),
  chatInput: $('#chat-input'),
  chatSendBtn: $('#chat-send-btn'),

  // Tab 3 Clinic
  statsGrid: $('#clinic-stats'),
  clinicList: $('#clinic-list'),
  subjectBars: $('#subject-bars'),
  btnCopyReport: $('#btn-copy-report'),
  btnResetProgress: $('#btn-reset-progress'),

  // Modal & Toast
  modal: $('#settings-modal'),
  inputStudentName: $('#input-student-name'),
  inputApiKey: $('#input-gemini-key'),
  btnSaveSettings: $('#btn-save-settings'),
  btnClearKey: $('#btn-clear-key'),
  btnCloseModal: $('#btn-close-modal'),
  toast: $('#toast')
};

// =======================================================
// Helpers: Toast & Voice TTS
// =======================================================
let toastTimer = null;
function showToast(msg) {
  if (!els.toast) return;
  els.toast.textContent = msg;
  els.toast.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => els.toast.classList.remove('show'), 2600);
}

function speakText(text) {
  if (!state.ttsEnabled || !('speechSynthesis' in window)) return;
  try {
    window.speechSynthesis.cancel();
    const clean = text.replace(/[\u{1F300}-\u{1FAFF}]/gu, '').trim();
    if (!clean) return;
    const utter = new SpeechSynthesisUtterance(clean);
    utter.lang = 'zh-TW';
    utter.rate = 0.96;
    utter.pitch = 1.04;
    window.speechSynthesis.speak(utter);
  } catch {
    // ignore speech errors
  }
}

function getFilteredNodes() {
  return CURRICULUM_NODES.filter((n) => {
    const okSubj = n.subject === state.selectedSubject;
    const okGrade = state.selectedGrade === 'all' || n.grade === Number(state.selectedGrade);
    return okSubj && okGrade;
  });
}

function getNextDependentNodes(nodeId) {
  return CURRICULUM_NODES.filter((n) => (n.prereqs || []).includes(nodeId));
}

function getNodeStatus(nodeId) {
  return state.progress[nodeId]?.status || 'new';
}

function ensureNodeProgress(nodeId) {
  if (!state.progress[nodeId]) {
    state.progress[nodeId] = { status: 'new', mistakes: 0, attempts: 0, lastSeen: Date.now() };
  }
  return state.progress[nodeId];
}

// =======================================================
// Topbar & Filters
// =======================================================
function renderTopbar() {
  if (els.greeting) {
    els.greeting.textContent = `歡迎回來，${state.studentName}！點亮你的 1–6 年級知識樹`;
  }
  const connected = hasApiKey();
  if (els.aiStatusBtn) {
    els.aiStatusBtn.classList.toggle('connected', connected);
    els.aiStatusBtn.innerHTML = connected
      ? '✨ <span class="hide-sm">Gemini AI 已連線</span>'
      : '⚙️ <span class="hide-sm">AI大腦與設定</span>';
  }
  if (els.ttsToggleBtn) {
    els.ttsToggleBtn.textContent = state.ttsEnabled ? '🔊 朗讀開' : '🔇 靜音中';
  }
  if (els.chatModeBadge) {
    els.chatModeBadge.textContent = connected
      ? '✨ Gemini 雲端蘇格拉底大腦'
      : '🟢 離線蘇格拉底大腦（免金鑰可用）';
    els.chatModeBadge.className = `meta-tag ${connected ? 'sage' : 'honey'}`;
  }
}

function renderFilters() {
  // 年級膠囊
  const gradeKeys = ['all', 1, 2, 3, 4, 5, 6];
  els.gradePills.innerHTML = '';
  for (const g of gradeKeys) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `grade-pill${String(state.selectedGrade) === String(g) ? ' active' : ''}`;
    btn.textContent = g === 'all' ? '全部 1–6 年級' : `${g}年級`;
    btn.addEventListener('click', () => {
      state.selectedGrade = g;
      const visible = getFilteredNodes();
      if (visible.length > 0 && !visible.some((n) => n.id === state.selectedNodeId)) {
        state.selectedNodeId = visible[0].id;
      }
      saveState();
      renderFilters();
      renderGraphPanel();
    });
    els.gradePills.appendChild(btn);
  }

  // 科目膠囊
  els.subjPills.innerHTML = '';
  for (const s of SUBJECTS) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `subj-pill${state.selectedSubject === s.id ? ' active' : ''}`;
    btn.textContent = s.name;
    btn.addEventListener('click', () => {
      state.selectedSubject = s.id;
      const visible = getFilteredNodes();
      if (visible.length > 0 && !visible.some((n) => n.id === state.selectedNodeId)) {
        state.selectedNodeId = visible[0].id;
      }
      saveState();
      renderFilters();
      renderGraphPanel();
      renderQuickAsks();
    });
    els.subjPills.appendChild(btn);
  }
}

function switchTab(tabId) {
  state.activeTab = tabId;
  els.modeTabs.forEach((btn) => {
    const active = btn.dataset.tab === tabId;
    btn.classList.toggle('active', active);
    btn.setAttribute('aria-selected', String(active));
  });
  Object.entries(els.panels).forEach(([id, panel]) => {
    panel.classList.toggle('active', id === tabId);
  });

  if (tabId === 'graph') renderGraphPanel();
  if (tabId === 'tutor') renderTutorPanel();
  if (tabId === 'clinic') renderClinicPanel();
}

// =======================================================
// TAB 1: Knowledge Graph & Node Inspector
// =======================================================
function renderGraphPanel() {
  const visible = getFilteredNodes();
  const subj = SUBJECT_BY_ID.get(state.selectedSubject);
  if (els.graphHeading) {
    const gLabel = GRADE_NAMES[state.selectedGrade] || `${state.selectedGrade}年級`;
    els.graphHeading.textContent = `${subj.name} 知識星圖（${gLabel}）`;
  }

  if (visible.length > 0 && !visible.some((n) => n.id === state.selectedNodeId)) {
    state.selectedNodeId = visible[0].id;
  }

  renderKnowledgeGraph(els.kgSvg, {
    nodes: visible,
    progressMap: state.progress,
    selectedId: state.selectedNodeId,
    onSelect: (nodeId) => {
      state.selectedNodeId = nodeId;
      saveState();
      renderGraphPanel();
    }
  });

  renderNodeInspector(NODE_BY_ID.get(state.selectedNodeId) || visible[0]);
}

function renderNodeInspector(node) {
  if (!node) {
    els.nodeInspector.innerHTML = '<p class="card-sub">請在左側星圖點選一個知識節點，看看它的先備概念！</p>';
    return;
  }
  const subj = SUBJECT_BY_ID.get(node.subject);
  const status = getNodeStatus(node.id);
  const stMeta = STATUS_META[status] || STATUS_META.new;
  const prereqNodes = (node.prereqs || []).map((id) => NODE_BY_ID.get(id)).filter(Boolean);
  const nextNodes = getNextDependentNodes(node.id);
  const prog = state.progress[node.id];

  const prereqHtml = prereqNodes.length > 0
    ? prereqNodes.map((pn) => {
        const ps = getNodeStatus(pn.id);
        const icon = ps === 'mastered' ? '🌟' : ps === 'needs_help' ? '🩹' : '🌱';
        return `<button type="button" class="btn btn-sm" data-jump-node="${pn.id}">${icon} ${pn.grade}年級・${pn.title}</button>`;
      }).join('')
    : '<span class="card-sub">這是起始基礎單元，不需要先備知識，直接開始探險！</span>';

  const nextHtml = nextNodes.length > 0
    ? nextNodes.map((nn) => `<button type="button" class="btn btn-sm" data-jump-node="${nn.id}">🚀 ${nn.grade}年級・${nn.title}</button>`).join('')
    : '<span class="card-sub">🎉 恭喜！這是高年級進階總整單元！</span>';

  els.nodeInspector.innerHTML = `
    <div class="tag-row">
      <span class="meta-tag">${subj.name}</span>
      <span class="meta-tag">${node.grade}年級</span>
      <span class="meta-tag ${stMeta.cls}">${stMeta.label}</span>
    </div>
    <h3 style="margin:2px 0 0;font-size:1.25rem;font-weight:900;">${node.title}</h3>
    <p style="margin:0;font-size:0.92rem;color:var(--ink-muted);font-weight:700;">${node.summary}</p>

    <div class="prereq-box">
      <div style="font-size:0.82rem;font-weight:900;color:var(--sage-dark);">📝 本單元實戰挑戰題</div>
      <div style="margin-top:4px;font-size:0.9rem;font-weight:800;">${node.problem}</div>
    </div>

    <div class="prereq-box">
      <div style="font-size:0.82rem;font-weight:900;color:var(--ink-muted);">🔗 先備知識鷹架（點選可先回頭複習）</div>
      <div class="prereq-chips">${prereqHtml}</div>
    </div>

    <div class="prereq-box">
      <div style="font-size:0.82rem;font-weight:900;color:var(--ink-muted);">🚀 學會後可以解鎖的進階單元</div>
      <div class="prereq-chips">${nextHtml}</div>
    </div>

    ${prog && prog.attempts > 0
      ? `<div style="font-size:0.8rem;font-weight:800;color:var(--ink-soft);">已練習 ${prog.attempts} 次・累計答錯引導 ${prog.mistakes} 次</div>`
      : ''}

    <button type="button" class="btn btn-sage" id="btn-start-scaffold" style="width:100%;padding:13px;font-size:1rem;">
      🦉 進入三層鷹架伴學教室
    </button>
  `;

  els.nodeInspector.querySelectorAll('[data-jump-node]').forEach((btn) => {
    btn.addEventListener('click', () => {
      jumpToNodeOnGraph(btn.dataset.jumpNode);
    });
  });

  const startBtn = els.nodeInspector.querySelector('#btn-start-scaffold');
  if (startBtn) {
    startBtn.addEventListener('click', () => {
      startTutorForNode(node.id);
    });
  }
}

function jumpToNodeOnGraph(nodeId) {
  const target = NODE_BY_ID.get(nodeId);
  if (!target) return;
  state.selectedSubject = target.subject;
  if (state.selectedGrade !== 'all' && Number(state.selectedGrade) !== target.grade) {
    state.selectedGrade = 'all';
  }
  state.selectedNodeId = target.id;
  saveState();
  renderFilters();
  switchTab('graph');
  showToast(`已定位到「${target.grade}年級・${target.title}」`);
}

// =======================================================
// TAB 2: 3-Step Socratic Scaffolding Classroom
// =======================================================
function startTutorForNode(nodeId) {
  const node = NODE_BY_ID.get(nodeId);
  if (!node) return;
  state.selectedNodeId = nodeId;
  state.selectedSubject = node.subject;
  const prog = ensureNodeProgress(nodeId);
  prog.attempts += 1;
  prog.lastSeen = Date.now();
  if (prog.status === 'new') prog.status = 'learning';
  saveState();

  tutorSession = {
    nodeId,
    stepIdx: 0,
    stepCleared: false,
    completed: false,
    wrongPicked: new Set(),
    feedbackType: 'normal',
    feedbackText: node.steps[0].owl
  };

  renderFilters();
  renderQuickAsks();
  switchTab('tutor');
  speakText(node.steps[0].owl);
}

function renderTutorPanel() {
  const node = NODE_BY_ID.get(tutorSession.nodeId) || NODE_BY_ID.get(state.selectedNodeId) || CURRICULUM_NODES[0];
  if (tutorSession.nodeId !== node.id) {
    tutorSession = {
      nodeId: node.id,
      stepIdx: 0,
      stepCleared: false,
      completed: false,
      wrongPicked: new Set(),
      feedbackType: 'normal',
      feedbackText: node.steps[0].owl
    };
  }

  const subj = SUBJECT_BY_ID.get(node.subject);
  const status = getNodeStatus(node.id);
  const stMeta = STATUS_META[status] || STATUS_META.new;
  const step = node.steps[tutorSession.stepIdx];

  els.tutorNodeTitle.textContent = node.title;
  els.tutorNodeMeta.innerHTML = `
    <span class="meta-tag">${subj.name}</span>
    <span class="meta-tag">${node.grade}年級</span>
    <span class="meta-tag ${stMeta.cls}">${stMeta.label}</span>
  `;

  // 3 層鷹架階梯條
  els.scaffoldLadder.innerHTML = node.steps.map((st, idx) => {
    let cls = 'ladder-step';
    let prefix = `${idx + 1}.`;
    if (tutorSession.completed || idx < tutorSession.stepIdx || (idx === tutorSession.stepIdx && tutorSession.stepCleared)) {
      cls += ' done';
      prefix = '✅';
    } else if (idx === tutorSession.stepIdx) {
      cls += ' active';
      prefix = '🪜';
    }
    const shortTitle = st.stage.replace(/^第\s*\d+\s*層鷹架[：:]/, '').trim();
    return `<div class="${cls}">${prefix} 第${idx + 1}層<br><span style="font-size:0.75rem;font-weight:700;">${shortTitle}</span></div>`;
  }).join('');

  els.tutorProblem.textContent = node.problem;

  // 貓頭鷹老師對話氣泡
  els.owlBubble.className = 'owl-bubble';
  if (tutorSession.feedbackType === 'warn') {
    els.owlBubble.classList.add('warn');
    els.owlFace.textContent = '🧐';
  } else if (tutorSession.feedbackType === 'celebrate') {
    els.owlBubble.classList.add('celebrate');
    els.owlFace.textContent = '🎉';
  } else {
    els.owlFace.textContent = '🦉';
  }
  els.owlMsg.textContent = tutorSession.feedbackText || step.owl;

  // 若孩子答錯且此節點有未精熟的先備知識，自動跳出先備補救按鈕！
  const unmasteredPrereqs = (node.prereqs || [])
    .map((id) => NODE_BY_ID.get(id))
    .filter((pn) => pn && getNodeStatus(pn.id) !== 'mastered');

  if (tutorSession.wrongPicked.size > 0 && unmasteredPrereqs.length > 0 && !tutorSession.completed) {
    els.prereqAlertBox.hidden = false;
    els.prereqAlertBox.innerHTML = `
      <div style="font-size:0.84rem;font-weight:900;color:#9E3022;margin-bottom:6px;">
        🩹 貓頭鷹鷹架偵測：覺得這步有點抽象嗎？可以先回頭點亮它的先備觀念喔！
      </div>
      <div class="prereq-chips">
        ${unmasteredPrereqs.map((pn) => `<button type="button" class="btn btn-sm btn-honey" data-repair-node="${pn.id}">🪜 去補救：${pn.grade}年級・${pn.title}</button>`).join('')}
      </div>
    `;
    els.prereqAlertBox.querySelectorAll('[data-repair-node]').forEach((btn) => {
      btn.addEventListener('click', () => startTutorForNode(btn.dataset.repairNode));
    });
  } else {
    els.prereqAlertBox.hidden = true;
    els.prereqAlertBox.innerHTML = '';
  }

  // 選項按鈕
  const letters = ['A', 'B', 'C', 'D'];
  els.choiceGrid.innerHTML = '';
  step.options.forEach((opt, idx) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'choice-btn';
    if (tutorSession.wrongPicked.has(idx)) {
      btn.classList.add('wrong');
      btn.disabled = true;
    }
    if (tutorSession.stepCleared && idx === step.ans) {
      btn.classList.add('correct');
    }
    if (tutorSession.stepCleared || tutorSession.completed) {
      btn.disabled = true;
    }
    btn.textContent = `${letters[idx]}. ${opt}`;
    btn.addEventListener('click', () => handleChoiceClick(node, step, idx));
    els.choiceGrid.appendChild(btn);
  });

  // 下一步 / 破關操作列
  els.tutorNextRow.innerHTML = '';
  if (tutorSession.completed) {
    const nextNodes = getNextDependentNodes(node.id);
    const sameSubjectNext = nextNodes[0] || CURRICULUM_NODES.find((n) => n.subject === node.subject && getNodeStatus(n.id) !== 'mastered');

    const replayBtn = document.createElement('button');
    replayBtn.type = 'button';
    replayBtn.className = 'btn';
    replayBtn.textContent = '🔄 再練習一次';
    replayBtn.addEventListener('click', () => startTutorForNode(node.id));
    els.tutorNextRow.appendChild(replayBtn);

    if (sameSubjectNext) {
      const nextBtn = document.createElement('button');
      nextBtn.type = 'button';
      nextBtn.className = 'btn btn-sage';
      nextBtn.textContent = `🌟 挑戰下一站：${sameSubjectNext.title}`;
      nextBtn.addEventListener('click', () => startTutorForNode(sameSubjectNext.id));
      els.tutorNextRow.appendChild(nextBtn);
    }

    const mapBtn = document.createElement('button');
    mapBtn.type = 'button';
    mapBtn.className = 'btn btn-honey';
    mapBtn.textContent = '🗺️ 去看發亮的知識星圖';
    mapBtn.addEventListener('click', () => switchTab('graph'));
    els.tutorNextRow.appendChild(mapBtn);
  } else if (tutorSession.stepCleared) {
    const nextStepBtn = document.createElement('button');
    nextStepBtn.type = 'button';
    nextStepBtn.className = 'btn btn-sage';
    nextStepBtn.style.width = '100%';
    nextStepBtn.textContent = `🪜 太棒了！踏上第 ${tutorSession.stepIdx + 2} 層鷹架 →`;
    nextStepBtn.addEventListener('click', () => {
      tutorSession.stepIdx += 1;
      tutorSession.stepCleared = false;
      tutorSession.wrongPicked = new Set();
      tutorSession.feedbackType = 'normal';
      tutorSession.feedbackText = node.steps[tutorSession.stepIdx].owl;
      renderTutorPanel();
      speakText(tutorSession.feedbackText);
    });
    els.tutorNextRow.appendChild(nextStepBtn);
  }

  renderQuickAsks();
  renderChatLog();
}

function handleChoiceClick(node, step, pickedIdx) {
  if (tutorSession.stepCleared || tutorSession.completed) return;
  const prog = ensureNodeProgress(node.id);
  prog.lastSeen = Date.now();

  if (pickedIdx === step.ans) {
    tutorSession.stepCleared = true;
    const isLast = tutorSession.stepIdx === node.steps.length - 1;
    if (isLast) {
      tutorSession.completed = true;
      tutorSession.feedbackType = 'celebrate';
      tutorSession.feedbackText = step.rightTip;
      prog.status = 'mastered';
      showToast(`🌟 恭喜！已點亮「${node.title}」知識星圖！`);
    } else {
      tutorSession.feedbackType = 'normal';
      tutorSession.feedbackText = `✅ ${step.rightTip}`;
    }
    saveState();
    renderTutorPanel();
    speakText(tutorSession.feedbackText);
  } else {
    tutorSession.wrongPicked.add(pickedIdx);
    tutorSession.feedbackType = 'warn';
    tutorSession.feedbackText = `💡 沒關係，差一點點！${step.wrongTip}`;
    prog.mistakes += 1;
    if (prog.status !== 'mastered') {
      prog.status = 'needs_help';
    }
    saveState();
    renderTutorPanel();
    speakText(step.wrongTip);
  }
}

// =======================================================
// Free-Ask Socratic Homework Chat
// =======================================================
function renderQuickAsks() {
  if (!els.quickAskRow) return;
  const list = QUICK_ASKS[state.selectedSubject] || QUICK_ASKS.math;
  els.quickAskRow.innerHTML = '';
  for (const text of list) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'btn btn-sm';
    btn.textContent = text;
    btn.addEventListener('click', () => {
      els.chatInput.value = text;
      submitChatQuestion(text);
    });
    els.quickAskRow.appendChild(btn);
  }
}

function renderChatLog() {
  if (!els.chatLog) return;
  els.chatLog.innerHTML = '';
  for (const msg of chatHistory) {
    const div = document.createElement('div');
    div.className = `chat-msg ${msg.role}`;
    div.textContent = msg.text;

    if (msg.role === 'tutor' && msg.matchedNodeId) {
      const target = NODE_BY_ID.get(msg.matchedNodeId);
      if (target) {
        const jumpWrap = document.createElement('div');
        jumpWrap.style.marginTop = '8px';
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'btn btn-sm btn-honey';
        btn.textContent = `🪜 打開「${target.grade}年級・${target.title}」三層鷹架`;
        btn.addEventListener('click', () => startTutorForNode(target.id));
        jumpWrap.appendChild(btn);
        div.appendChild(jumpWrap);
      }
    }
    els.chatLog.appendChild(div);
  }
  els.chatLog.scrollTop = els.chatLog.scrollHeight;
}

async function submitChatQuestion(rawText) {
  const q = rawText.trim();
  if (!q) return;

  els.chatInput.value = '';
  els.chatSendBtn.disabled = true;
  chatHistory.push({ role: 'student', text: q });
  renderChatLog();

  const activeNode = NODE_BY_ID.get(tutorSession.nodeId) || NODE_BY_ID.get(state.selectedNodeId);
  const res = await askSocraticTutor({
    question: q,
    activeNode,
    allNodes: CURRICULUM_NODES,
    studentName: state.studentName,
    chatHistory
  });

  chatHistory.push({
    role: 'tutor',
    text: res.reply,
    matchedNodeId: res.matchedNodeId
  });
  els.chatSendBtn.disabled = false;
  renderChatLog();
  speakText(res.reply);
}

// =======================================================
// TAB 3: Weakness Clinic & Parent/Teacher Diagnosis Report
// =======================================================
function renderClinicPanel() {
  const total = CURRICULUM_NODES.length;
  let masteredCount = 0;
  let needsHelpCount = 0;
  let totalAttempts = 0;

  for (const n of CURRICULUM_NODES) {
    const p = state.progress[n.id];
    if (!p) continue;
    if (p.status === 'mastered') masteredCount += 1;
    if (p.status === 'needs_help') needsHelpCount += 1;
    totalAttempts += p.attempts || 0;
  }

  const pct = Math.round((masteredCount / total) * 100);

  els.statsGrid.innerHTML = `
    <div class="stat-card">
      <div class="stat-label">🌟 已點亮知識節點</div>
      <div class="stat-num">${masteredCount} / ${total}</div>
    </div>
    <div class="stat-card">
      <div class="stat-label">📈 108 課綱精熟率</div>
      <div class="stat-num">${pct}%</div>
    </div>
    <div class="stat-card">
      <div class="stat-label">🩹 待加強鷹架節點</div>
      <div class="stat-num" style="color:${needsHelpCount > 0 ? 'var(--coral)' : 'var(--sage)'};">${needsHelpCount}</div>
    </div>
    <div class="stat-card">
      <div class="stat-label">🦉 累計伴學次數</div>
      <div class="stat-num">${totalAttempts}</div>
    </div>
  `;

  // 需補救 / 進行中節點處方箋
  const struggleNodes = CURRICULUM_NODES.filter((n) => {
    const st = getNodeStatus(n.id);
    return st === 'needs_help' || st === 'learning';
  });

  if (struggleNodes.length === 0) {
    // 推薦下一個尚未探索的節點
    const recommended = CURRICULUM_NODES.filter((n) => getNodeStatus(n.id) === 'new').slice(0, 3);
    els.clinicList.innerHTML = recommended.map((n) => {
      const subj = SUBJECT_BY_ID.get(n.subject);
      return `
        <div class="clinic-item">
          <div>
            <div class="tag-row" style="margin-bottom:6px;">
              <span class="meta-tag sage">✨ 推薦下一步挑戰</span>
              <span class="meta-tag">${subj.name}・${n.grade}年級</span>
            </div>
            <div style="font-size:1.04rem;font-weight:900;">${n.title}</div>
            <p class="card-sub">${n.summary}</p>
          </div>
          <button type="button" class="btn btn-sage btn-sm" data-clinic-start="${n.id}">🦉 開始搭鷹架學習</button>
        </div>
      `;
    }).join('');
  } else {
    els.clinicList.innerHTML = struggleNodes.map((n) => {
      const subj = SUBJECT_BY_ID.get(n.subject);
      const p = state.progress[n.id] || {};
      const isHelp = p.status === 'needs_help';
      const prereqs = (n.prereqs || []).map((id) => NODE_BY_ID.get(id)).filter(Boolean);
      const prereqBtns = prereqs.length > 0
        ? prereqs.map((pn) => `<button type="button" class="btn btn-sm btn-honey" data-clinic-start="${pn.id}">🩹 補先備：${pn.title}</button>`).join('')
        : '';

      return `
        <div class="clinic-item">
          <div>
            <div class="tag-row" style="margin-bottom:6px;">
              <span class="meta-tag ${isHelp ? 'coral' : 'honey'}">${isHelp ? '🩹 曾卡關・需加強' : '🧭 學習進行中'}</span>
              <span class="meta-tag">${subj.name}・${n.grade}年級</span>
            </div>
            <div style="font-size:1.05rem;font-weight:900;">${n.title}</div>
            <p class="card-sub">
              ${prereqs.length > 0
                ? `系統自動追蹤圖譜：建議先複習先備概念「${prereqs.map((x) => x.title).join('」、「')}」，再回來重闖本關！`
                : '這是最核心的起點觀念，再用三層鷹架慢慢想一次一定會懂！'}
            </p>
          </div>
          <div style="display:flex;gap:8px;flex-wrap:wrap;">
            ${prereqBtns}
            <button type="button" class="btn btn-sm btn-sage" data-clinic-start="${n.id}">🦉 重新挑戰本關</button>
          </div>
        </div>
      `;
    }).join('');
  }

  els.clinicList.querySelectorAll('[data-clinic-start]').forEach((btn) => {
    btn.addEventListener('click', () => startTutorForNode(btn.dataset.clinicStart));
  });

  // 各科精熟度長條圖
  els.subjectBars.innerHTML = SUBJECTS.map((subj) => {
    const subNodes = CURRICULUM_NODES.filter((n) => n.subject === subj.id);
    const done = subNodes.filter((n) => getNodeStatus(n.id) === 'mastered').length;
    const spct = Math.round((done / subNodes.length) * 100);
    return `
      <div style="margin-bottom:10px;">
        <div style="display:flex;justify-content:space-between;font-size:0.86rem;font-weight:900;margin-bottom:4px;">
          <span>${subj.name}</span>
          <span>${done} / ${subNodes.length} 精熟（${spct}%）</span>
        </div>
        <div style="height:12px;border-radius:999px;background:var(--bg-warm);border:1.5px solid var(--border-strong);overflow:hidden;">
          <div style="height:100%;width:${spct}%;background:${subj.color};transition:width 0.25s ease;"></div>
        </div>
      </div>
    `;
  }).join('');
}

function copyParentReport() {
  const mastered = CURRICULUM_NODES.filter((n) => getNodeStatus(n.id) === 'mastered');
  const help = CURRICULUM_NODES.filter((n) => getNodeStatus(n.id) === 'needs_help');
  const lines = [
    `【小樹苗 AI 伴學家教｜學習鷹架診斷報告】`,
    `學生：${state.studentName}`,
    `總精熟進度：${mastered.length} / ${CURRICULUM_NODES.length} 個知識節點（${Math.round((mastered.length / CURRICULUM_NODES.length) * 100)}%）`,
    `已精熟單元：${mastered.length ? mastered.map((n) => `${n.grade}年級${n.title}`).join('、') : '尚在起步階段'}`,
    `建議加強鷹架：${help.length ? help.map((n) => `${n.grade}年級${n.title}`).join('、') : '目前無紅燈錯題，表現超棒！'}`
  ];
  const text = lines.join('\n');
  if (navigator.clipboard && navigator.clipboard.writeText) {
    navigator.clipboard.writeText(text).then(
      () => showToast('📋 已複製家長／老師診斷報告，可直接貼到 LINE！'),
      () => showToast('📋 報告已產生（瀏覽器限制無法自動複製）')
    );
  } else {
    showToast('📋 已整理診斷報告！');
  }
}

// =======================================================
// Settings Modal & Global Events
// =======================================================
function openSettingsModal() {
  els.inputStudentName.value = state.studentName;
  els.inputApiKey.value = getApiKey();
  els.modal.classList.add('open');
}

function closeSettingsModal() {
  els.modal.classList.remove('open');
}

function bindEvents() {
  els.modeTabs.forEach((btn) => {
    btn.addEventListener('click', () => switchTab(btn.dataset.tab));
  });

  els.aiStatusBtn.addEventListener('click', openSettingsModal);
  els.btnCloseModal.addEventListener('click', closeSettingsModal);
  els.modal.addEventListener('click', (e) => {
    if (e.target === els.modal) closeSettingsModal();
  });

  els.btnSaveSettings.addEventListener('click', () => {
    const name = els.inputStudentName.value.trim() || '小樹苗同學';
    state.studentName = name;
    saveApiKey(els.inputApiKey.value);
    saveState();
    renderTopbar();
    closeSettingsModal();
    showToast(hasApiKey() ? '✨ 已儲存設定並啟用 Gemini AI 大腦！' : '✅ 已儲存學生設定（離線大腦模式）');
  });

  els.btnClearKey.addEventListener('click', () => {
    els.inputApiKey.value = '';
    saveApiKey('');
    renderTopbar();
    showToast('已清除本機金鑰，切回 100% 離線模式');
  });

  els.ttsToggleBtn.addEventListener('click', () => {
    state.ttsEnabled = !state.ttsEnabled;
    if (!state.ttsEnabled && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
    saveState();
    renderTopbar();
    showToast(state.ttsEnabled ? '🔊 已開啟貓頭鷹語音朗讀' : '🔇 已切換為靜音模式');
  });

  els.btnSpeakHint.addEventListener('click', () => {
    const msg = els.owlMsg?.textContent || '';
    if (!state.ttsEnabled) {
      state.ttsEnabled = true;
      saveState();
      renderTopbar();
    }
    speakText(msg);
  });

  els.btnBackGraph.addEventListener('click', () => switchTab('graph'));

  els.chatForm.addEventListener('submit', (e) => {
    e.preventDefault();
    submitChatQuestion(els.chatInput.value);
  });

  els.btnCopyReport.addEventListener('click', copyParentReport);

  els.btnResetProgress.addEventListener('click', () => {
    state.progress = {};
    saveState();
    renderClinicPanel();
    renderGraphPanel();
    showToast('🔄 已重設全部知識星圖進度');
  });
}

// Register offline PWA Service Worker
if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js').catch(() => {});
  });
}

// Boot
bindEvents();
renderTopbar();
renderFilters();
renderGraphPanel();
renderQuickAsks();
renderChatLog();
