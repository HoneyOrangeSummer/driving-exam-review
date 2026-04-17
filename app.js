
let editingId = null;
let boundFileHandle = null;

let librarySearchKeyword = "";
let libraryCurrentPage = 1;
const LIBRARY_PAGE_SIZE = 10;

const navInputEl = document.getElementById("navInput");
const navLibraryEl = document.getElementById("navLibrary");
const navReviewEl = document.getElementById("navReview");

const pageInputEl = document.getElementById("pageInput");
const pageLibraryEl = document.getElementById("pageLibrary");
const pageReviewEl = document.getElementById("pageReview");

const questionTypeEl = document.getElementById("questionType");
const answerEl = document.getElementById("answer");
const stemEl = document.getElementById("stem");
const optionAEl = document.getElementById("optionA");
const optionBEl = document.getElementById("optionB");
const optionCEl = document.getElementById("optionC");
const optionDEl = document.getElementById("optionD");
const analysisEl = document.getElementById("analysis");
const singleOptionsEl = document.getElementById("singleOptions");
const judgeTipsEl = document.getElementById("judgeTips");
const saveBtn = document.getElementById("saveBtn");
const resetBtn = document.getElementById("resetBtn");
const statsEl = document.getElementById("stats");
const questionListEl = document.getElementById("questionList");
const formModeTextEl = document.getElementById("formModeText");

const bindJsonBtn = document.getElementById("bindJsonBtn");
const exportJsonBtn = document.getElementById("exportJsonBtn");
const fileStatusEl = document.getElementById("fileStatus");

const saveJsonBtn = document.getElementById("saveJsonBtn");

let reviewQuestions = [];
let reviewIndex = 0;
let reviewSelectedAnswer = null;
let reviewAnswered = false;
let reviewMode = "all"; // all | wrong | unanswered

const REVIEW_PROGRESS_KEY = "driving_exam_review_progress";
const WRONG_QUESTION_IDS_KEY = "driving_exam_wrong_question_ids";
const ANSWERED_QUESTION_IDS_KEY = "driving_exam_answered_question_ids";

const reviewMetaEl = document.getElementById("reviewMeta");
const reviewEmptyEl = document.getElementById("reviewEmpty");
const reviewCardEl = document.getElementById("reviewCard");
const reviewQuestionInfoEl = document.getElementById("reviewQuestionInfo");
const reviewStemEl = document.getElementById("reviewStem");
const reviewOptionsEl = document.getElementById("reviewOptions");
const reviewAnswerBoxEl = document.getElementById("reviewAnswerBox");
const reviewAnalysisBoxEl = document.getElementById("reviewAnalysisBox");

const reviewPrevBtn = document.getElementById("reviewPrevBtn");
const reviewNextBtn = document.getElementById("reviewNextBtn");
const reviewRandomBtn = document.getElementById("reviewRandomBtn");

const librarySearchInputEl = document.getElementById("librarySearchInput");
const paginationBarEl = document.getElementById("paginationBar");
const paginationInfoEl = document.getElementById("paginationInfo");
const prevPageBtnEl = document.getElementById("prevPageBtn");
const nextPageBtnEl = document.getElementById("nextPageBtn");

const reviewAllModeBtn = document.getElementById("reviewAllModeBtn");
const reviewWrongModeBtn = document.getElementById("reviewWrongModeBtn");
const clearWrongBtn = document.getElementById("clearWrongBtn");

const reviewUnansweredModeBtn = document.getElementById("reviewUnansweredModeBtn");

// =========================
// IndexedDB：保存文件句柄
// =========================
const HANDLE_DB_NAME = "question_file_handle_db";
const HANDLE_STORE_NAME = "handles";
const HANDLE_KEY = "main_json_file";

function openHandleDB() {
    return new Promise((resolve, reject) => {
        const request = indexedDB.open(HANDLE_DB_NAME, 1);

        request.onupgradeneeded = function (event) {
            const db = event.target.result;
            if (!db.objectStoreNames.contains(HANDLE_STORE_NAME)) {
                db.createObjectStore(HANDLE_STORE_NAME);
            }
        };

        request.onsuccess = function () {
            resolve(request.result);
        };

        request.onerror = function () {
            reject(request.error);
        };
    });
}

async function saveHandleToDB(handle) {
    const db = await openHandleDB();

    return new Promise((resolve, reject) => {
        const tx = db.transaction(HANDLE_STORE_NAME, "readwrite");
        const store = tx.objectStore(HANDLE_STORE_NAME);
        const req = store.put(handle, HANDLE_KEY);

        req.onsuccess = () => resolve(true);
        req.onerror = () => reject(req.error);
    });
}

async function getHandleFromDB() {
    const db = await openHandleDB();

    return new Promise((resolve, reject) => {
        const tx = db.transaction(HANDLE_STORE_NAME, "readonly");
        const store = tx.objectStore(HANDLE_STORE_NAME);
        const req = store.get(HANDLE_KEY);

        req.onsuccess = () => resolve(req.result || null);
        req.onerror = () => reject(req.error);
    });
}

