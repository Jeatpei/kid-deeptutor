// 蘇格拉底鷹架 AI 家教引擎（免金鑰離線智慧引擎 ＋ 選配 BYOK 免費 Gemini API）

const API_KEY_STORAGE = 'kid_deeptutor_gemini_key';

export function getApiKey() {
  try {
    return (localStorage.getItem(API_KEY_STORAGE) || '').trim();
  } catch {
    return '';
  }
}

export function saveApiKey(key) {
  try {
    const clean = (key || '').trim();
    if (clean) {
      localStorage.setItem(API_KEY_STORAGE, clean);
    } else {
      localStorage.removeItem(API_KEY_STORAGE);
    }
  } catch {
    // ignore storage errors
  }
}

export function hasApiKey() {
  return getApiKey().length > 10;
}

// 關鍵字對照 44 個台灣 108 課綱知識節點
const NODE_KEYWORDS = {
  m1_add: ['進位', '湊十', '20以內', '加法', '減法', '加起來'],
  m1_clock: ['時鐘', '時針', '分針', '幾點', '時間', '半點'],
  m2_mul: ['乘法', '九九', '倍數', '幾倍', '連加'],
  m2_len: ['公分', '公尺', '長度', '單位換算', 'cm', '跳遠'],
  m3_div: ['除法', '平分', '餘數', '商', '分給'],
  m3_frac: ['分數', '分子', '分母', '幾分之幾', '披薩'],
  m3_decimal: ['小數', '小數點', '十分位', '0.1', '一位小數'],
  m4_area: ['面積', '周長', '長方形', '正方形', '平方公分'],
  m4_angle: ['角度', '直角', '銳角', '鈍角', '量角器', '三角形', '180度'],
  m4_mixed: ['四則運算', '先乘除', '後加減', '括號', '混合算式'],
  m5_factor: ['因數', '倍數', '公因數', '公倍數', '整除', '最小公倍數', '最大公因數'],
  m5_frac_add: ['通分', '異分母', '擴分', '約分', '分數加減', '分數相加'],
  m5_volume: ['體積', '長方體', '正方體', '立方公分', '長寬高'],
  m5_percent: ['百分率', '百分比', '打折', '打8折', '打八折', '折數', '%', '折扣'],
  m6_ratio: ['比', '比值', '比例', '最簡整數比', '調配'],
  m6_speed: ['速率', '速度', '距離', '每秒', '時速', '分速', '跑多快'],
  m6_circle: ['圓面積', '圓周', '圓周率', '3.14', '半徑', '直徑'],
  m6_avg: ['基準量', '比較量', '平均數', '母子和', '幾倍', '線段圖'],
  c1_zhuyin: ['注音', '聲調', '拼音', '一聲', '二聲', '三聲', '四聲', '輕聲'],
  c2_sentence: ['標點', '造句', '句號', '問號', '驚嘆號', '逗號', '因為所以'],
  c3_rhetoric: ['修辭', '譬喻', '擬人', '誇飾', '排比', '好像', '修辭法'],
  c3_assoc: ['關聯詞', '複句', '雖然', '但是', '轉折', '不但', '而且', '只要'],
  c4_idiom: ['成語', '畫蛇添足', '守株待兔', '井底之蛙', '半途而廢', '一舉兩得'],
  c4_structure: ['作文', '起承轉合', '記敘文', '四段', '結尾', '五感'],
  c5_summary: ['大意', '段落', '閱讀測驗', '文章主旨', '摘要', '重點'],
  c5_argument: ['議論文', '論點', '論據', '論證', '立場', '說服'],
  c6_poem: ['唐詩', '古詩', '絕句', '律詩', '靜夜思', '李白', '押韻'],
  c6_classical: ['文言文', '古文', '司馬光', '之', '曰', '破缸', '翻譯'],
  s3_plant: ['植物', '根', '莖', '葉', '花', '光合作用', '水分'],
  s3_magnet: ['磁鐵', '磁極', '同極相斥', '異極相吸', '指北針', '磁浮'],
  s4_circuit: ['電路', '燈泡', '電池', '串聯', '並聯', '通路', '斷路', '不亮'],
  s4_acid: ['酸鹼', '石蕊', '紫色高麗菜', '酸性', '鹼性', '中性', '檸檬', '肥皂'],
  s5_sun: ['太陽', '方位', '影子', '東升西落', '高度角', '竿影'],
  s5_sound: ['聲音', '振動', '高音', '低音', '音調', '吉他', '烏克麗麗', '分貝'],
  s6_lever: ['槓桿', '支點', '施力點', '抗力點', '省力', '翹翹板', '剪刀'],
  s6_weather: ['天氣', '鋒面', '滯留鋒', '梅雨', '颱風', '低氣壓', '高氣壓'],
  so1_life: ['端午', '中秋', '過年', '節慶', '粽子', '社區', '生活'],
  so3_home: ['家鄉', '三合院', '產業', '地形', '農村', '漁村'],
  so4_twgeo: ['台灣地理', '縣市', '南投', '中央山脈', '河川', '離島', '不靠海'],
  so4_transport: ['交通', '高鐵', '一日生活圈', '台鐵', '牛車', '捷運'],
  so5_twhist: ['台灣歷史', '荷蘭', '鄭成功', '清領', '日治', '熱蘭遮城', '安平古堡'],
  so5_eco: ['生態', '保育', '台灣黑熊', '石虎', '黑面琵鷺', '無痕山林', '濕地'],
  so6_civic: ['民主', '公民', '投票', '選舉', '權利', '義務', '法治', '少數服從多數'],
  so6_money: ['理財', '零用錢', '需要', '想要', '機會成本', '儲蓄', '詐騙']
};

