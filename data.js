const STORAGE_KEY = "driving_exam_questions";

/** 获取当前时间字符串 */
function getNowString() {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, "0");
  const d = String(now.getDate()).padStart(2, "0");
  const hh = String(now.getHours()).padStart(2, "0");
  const mm = String(now.getMinutes()).padStart(2, "0");
  const ss = String(now.getSeconds()).padStart(2, "0");
  return `${y}-${m}-${d} ${hh}:${mm}:${ss}`;
}

/** 生成题目ID */
function generateId() {
  return `q_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
}

/** 创建空题目模板 */
function createQuestionTemplate(type = "single") {
  const now = getNowString();

  if (type === "judge") {
    return {
      id: generateId(),
      type: "judge",
      stem: "",
      options: {
        A: "正确",
        B: "错误"
      },
      answer: "",
      analysis: "",
      createDate: now,
      updateDate: now
    };
  }

  return {
    id: generateId(),
    type: "single",
    stem: "",
    options: {
      A: "",
      B: "",
      C: "",
      D: ""
    },
    answer: "",
    analysis: "",
    createDate: now,
    updateDate: now
  };
}

/** 判断是否为合法题目 */
function validateQuestion(question) {
  if (!question || typeof question !== "object") {
    return { valid: false, message: "题目数据不是对象" };
  }

  const requiredFields = [
    "id",
    "type",
    "stem",
    "options",
    "answer",
    "analysis",
    "createDate",
    "updateDate"
  ];

  for (const field of requiredFields) {
    if (!(field in question)) {
      return { valid: false, message: `缺少字段：${field}` };
    }
  }

  if (question.type !== "single" && question.type !== "judge") {
    return { valid: false, message: "type 只能是 single 或 judge" };
  }

  if (typeof question.stem !== "string" || !question.stem.trim()) {
    return { valid: false, message: "题干不能为空" };
  }

  if (typeof question.analysis !== "string") {
    return { valid: false, message: "analysis 必须是字符串" };
  }

  if (question.type === "single") {
    const keys = ["A", "B", "C", "D"];
    for (const key of keys) {
      if (!(key in question.options)) {
        return { valid: false, message: `选择题缺少选项 ${key}` };
      }
      if (typeof question.options[key] !== "string" || !question.options[key].trim()) {
        return { valid: false, message: `选项 ${key} 不能为空` };
      }
    }
    if (!["A", "B", "C", "D"].includes(question.answer)) {
      return { valid: false, message: "选择题答案必须是 A/B/C/D" };
    }
  }

  if (question.type === "judge") {
    if (
      !question.options ||
      question.options.A !== "正确" ||
      question.options.B !== "错误"
    ) {
      return { valid: false, message: "判断题 options 必须为 A=正确, B=错误" };
    }

    if (!["A", "B"].includes(question.answer)) {
      return { valid: false, message: "判断题答案必须是 A 或 B" };
    }
  }

  return { valid: true, message: "校验通过" };
}

/** 读取本地全部题目 */
function loadQuestions() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];

    const data = JSON.parse(raw);
    if (!Array.isArray(data)) return [];

    return data;
  } catch (error) {
    console.error("读取题库失败：", error);
    return [];
  }
}

/** 保存全部题目到本地 */
function saveQuestions(questions) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(questions, null, 2));
    return true;
  } catch (error) {
    console.error("保存题库失败：", error);
    return false;
  }
}

/** 获取单道题 */
function getQuestionById(id) {
  const questions = loadQuestions();
  return questions.find(item => item.id === id) || null;
}

/** 新增题目 */
function addQuestion(question) {
  const check = validateQuestion(question);
  if (!check.valid) {
    return { success: false, message: check.message };
  }

  const questions = loadQuestions();

  const exists = questions.some(item => item.id === question.id);
  if (exists) {
    return { success: false, message: "题目ID已存在" };
  }

  questions.push(question);
  const ok = saveQuestions(questions);

  if (!ok) {
    return { success: false, message: "保存失败" };
  }

  return { success: true, message: "新增成功" };
}

/** 更新题目 */
function updateQuestion(updatedQuestion) {
  const check = validateQuestion(updatedQuestion);
  if (!check.valid) {
    return { success: false, message: check.message };
  }

  const questions = loadQuestions();
  const index = questions.findIndex(item => item.id === updatedQuestion.id);

  if (index === -1) {
    return { success: false, message: "未找到要更新的题目" };
  }

  updatedQuestion.updateDate = getNowString();
  questions[index] = updatedQuestion;

  const ok = saveQuestions(questions);
  if (!ok) {
    return { success: false, message: "保存失败" };
  }

  return { success: true, message: "更新成功" };
}

/** 删除题目 */
function deleteQuestion(id) {
  const questions = loadQuestions();
  const newQuestions = questions.filter(item => item.id !== id);

  if (newQuestions.length === questions.length) {
    return { success: false, message: "未找到要删除的题目" };
  }

  const ok = saveQuestions(newQuestions);
  if (!ok) {
    return { success: false, message: "删除失败" };
  }

  return { success: true, message: "删除成功" };
}

/** 导出题库 JSON 字符串 */
function exportQuestionsAsJson() {
  const questions = loadQuestions();
  return JSON.stringify(questions, null, 2);
}

/** 用 JSON 字符串覆盖导入题库 */
function importQuestionsFromJson(jsonText) {
  try {
    const data = JSON.parse(jsonText);

    if (!Array.isArray(data)) {
      return { success: false, message: "导入失败：JSON 顶层必须是数组" };
    }

    for (let i = 0; i < data.length; i++) {
      const check = validateQuestion(data[i]);
      if (!check.valid) {
        return {
          success: false,
          message: `第 ${i + 1} 题不合法：${check.message}`
        };
      }
    }

    const ok = saveQuestions(data);
    if (!ok) {
      return { success: false, message: "导入失败：保存出错" };
    }

    return { success: true, message: "导入成功" };
  } catch (error) {
    return { success: false, message: "导入失败：JSON 格式错误" };
  }
}