async function clearHandleFromDB() {
    const db = await openHandleDB();

    return new Promise((resolve, reject) => {
        const tx = db.transaction(HANDLE_STORE_NAME, "readwrite");
        const store = tx.objectStore(HANDLE_STORE_NAME);
        const req = store.delete(HANDLE_KEY);

        req.onsuccess = () => resolve(true);
        req.onerror = () => reject(req.error);
    });
}

// =========================
// 文件绑定 / 权限 / 写入
// =========================
async function handleManualSaveJsonFile() {
    const ready = await ensureBoundFileReady();

    if (!ready) {
        showToast("还没有可用的 JSON 文件，请先点击“导入 JSON 文件”。", "error");
        return;
    }

    const ok = await writeQuestionsToBoundFile();

    if (ok) {
        showToast("已保存到绑定的 JSON 文件。", "success");
    } else {
        showToast("保存失败，请检查绑定状态或重新绑定 JSON 文件。", "error");
    }
}

function isFileSystemAccessSupported() {
    return (
        "showSaveFilePicker" in window &&
        "showOpenFilePicker" in window &&
        "indexedDB" in window
    );
}

function setFileStatus(text, type = "warn") {
    fileStatusEl.textContent = text;
    fileStatusEl.classList.remove("status-ok", "status-warn", "status-error");

    if (type === "ok") fileStatusEl.classList.add("status-ok");
    else if (type === "error") fileStatusEl.classList.add("status-error");
    else fileStatusEl.classList.add("status-warn");
}

async function verifyReadWritePermission(handle) {
    if (!handle) return false;

    const options = { mode: "readwrite" };

    if (handle.queryPermission) {
        const permission = await handle.queryPermission(options);
        if (permission === "granted") return true;
    }

    if (handle.requestPermission) {
        const permission = await handle.requestPermission(options);
        return permission === "granted";
    }

    return false;
}

async function bindJsonFile() {
  if (!("showOpenFilePicker" in window)) {
    showToast("当前浏览器不支持导入本地 JSON 文件。建议使用 Chrome 或 Edge。", "error", 2600);
    return;
  }

  try {
    const [handle] = await window.showOpenFilePicker({
      multiple: false,
      types: [
        {
          description: "JSON 文件",
          accept: {
            "application/json": [".json"]
          }
        }
      ]
    });

    if (!handle) return;

    // 为了后续“保存 JSON 文件”能直接写回，这里直接申请读写权限
    const granted = await verifyReadWritePermission(handle);
    if (!granted) {
      setFileStatus("没有获得文件读写权限", "error");
      showToast("没有获得文件读写权限。", "error");
      return;
    }

    const text = await readTextFromBoundFile(handle);

    if (text === null) {
      setFileStatus("读取 JSON 文件失败", "error");
      showToast("读取 JSON 文件失败。", "error");
      return;
    }

    if (!text.trim()) {
      setFileStatus("JSON 文件为空，未导入", "error");
      showToast("JSON 文件为空，未导入。", "error");
      return;
    }

    const result = importQuestionsFromJson(text);
    if (!result.success) {
      setFileStatus("JSON 文件内容无效，未导入", "error");
      showToast(`导入失败：${result.message}`, "error", 2600);
      return;
    }

    // 只有导入成功后，才绑定这个文件，供后续“保存 JSON 文件”使用
    boundFileHandle = handle;
    await saveHandleToDB(handle);

    renderAll();
    resetReviewState();
    renderReview();

    setFileStatus(`已导入并绑定：${handle.name}`, "ok");
    showToast("JSON 文件导入成功。", "success");
  } catch (error) {
    if (error && error.name === "AbortError") return;

    console.error("导入 JSON 文件失败：", error);
    setFileStatus("导入 JSON 文件失败", "error");
    showToast("导入 JSON 文件失败。", "error");
  }
}

async function writeQuestionsToBoundFile() {
    if (!boundFileHandle) return false;

    try {
        const granted = await verifyReadWritePermission(boundFileHandle);
        if (!granted) {
            setFileStatus("绑定文件权限失效，请重新绑定", "error");
            return false;
        }

        const jsonText = exportQuestionsAsJson();
        const writable = await boundFileHandle.createWritable();
        await writable.write(jsonText);
        await writable.close();

        setFileStatus(`已绑定：${boundFileHandle.name}（刚刚自动保存）`, "ok");
        return true;
    } catch (error) {
        console.error("自动写入 JSON 文件失败：", error);
        setFileStatus("自动保存失败，请重新绑定 JSON 文件", "error");
        return false;
    }
}