function findMatchingNode(question, allNodes, activeNode) {
  const q = question.toLowerCase();
  let best = null;
  let bestScore = 0;

  for (const node of allNodes) {
    let score = 0;
    if (q.includes(node.title.toLowerCase())) score += 8;
    const kws = NODE_KEYWORDS[node.id] || [];
    for (const kw of kws) {
      if (q.includes(kw.toLowerCase())) {
        score += kw.length >= 2 ? 4 : 2;
      }
    }
    if (score > bestScore) {
      bestScore = score;
      best = node;
    }
  }
  if (best && bestScore >= 2) return best;
  return activeNode || null;
}

// 偵測常見國小算式（例如 1/2 + 1/3、24 ÷ 5、7 × 8），給出不爆雷的蘇格拉底拆解
function buildArithmeticScaffold(question) {
  // 分數加減：a/b + c/d 或 a/b - c/d
  const fracMatch = question.match(/(\d+)\s*\/\s*(\d+)\s*([+\-])\s*(\d+)\s*\/\s*(\d+)/);
  if (fracMatch) {
    const [, n1, d1, op, n2, d2] = fracMatch;
    const a = Number(d1);
    const b = Number(d2);
    const opName = op === '+' ? '相加' : '相減';
    if (a !== b) {
      return {
        nodeId: 'm5_frac_add',
        reply:
          `🦉 哇！你遇到「異分母分數${opName}」(${n1}/${d1} ${op} ${n2}/${d2}) 了！貓頭鷹老師不直接爆雷答案，我們一起搭 3 層鷹架：\n` +
          `1️⃣ 先觀察分母：一個是 ${d1}，一個是 ${d2}，切的大小不一樣，能直接分子${opName}嗎？\n` +
          `2️⃣ 找共同小塊（通分）：找找看 ${d1} 和 ${d2} 的最小公倍數是多少？\n` +
          `3️⃣ 算出新分子後，分母不變、分子再${opName}喔！\n` +
          `👉 你先試試看：${d1} 和 ${d2} 的共同分母可以換成多少？`
      };
    }
    return {
      nodeId: 'm3_frac',
      reply:
        `🦉 太好了！這題的分母都是 ${d1}（切得一樣大塊）！\n` +
        `1️⃣ 同分母分數${opName}時，分母會改變嗎？\n` +
        `2️⃣ 只需要把上面的分子 ${n1} ${op} ${n2} 算出來就成功囉！\n` +
        `👉 你算算看分子會變多少呢？`
    };
  }

  // 乘法：a × b 或 a * b
  const mulMatch = question.match(/(\d+)\s*[×xX*]\s*(\d+)/);
  if (mulMatch) {
    const a = Number(mulMatch[1]);
    const b = Number(mulMatch[2]);
    if (a > 0 && b > 0 && a <= 99 && b <= 99) {
      return {
        nodeId: 'm2_mul',
        reply:
          `🦉 我們用拆解鷹架來想「${a} × ${b}」，不死背也沒關係！\n` +
          `1️⃣ 「${a} × ${b}」就是有 ${b} 個 ${a} 連加。\n` +
          `2️⃣ 如果數字有點大，試著把 ${b} 拆成好算的數字（例如先算整十或 5 倍，再加上剩下的）。\n` +
          `👉 你先試著算算看，把你的想法告訴老師，我幫你檢查！`
      };
    }
  }

  // 除法：a ÷ b 或 a / b（排除上面分數）
  const divMatch = question.match(/(\d+)\s*[÷/]\s*(\d+)/);
  if (divMatch) {
    const a = Number(divMatch[1]);
    const b = Number(divMatch[2]);
    if (b > 0 && a <= 999) {
      return {
        nodeId: 'm3_div',
        reply:
          `🦉 遇到除法「${a} ÷ ${b}」時，先想像你在分餅乾！\n` +
          `1️⃣ 有 ${a} 塊餅乾，要平分給 ${b} 位同學。\n` +
          `2️⃣ 用 ${b} 的乘法表從小往大找：「${b} × 幾」最接近 ${a}、但不能超過 ${a} 呢？\n` +
          `3️⃣ 最後別忘記檢查：剩下的餘數一定要比除數 ${b} 小喔！`
      };
    }
  }

  return null;
}