async function tryRestoreBoundFile() {
    if (!isFileSystemAccessSupported()) {
        setFileStatus("当前浏览器不支持自动绑定本地 JSON 文件", "warn");
        return;
    }

    try {
        const handle = await getHandleFromDB();
        if (!handle) {
            setFileStatus("当前未绑定本地 JSON 文件", "warn");
            return;
        }

        boundFileHandle = handle;

        const granted = await verifyReadWritePermission(handle);
        if (granted) {
            const synced = await initBoundFileAsSourceOfTruth();

            if (!synced) {
                setFileStatus(`已恢复绑定：${handle.name}`, "ok");
            }
        } else {
            setFileStatus(`检测到历史绑定文件：${handle.name}，但需要重新授权`, "warn");
        }
    } catch (error) {
        console.error("恢复文件句柄失败：", error);
        setFileStatus("恢复历史绑定失败", "error");
    }
}

let restoreTriedInThisSession = false;

async function ensureBoundFileReady() {
    // 1. 当前内存里已经有句柄，先直接检查权限
    if (boundFileHandle) {
        const granted = await verifyReadWritePermission(boundFileHandle);
        if (granted) {
            setFileStatus(`已绑定：${boundFileHandle.name}`, "ok");
            return true;
        }

        // 句柄还在，但权限失效了
        boundFileHandle = null;
        setFileStatus("绑定文件权限失效，正在尝试恢复...", "warn");
    }

    // 2. 本次会话还没尝试恢复过，就从 IndexedDB 恢复一次
    if (!restoreTriedInThisSession) {
        restoreTriedInThisSession = true;
        await tryRestoreBoundFile();

        if (boundFileHandle) {
            const granted = await verifyReadWritePermission(boundFileHandle);
            if (granted) {
                setFileStatus(`已恢复绑定：${boundFileHandle.name}`, "ok");
                return true;
            }
        }
    }

    // 3. 恢复失败
    setFileStatus("当前未绑定本地 JSON 文件，请手动点击“绑定 JSON 文件”", "warn");
    return false;
}

function downloadJsonBackup() {
    const jsonText = exportQuestionsAsJson();
    const blob = new Blob([jsonText], { type: "application/json;charset=utf-8" });
    const url = URL.createObjectURL(blob);

    const a = document.createElement("a");
    a.href = url;
    a.download = "questions_backup.json";
    document.body.appendChild(a);
    a.click();
    a.remove();

    URL.revokeObjectURL(url);
}

async function readTextFromBoundFile(handle) {
    if (!handle) return null;

    try {
        const file = await handle.getFile();
        const text = await file.text();
        return text;
    } catch (error) {
        console.error("读取绑定文件失败：", error);
        return null;
    }
}

async function syncQuestionsFromBoundFile() {
  if (!boundFileHandle) return false;

  try {
    const granted = await verifyReadWritePermission(boundFileHandle);
    if (!granted) {
      setFileStatus("绑定文件存在，但没有读取/写入权限，请重新导入", "warn");
      return false;
    }

    const text = await readTextFromBoundFile(boundFileHandle);

    if (text === null) {
      setFileStatus("读取绑定文件失败", "error");
      return false;
    }

    if (!text.trim()) {
      setFileStatus(`已绑定：${boundFileHandle.name}（文件为空，未自动导入）`, "warn");
      return false;
    }

    const result = importQuestionsFromJson(text);
    if (!result.success) {
      setFileStatus(`绑定文件内容无效：${boundFileHandle.name}`, "error");
      return false;
    }

    setFileStatus(`已绑定：${boundFileHandle.name}（已从文件读入题库）`, "ok");
    return true;
  } catch (error) {
    console.error("从绑定文件同步题库失败：", error);
    setFileStatus("从绑定文件同步题库失败", "error");
    return false;
  }
}

async function initBoundFileAsSourceOfTruth() {
  if (!boundFileHandle) return false;
  return await syncQuestionsFromBoundFile();
}

// =========================
// 页面切换
// =========================
async function switchPage(pageName) {
    [navInputEl, navLibraryEl, navReviewEl].forEach(btn => btn.classList.remove("active"));
    [pageInputEl, pageLibraryEl, pageReviewEl].forEach(page => page.classList.remove("active"));

    if (pageName === "input") {
        navInputEl.classList.add("active");
        pageInputEl.classList.add("active");
    } else if (pageName === "library") {
        navLibraryEl.classList.add("active");
        pageLibraryEl.classList.add("active");

        // 进入题库页时自动尝试恢复绑定
        await ensureBoundFileReady();

        // 顺便刷新一下列表和状态
        renderAll();
    } else if (pageName === "review") {
        navReviewEl.classList.add("active");
        pageReviewEl.classList.add("active");
        renderReview();
    }
}

// =========================
// 表单逻辑
// =========================
function updateAnswerOptions() {
    const type = questionTypeEl.value;
    answerEl.innerHTML = "";

    if (type === "single") {
        singleOptionsEl.classList.remove("hidden");
        judgeTipsEl.classList.add("hidden");

        ["A", "B", "C", "D"].forEach(letter => {
            const option = document.createElement("option");
            option.value = letter;
            option.textContent = letter;
            answerEl.appendChild(option);
        });
    } else {
        singleOptionsEl.classList.add("hidden");
        judgeTipsEl.classList.remove("hidden");

        const optionA = document.createElement("option");
        optionA.value = "A";
        optionA.textContent = "A（正确）";

        const optionB = document.createElement("option");
        optionB.value = "B";
        optionB.textContent = "B（错误）";

        answerEl.appendChild(optionA);
        answerEl.appendChild(optionB);
    }
}

function resetForm() {
    editingId = null;
    questionTypeEl.value = "single";
    stemEl.value = "";
    optionAEl.value = "";
    optionBEl.value = "";
    optionCEl.value = "";
    optionDEl.value = "";
    analysisEl.value = "";
    updateAnswerOptions();
    answerEl.value = "A";
    formModeTextEl.textContent = "当前为新增模式";
    saveBtn.textContent = "保存题目";
}

function buildQuestionFromForm() {
    const type = questionTypeEl.value;
    const now = getNowString();

    let question;

    if (editingId) {
        const oldQuestion = getQuestionById(editingId);
        if (!oldQuestion) {
            alert("要编辑的题目不存在");
            return null;
        }
        question = { ...oldQuestion };
        question.updateDate = now;
    } else {
        question = createQuestionTemplate(type);
    }

    question.type = type;
    question.stem = stemEl.value.trim();
    question.answer = answerEl.value;
    question.analysis = analysisEl.value.trim();

    if (type === "single") {
        question.options = {
            A: optionAEl.value.trim(),
            B: optionBEl.value.trim(),
            C: optionCEl.value.trim(),
            D: optionDEl.value.trim()
        };
    } else {
        question.options = {
            A: "正确",
            B: "错误"
        };
    }

    return question;
}

// =========================
// 渲染
// =========================
function renderStats() {
    const allQuestions = loadQuestions();
    const filteredQuestions = getFilteredQuestions();

    const singleCount = allQuestions.filter(q => q.type === "single").length;
    const judgeCount = allQuestions.filter(q => q.type === "judge").length;

    if (librarySearchKeyword.trim()) {
        statsEl.textContent =
            `题库共 ${allQuestions.length} 题，其中选择题 ${singleCount} 题，判断题 ${judgeCount} 题；当前搜索结果 ${filteredQuestions.length} 题`;
    } else {
        statsEl.textContent =
            `当前共 ${allQuestions.length} 题，其中选择题 ${singleCount} 题，判断题 ${judgeCount} 题`;
    }
}

function getFilteredQuestions() {
    const questions = loadQuestions().sort((a, b) => new Date(b.updateDate) - new Date(a.updateDate));

    const keyword = librarySearchKeyword.trim().toLowerCase();
    if (!keyword) return questions;

    return questions.filter(question => {
        const stemText = (question.stem || "").toLowerCase();
        const analysisText = (question.analysis || "").toLowerCase();
        return stemText.includes(keyword) || analysisText.includes(keyword);
    });
}

function getLibraryPageData() {
    const filteredQuestions = getFilteredQuestions();
    const total = filteredQuestions.length;
    const totalPages = Math.max(1, Math.ceil(total / LIBRARY_PAGE_SIZE));

    if (libraryCurrentPage > totalPages) {
        libraryCurrentPage = totalPages;
    }
    if (libraryCurrentPage < 1) {
        libraryCurrentPage = 1;
    }

    const start = (libraryCurrentPage - 1) * LIBRARY_PAGE_SIZE;
    const end = start + LIBRARY_PAGE_SIZE;
    const pageItems = filteredQuestions.slice(start, end);

    return {
        total,
        totalPages,
        pageItems
    };
}

function renderPagination() {
    const { total, totalPages } = getLibraryPageData();

    if (total === 0) {
        paginationBarEl.classList.add("hidden");
        paginationInfoEl.textContent = "第 0 / 0 页";
        return;
    }

    paginationBarEl.classList.remove("hidden");
    paginationInfoEl.textContent = `第 ${libraryCurrentPage} / ${totalPages} 页`;

    prevPageBtnEl.disabled = libraryCurrentPage <= 1;
    nextPageBtnEl.disabled = libraryCurrentPage >= totalPages;
}

function goToPrevPage() {
    if (libraryCurrentPage > 1) {
        libraryCurrentPage--;
        renderQuestionList();
        renderPagination();
    }
}

function goToNextPage() {
    const { totalPages } = getLibraryPageData();
    if (libraryCurrentPage < totalPages) {
        libraryCurrentPage++;
        renderQuestionList();
        renderPagination();
    }
}