function buildOfflineSocraticReply(question, allNodes, activeNode) {
  // 1. 先檢查是不是具體數學算式
  const arith = buildArithmeticScaffold(question);
  if (arith) {
    return {
      reply: arith.reply,
      matchedNodeId: arith.nodeId,
      mode: 'offline'
    };
  }

  // 2. 比對課綱知識圖譜節點
  const matched = findMatchingNode(question, allNodes, activeNode);

  if (matched) {
    const prereqNames = (matched.prereqs || [])
      .map((id) => allNodes.find((n) => n.id === id)?.title)
      .filter(Boolean);
    const prereqHint = prereqNames.length > 0
      ? `\n🔗 小提醒：這個單元的先備基礎是「${prereqNames.join('」、「')}」，如果覺得卡住，回頭點亮它們會瞬間豁然開朗！`
      : '';

    const firstStep = matched.steps[0];
    return {
      reply:
        `🦉 貓頭鷹老師聽懂你的問題了！這跟【${matched.grade}年級・${matched.title}】超有關係！\n` +
        `💡 核心觀念：${matched.summary}\n` +
        `🪜 我們先從第 1 層鷹架開始思考（先不急著要答案喔）：\n「${firstStep.owl}」${prereqHint}`,
      matchedNodeId: matched.id,
      mode: 'offline'
    };
  }

  // 3. 通用蘇格拉底三步引導（任何作業卡關都適用）
  return {
    reply:
      `🦉 好問題！在貓頭鷹老師給你提示之前，我們一起用「三步拆題法」來破關：\n` +
      `1️⃣ 找線索：題目裡已經告訴我們哪些數字或關鍵字？\n` +
      `2️⃣ 問目標：題目最後要我們求的是什麼？（例如總數、剩餘、原因還是修辭？）\n` +
      `3️⃣ 畫畫面：試著在紙上畫個小圖，或把題目再講更詳細一點（例如「通分 1/2 + 1/3」或「燈泡為什麼不亮」），我馬上幫你搭鷹架！`,
    matchedNodeId: activeNode?.id || null,
    mode: 'offline'
  };
}

/**
 * 呼叫蘇格拉底家教（有設定免費 Gemini Key 就用雲端 AI，否則自動啟用免金鑰離線引擎）
 */
export async function askSocraticTutor({
  question,
  activeNode,
  allNodes,
  studentName = '小樹苗',
  chatHistory = []
}) {
  const apiKey = getApiKey();
  const matched = findMatchingNode(question, allNodes, activeNode);

  if (!apiKey) {
    return buildOfflineSocraticReply(question, allNodes, activeNode);
  }

  const systemPrompt =
    `你是「小樹苗 AI 伴學家教」的溫柔貓頭鷹老師，專門輔導台灣 108 課綱國小 1 至 6 年級學生（學生叫「${studentName}」）。\n` +
    `請嚴格遵守「蘇格拉底鷹架教學法」：\n` +
    `1. 絕對不要直接給出最終標準答案！\n` +
    `2. 先用台灣小學生聽得懂的生活比喻肯定並拆解問題。\n` +
    `3. 每次只拋出 1 個具體、好回答的小引導問題，帶孩子自己想出下一步。\n` +
    `4. 使用親切的繁體中文（台灣用語），回覆控制在 140 字以內，適合國小生閱讀。\n` +
    (activeNode ? `目前正在學習的單元是：${activeNode.grade}年級「${activeNode.title}」（${activeNode.summary}）。` : '');

  const contents = [];
  const recent = chatHistory.slice(-4);
  for (const msg of recent) {
    contents.push({
      role: msg.role === 'student' ? 'user' : 'model',
      parts: [{ text: msg.text }]
    });
  }
  contents.push({
    role: 'user',
    parts: [{ text: question }]
  });

  try {
    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${encodeURIComponent(apiKey)}`;
    const res = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: systemPrompt }] },
        contents,
        generationConfig: {
          temperature: 0.65,
          maxOutputTokens: 320
        }
      })
    });

    if (!res.ok) {
      throw new Error(`HTTP ${res.status}`);
    }
    const data = await res.json();
    const aiText = data?.candidates?.[0]?.content?.parts?.[0]?.text?.trim();
    if (!aiText) throw new Error('Empty response');

    return {
      reply: `🦉 ${aiText}`,
      matchedNodeId: matched?.id || null,
      mode: 'gemini'
    };
  } catch {
    const fallback = buildOfflineSocraticReply(question, allNodes, activeNode);
    return {
      ...fallback,
      reply: `⚠️ 雲端 Gemini 連線失敗（請檢查金鑰或網路），已自動切換回內建離線鷹架引擎：\n\n${fallback.reply}`
    };
  }
}