function escapeHtml(str) {
    return String(str)
        .replaceAll("&", "&amp;")
        .replaceAll("<", "&lt;")
        .replaceAll(">", "&gt;")
        .replaceAll('"', "&quot;")
        .replaceAll("'", "&#39;");
}

const toastEl = document.getElementById("toast");
let toastTimer = null;

function showToast(message, type = "info", duration = 3000) {
    if (!toastEl) return;

    clearTimeout(toastTimer);

    toastEl.textContent = message;
    toastEl.classList.remove("success", "error", "info", "show");
    toastEl.classList.add(type);

    requestAnimationFrame(() => {
        toastEl.classList.add("show");
    });

    toastTimer = setTimeout(() => {
        toastEl.classList.remove("show");
    }, duration);
}

function renderQuestionList() {
    const { total, pageItems } = getLibraryPageData();

    if (total === 0) {
        const msg = librarySearchKeyword.trim()
            ? "没有搜索到符合条件的题目。"
            : "还没有题目，先去录入第一页吧。";

        questionListEl.innerHTML = `<div class="empty">${msg}</div>`;
        renderPagination();
        return;
    }

    questionListEl.innerHTML = "";

    const startIndex = (libraryCurrentPage - 1) * LIBRARY_PAGE_SIZE;

    pageItems.forEach((question, index) => {
        const item = document.createElement("div");
        item.className = "question-item";

        const optionsHtml = question.type === "single"
            ? `
        <div class="option-line">A. ${escapeHtml(question.options.A)}</div>
        <div class="option-line">B. ${escapeHtml(question.options.B)}</div>
        <div class="option-line">C. ${escapeHtml(question.options.C)}</div>
        <div class="option-line">D. ${escapeHtml(question.options.D)}</div>
      `
            : `
        <div class="option-line">A. 正确</div>
        <div class="option-line">B. 错误</div>
      `;

        item.innerHTML = `
      <div class="question-title">${startIndex + index + 1}. [${question.type === "single" ? "选择题" : "判断题"}] ${escapeHtml(question.stem)}</div>
      <div class="meta">
        正确答案：${question.answer}
        &nbsp;&nbsp;|&nbsp;&nbsp;
        创建时间：${question.createDate}
        &nbsp;&nbsp;|&nbsp;&nbsp;
        更新时间：${question.updateDate}
      </div>
      ${optionsHtml}
      <div class="analysis"><strong>分析：</strong>${escapeHtml(question.analysis || "无")}</div>
      <div class="btns" style="margin-top:12px;">
        <button class="primary-btn" type="button" onclick="handleEdit('${question.id}')">编辑</button>
        <button class="danger-btn" type="button" onclick="handleDelete('${question.id}')">删除</button>
      </div>
    `;

        questionListEl.appendChild(item);
    });

    renderPagination();
}

function renderAll() {
    renderStats();
    renderQuestionList();
}

// =========================
// 事件
// =========================
async function handleEdit(id) {
    const question = getQuestionById(id);
    if (!question) {
        alert("题目不存在");
        return;
    }

    editingId = id;
    questionTypeEl.value = question.type;
    updateAnswerOptions();

    stemEl.value = question.stem;
    analysisEl.value = question.analysis;
    answerEl.value = question.answer;

    if (question.type === "single") {
        optionAEl.value = question.options.A || "";
        optionBEl.value = question.options.B || "";
        optionCEl.value = question.options.C || "";
        optionDEl.value = question.options.D || "";
    } else {
        optionAEl.value = "";
        optionBEl.value = "";
        optionCEl.value = "";
        optionDEl.value = "";
    }

    formModeTextEl.textContent = "当前为编辑模式";
    saveBtn.textContent = "更新题目";

    await switchPage("input");
    window.scrollTo({ top: 0, behavior: "smooth" });
}

async function handleDelete(id) {
    const ok = window.confirm("确定删除这道题吗？");
    if (!ok) return;

    const result = deleteQuestion(id);
    if (!result.success) {
        alert(result.message);
        return;
    }

    if (editingId === id) {
        resetForm();
    }

    removeWrongQuestionId(id);
    removeAnsweredQuestionId(id);

    const filteredAfterDelete = getFilteredQuestions();
    const maxPageAfterDelete = Math.max(1, Math.ceil(filteredAfterDelete.length / LIBRARY_PAGE_SIZE));
    if (libraryCurrentPage > maxPageAfterDelete) {
        libraryCurrentPage = maxPageAfterDelete;
    }

    renderAll();
    resetReviewState();
    await writeQuestionsToBoundFile();
    showToast("删除成功", "success");
}

async function handleSave() {
    const question = buildQuestionFromForm();
    if (!question) return;

    let result;
    if (editingId) {
        result = updateQuestion(question);
    } else {
        result = addQuestion(question);
    }

    if (!result.success) {
        showToast(result.message, "error");
        return;
    }

    renderAll();
    resetReviewState();
    await writeQuestionsToBoundFile();

    showToast(result.message, "success");
    resetForm();
    await switchPage("library");
}

function getReviewQuestionsByMode(mode) {
    const allQuestions = loadQuestions().sort((a, b) => new Date(b.updateDate) - new Date(a.updateDate));

    if (mode === "wrong") {
        const wrongIds = getWrongQuestionIds();
        return allQuestions.filter(q => wrongIds.includes(q.id));
    }

    if (mode === "unanswered") {
        const answeredIds = getAnsweredQuestionIds();
        return allQuestions.filter(q => !answeredIds.includes(q.id));
    }

    return allQuestions;
}

function getReviewQuestions() {
    return getReviewQuestionsByMode(reviewMode);
}

function getWrongQuestionIds() {
    try {
        const raw = localStorage.getItem(WRONG_QUESTION_IDS_KEY);
        if (!raw) return [];
        const ids = JSON.parse(raw);
        return Array.isArray(ids) ? ids : [];
    } catch (error) {
        return [];
    }
}

function saveWrongQuestionIds(ids) {
    const uniqueIds = [...new Set(ids)];
    localStorage.setItem(WRONG_QUESTION_IDS_KEY, JSON.stringify(uniqueIds));
}

function addWrongQuestionId(questionId) {
    const ids = getWrongQuestionIds();
    if (!ids.includes(questionId)) {
        ids.push(questionId);
        saveWrongQuestionIds(ids);
    }
}

function removeWrongQuestionId(questionId) {
    const ids = getWrongQuestionIds().filter(id => id !== questionId);
    saveWrongQuestionIds(ids);
}

function clearWrongQuestionIds() {
    localStorage.removeItem(WRONG_QUESTION_IDS_KEY);
}

function getWrongQuestionCount() {
    return getWrongQuestionIds().length;
}

function saveReviewProgress() {
    if (!reviewQuestions.length) {
        localStorage.removeItem(REVIEW_PROGRESS_KEY);
        return;
    }

    const currentQuestion = reviewQuestions[reviewIndex];
    if (!currentQuestion) return;

    const progress = {
        questionId: currentQuestion.id,
        mode: reviewMode
    };

    localStorage.setItem(REVIEW_PROGRESS_KEY, JSON.stringify(progress));
}

function restoreReviewProgress() {
    const raw = localStorage.getItem(REVIEW_PROGRESS_KEY);

    if (!raw) {
        reviewMode = "all";
        reviewQuestions = getReviewQuestions();
        reviewIndex = 0;
        return;
    }

    try {
        const progress = JSON.parse(raw);
        reviewMode = progress?.mode === "wrong" ? "wrong" : "all";

        reviewQuestions = getReviewQuestions();

        if (!reviewQuestions.length) {
            reviewIndex = 0;
            return;
        }

        const savedQuestionId = progress?.questionId;
        if (!savedQuestionId) {
            reviewIndex = 0;
            return;
        }

        const foundIndex = reviewQuestions.findIndex(q => q.id === savedQuestionId);
        reviewIndex = foundIndex >= 0 ? foundIndex : 0;
    } catch (error) {
        reviewMode = "all";
        reviewQuestions = getReviewQuestions();
        reviewIndex = 0;
    }
}

function renderReviewModeButtons() {
    reviewAllModeBtn.classList.toggle("active-mode-btn", reviewMode === "all");
    reviewWrongModeBtn.classList.toggle("active-mode-btn", reviewMode === "wrong");
    reviewUnansweredModeBtn.classList.toggle("active-mode-btn", reviewMode === "unanswered");
}

function commitReviewResultBeforeLeave() {
    if (!reviewAnswered) return;
    if (!reviewQuestions.length) return;

    const currentQuestion = reviewQuestions[reviewIndex];
    if (!currentQuestion) return;

    const isCorrect = reviewSelectedAnswer === currentQuestion.answer;

    // 只要答过，离开当前题时就记为已作答
    addAnsweredQuestionId(currentQuestion.id);

    // 在错题模式下，答对后移出错题集
    if (reviewMode === "wrong" && isCorrect) {
        removeWrongQuestionId(currentQuestion.id);
    }
}

function resetReviewState() {
    restoreReviewProgress();
    reviewSelectedAnswer = null;
    reviewAnswered = false;
}

function renderReview() {
    reviewQuestions = getReviewQuestions();
    renderReviewModeButtons();

    if (reviewQuestions.length === 0) {
        if (reviewMode === "wrong") {
            reviewMetaEl.textContent = "模式：错题重做 ｜ 错题集 0 题";
            reviewEmptyEl.textContent = "当前没有错题，可以先正常复习。";
        } else if (reviewMode === "unanswered") {
            reviewMetaEl.textContent = "模式：未作答题 ｜ 未作答 0 题";
            reviewEmptyEl.textContent = "当前没有未作答题了。";
        } else {
            reviewMetaEl.textContent = "当前共 0 题";
            reviewEmptyEl.textContent = "还没有题目，先去录入页添加题目吧。";
        }

        reviewEmptyEl.classList.remove("hidden");
        reviewCardEl.classList.add("hidden");
        return;
    }

    if (reviewIndex < 0) reviewIndex = 0;
    if (reviewIndex >= reviewQuestions.length) reviewIndex = reviewQuestions.length - 1;

    const question = reviewQuestions[reviewIndex];
    saveReviewProgress();

    const wrongCount = getWrongQuestionCount();
    const unansweredCount = getUnansweredQuestionCount();

    const modeText =
        reviewMode === "wrong"
            ? "错题重做"
            : reviewMode === "unanswered"
                ? "未作答题"
                : "全部题目";

    reviewMetaEl.textContent =
        `模式：${modeText} ｜ 第 ${reviewIndex + 1} / ${reviewQuestions.length} 题 ｜ 错题集 ${wrongCount} 题 ｜ 未作答 ${unansweredCount} 题`;

    reviewEmptyEl.classList.add("hidden");
    reviewCardEl.classList.remove("hidden");

    reviewQuestionInfoEl.textContent = `创建时间：${question.createDate} ｜ 更新时间：${question.updateDate}`;
    reviewStemEl.textContent = question.stem;

    const optionsMap = question.type === "single"
        ? {
            A: question.options.A,
            B: question.options.B,
            C: question.options.C,
            D: question.options.D
        }
        : {
            A: "正确",
            B: "错误"
        };

    reviewOptionsEl.innerHTML = Object.entries(optionsMap)
        .map(([key, text]) => {
            let extraClass = "";

            if (reviewAnswered) {
                if (key === question.answer) {
                    extraClass = "correct";
                } else if (key === reviewSelectedAnswer && key !== question.answer) {
                    extraClass = "wrong";
                }
            }

            return `
        <div
          class="review-option ${extraClass} ${reviewAnswered ? "disabled" : ""}"
          onclick="handleReviewSelect('${key}')"
        >
          ${key}. ${escapeHtml(text)}
        </div>
      `;
        })
        .join("");

    if (reviewAnswered) {
        const isCorrect = reviewSelectedAnswer === question.answer;
        const answerText = question.type === "judge"
            ? (question.answer === "A" ? "正确" : "错误")
            : question.answer;

        reviewAnswerBoxEl.innerHTML = isCorrect
            ? `<strong>结果：</strong>回答正确`
            : `<strong>结果：</strong>回答错误　<strong>正确答案：</strong>${answerText}`;

        reviewAnswerBoxEl.style.background = isCorrect ? "#eefbf3" : "#fff1f1";
        reviewAnswerBoxEl.style.borderColor = isCorrect ? "#8fd3a8" : "#f0b4b4";
        reviewAnswerBoxEl.style.color = isCorrect ? "#166534" : "#b91c1c";

        reviewAnalysisBoxEl.innerHTML = `
<strong>口诀 / 分析</strong><br>
  ${escapeHtml(question.analysis || "无")}
`;

        reviewAnswerBoxEl.classList.remove("hidden");
        reviewAnalysisBoxEl.classList.remove("hidden");
    } else {
        reviewAnswerBoxEl.classList.add("hidden");
        reviewAnalysisBoxEl.classList.add("hidden");
    }
}

function handleReviewSelect(optionKey) {
    if (reviewQuestions.length === 0) return;
    if (reviewAnswered) return;

    reviewSelectedAnswer = optionKey;
    reviewAnswered = true;

    const currentQuestion = reviewQuestions[reviewIndex];
    if (!currentQuestion) return;

    const isCorrect = optionKey === currentQuestion.answer;

    if (!isCorrect) {
        addWrongQuestionId(currentQuestion.id);
    }

    renderReview();
}

function showPrevReviewQuestion() {
    if (reviewQuestions.length === 0) return;

    commitReviewResultBeforeLeave();
    reviewQuestions = getReviewQuestions();

    if (!reviewQuestions.length) {
        reviewIndex = 0;
        reviewSelectedAnswer = null;
        reviewAnswered = false;
        renderReview();
        return;
    }

    reviewIndex = (reviewIndex - 1 + reviewQuestions.length) % reviewQuestions.length;
    reviewSelectedAnswer = null;
    reviewAnswered = false;
    renderReview();
}

function showNextReviewQuestion() {
    if (reviewQuestions.length === 0) return;

    const oldMode = reviewMode;
    const oldAnswered = reviewAnswered;

    commitReviewResultBeforeLeave();
    reviewQuestions = getReviewQuestions();

    if (!reviewQuestions.length) {
        reviewIndex = 0;
        reviewSelectedAnswer = null;
        reviewAnswered = false;
        renderReview();
        return;
    }

    // 在“未作答题”模式下，答完当前题后，这题会被移出列表
    // 这时当前下标对应的自然就是“下一题”，不用 +1
    if (oldMode === "unanswered" && oldAnswered) {
        reviewIndex = reviewIndex % reviewQuestions.length;
    } else {
        reviewIndex = (reviewIndex + 1) % reviewQuestions.length;
    }

    reviewSelectedAnswer = null;
    reviewAnswered = false;
    renderReview();
}

function showRandomReviewQuestion() {
    if (reviewQuestions.length === 0) return;

    commitReviewResultBeforeLeave();
    reviewQuestions = getReviewQuestions();

    if (!reviewQuestions.length) {
        reviewIndex = 0;
        reviewSelectedAnswer = null;
        reviewAnswered = false;
        renderReview();
        return;
    }

    if (reviewQuestions.length === 1) {
        reviewIndex = 0;
    } else {
        let nextIndex = reviewIndex;
        while (nextIndex === reviewIndex) {
            nextIndex = Math.floor(Math.random() * reviewQuestions.length);
        }
        reviewIndex = nextIndex;
    }

    reviewSelectedAnswer = null;
    reviewAnswered = false;
    renderReview();
}

function switchReviewMode(mode) {
    if (!["all", "wrong", "unanswered"].includes(mode)) return;

    commitReviewResultBeforeLeave();

    reviewMode = mode;
    reviewQuestions = getReviewQuestions();
    reviewIndex = 0;
    reviewSelectedAnswer = null;
    reviewAnswered = false;

    renderReview();
}

function handleClearWrongQuestions() {
    const ok = window.confirm("确定清空错题集吗？");
    if (!ok) return;

    clearWrongQuestionIds();

    if (reviewMode === "wrong") {
        reviewIndex = 0;
        reviewSelectedAnswer = null;
        reviewAnswered = false;
    }

    renderReview();
    showToast("已清空错题集", "success");
}

function getAnsweredQuestionIds() {
    try {
        const raw = localStorage.getItem(ANSWERED_QUESTION_IDS_KEY);
        if (!raw) return [];
        const ids = JSON.parse(raw);
        return Array.isArray(ids) ? ids : [];
    } catch (error) {
        return [];
    }
}

function saveAnsweredQuestionIds(ids) {
    const uniqueIds = [...new Set(ids)];
    localStorage.setItem(ANSWERED_QUESTION_IDS_KEY, JSON.stringify(uniqueIds));
}

function addAnsweredQuestionId(questionId) {
    const ids = getAnsweredQuestionIds();
    if (!ids.includes(questionId)) {
        ids.push(questionId);
        saveAnsweredQuestionIds(ids);
    }
}

function removeAnsweredQuestionId(questionId) {
    const ids = getAnsweredQuestionIds().filter(id => id !== questionId);
    saveAnsweredQuestionIds(ids);
}

function getUnansweredQuestionCount() {
    return getReviewQuestionsByMode("unanswered").length;
}

// =========================
// 初始化
// =========================
navInputEl.addEventListener("click", async () => {
    await switchPage("input");
});

navLibraryEl.addEventListener("click", async () => {
    await switchPage("library");
});

navReviewEl.addEventListener("click", async () => {
    await switchPage("review");
});

reviewPrevBtn.addEventListener("click", showPrevReviewQuestion);
reviewNextBtn.addEventListener("click", showNextReviewQuestion);
reviewRandomBtn.addEventListener("click", showRandomReviewQuestion);

questionTypeEl.addEventListener("change", () => {
    updateAnswerOptions();
    answerEl.value = "A";
});

saveBtn.addEventListener("click", handleSave);
resetBtn.addEventListener("click", resetForm);
bindJsonBtn.addEventListener("click", bindJsonFile);
exportJsonBtn.addEventListener("click", downloadJsonBackup);

librarySearchInputEl.addEventListener("input", (event) => {
    librarySearchKeyword = event.target.value;
    libraryCurrentPage = 1;
    renderAll();
});

prevPageBtnEl.addEventListener("click", goToPrevPage);
nextPageBtnEl.addEventListener("click", goToNextPage);

saveJsonBtn.addEventListener("click", handleManualSaveJsonFile);

reviewAllModeBtn.addEventListener("click", () => switchReviewMode("all"));
reviewWrongModeBtn.addEventListener("click", () => switchReviewMode("wrong"));
clearWrongBtn.addEventListener("click", handleClearWrongQuestions);

reviewUnansweredModeBtn.addEventListener("click", () => switchReviewMode("unanswered"));

async function initApp() {
    updateAnswerOptions();
    answerEl.value = "A";

    await ensureBoundFileReady();
    renderAll();
    resetReviewState();
    renderReview();
}

initApp();

window.handleEdit = handleEdit;
window.handleDelete = handleDelete;
window.handleReviewSelect = handleReviewSelect;