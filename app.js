const API_BASE_URL = "https://demo2.z-bit.ee";
const STORAGE_KEY = "todo_client_auth";

const state = {
  token: "",
  user: null,
  tasks: [],
  busy: false,
  editingTaskId: null,
};

const authCard = document.getElementById("authCard");
const tasksCard = document.getElementById("tasksCard");
const authStateEl = document.getElementById("authState");
const globalMessageEl = document.getElementById("globalMessage");
const tasksListEl = document.getElementById("tasksList");
const taskTemplate = document.getElementById("taskTemplate");

const loginForm = document.getElementById("loginForm");
const registerForm = document.getElementById("registerForm");
const createTaskForm = document.getElementById("createTaskForm");
const createTaskPrimary = document.getElementById("createTaskPrimary");
const cancelEditButton = document.getElementById("cancelEditButton");
const logoutButton = document.getElementById("logoutButton");

boot();

function boot() {
  hydrateAuthFromStorage();
  bindEvents();
  updateUiByAuthState();

  if (state.token) {
    loadTasks();
  }
}

function bindEvents() {
  loginForm.addEventListener("submit", onLoginSubmit);
  registerForm.addEventListener("submit", onRegisterSubmit);
  createTaskForm.addEventListener("submit", onCreateTaskSubmit);
  cancelEditButton.addEventListener("click", onCancelEditClick);
  logoutButton.addEventListener("click", onLogoutClick);
}

function hydrateAuthFromStorage() {
  const saved = localStorage.getItem(STORAGE_KEY);
  if (!saved) {
    return;
  }

  try {
    const parsed = JSON.parse(saved);
    state.token = parsed.token || "";
    state.user = parsed.user || null;
  } catch (error) {
    localStorage.removeItem(STORAGE_KEY);
  }
}

function persistAuthToStorage() {
  localStorage.setItem(
    STORAGE_KEY,
    JSON.stringify({
      token: state.token,
      user: state.user,
    })
  );
}

function clearAuth() {
  state.token = "";
  state.user = null;
  state.tasks = [];
  state.editingTaskId = null;
  localStorage.removeItem(STORAGE_KEY);
}

function setMessage(text, type = "") {
  globalMessageEl.textContent = text;
  globalMessageEl.classList.remove("error", "success");

  if (type) {
    globalMessageEl.classList.add(type);
  }
}

function setBusy(busy) {
  state.busy = busy;
  const controls = document.querySelectorAll("button, input, textarea");
  controls.forEach((el) => {
    el.disabled = busy;
  });
}

function syncTaskFormMode() {
  const isEditMode = state.editingTaskId !== null;
  createTaskPrimary.textContent = isEditMode ? "Save changes" : "Add task";
  cancelEditButton.classList.toggle("hidden", !isEditMode);
}

function enterEditMode(task) {
  state.editingTaskId = task.id;
  createTaskForm.elements.title.value = task.title || "";
  createTaskForm.elements.desc.value = task.desc || "";
  syncTaskFormMode();
  createTaskForm.elements.title.focus();
  setMessage(`Editing task #${task.id}.`, "success");
}

function resetTaskForm() {
  state.editingTaskId = null;
  createTaskForm.reset();
  syncTaskFormMode();
}

function updateUiByAuthState() {
  const isLoggedIn = Boolean(state.token);
  authCard.classList.toggle("hidden", isLoggedIn);
  tasksCard.classList.toggle("hidden", !isLoggedIn);

  if (isLoggedIn) {
    const username = state.user?.username || "user";
    authStateEl.textContent = `Signed in as ${username}`;
  } else {
    authStateEl.textContent = "Not signed in";
    resetTaskForm();
  }

  syncTaskFormMode();
  renderTasks();
}

async function onLoginSubmit(event) {
  event.preventDefault();

  const formData = new FormData(loginForm);
  const username = String(formData.get("username") || "").trim();
  const password = String(formData.get("password") || "");

  if (!username || !password) {
    setMessage("Please fill login credentials.", "error");
    return;
  }

  setBusy(true);

  try {
    const user = await apiRequest("/users/get-token", {
      method: "POST",
      body: {
        username,
        password,
      },
      auth: false,
    });

    state.token = user.access_token;
    state.user = {
      id: user.id,
      username: user.username,
      firstname: user.firstname || "",
      lastname: user.lastname || "",
    };

    persistAuthToStorage();
    loginForm.reset();
    setMessage("Logged in successfully.", "success");
    updateUiByAuthState();
    await loadTasks();
  } catch (error) {
    setMessage(error.message, "error");
  } finally {
    setBusy(false);
  }
}

async function onRegisterSubmit(event) {
  event.preventDefault();

  const formData = new FormData(registerForm);
  const username = String(formData.get("username") || "").trim();
  const firstname = String(formData.get("firstname") || "").trim();
  const lastname = String(formData.get("lastname") || "").trim();
  const newPassword = String(formData.get("password") || "");

  if (!username || !newPassword) {
    setMessage("Username and password are required.", "error");
    return;
  }

  setBusy(true);

  try {
    const user = await apiRequest("/users", {
      method: "POST",
      body: {
        username,
        firstname,
        lastname,
        newPassword,
      },
      auth: false,
    });

    state.token = user.access_token;
    state.user = {
      id: user.id,
      username: user.username,
      firstname: user.firstname || "",
      lastname: user.lastname || "",
    };

    persistAuthToStorage();
    registerForm.reset();
    setMessage("Account created and logged in.", "success");
    updateUiByAuthState();
    await loadTasks();
  } catch (error) {
    setMessage(error.message, "error");
  } finally {
    setBusy(false);
  }
}

async function onCreateTaskSubmit(event) {
  event.preventDefault();

  const formData = new FormData(createTaskForm);
  const title = String(formData.get("title") || "").trim();
  const desc = String(formData.get("desc") || "").trim();

  if (!title) {
    setMessage("Task title is required.", "error");
    return;
  }

  setBusy(true);

  try {
    if (state.editingTaskId !== null) {
      await apiRequest(`/tasks/${state.editingTaskId}`, {
        method: "PUT",
        body: { title, desc },
      });
      setMessage("Task updated.", "success");
    } else {
      await apiRequest("/tasks", {
        method: "POST",
        body: { title, desc },
      });
      setMessage("Task created.", "success");
    }

    resetTaskForm();
    await loadTasks();
  } catch (error) {
    setMessage(error.message, "error");
  } finally {
    setBusy(false);
  }
}

function onCancelEditClick() {
  resetTaskForm();
  setMessage("Edit canceled.", "success");
}

function onLogoutClick() {
  clearAuth();
  updateUiByAuthState();
  setMessage("You are logged out.", "success");
}

async function loadTasks() {
  if (!state.token) {
    return;
  }

  try {
    const tasks = await apiRequest("/tasks");
    state.tasks = Array.isArray(tasks) ? tasks : [];
    renderTasks();
  } catch (error) {
    if (error.status === 401) {
      clearAuth();
      updateUiByAuthState();
      setMessage("Session expired. Please login again.", "error");
      return;
    }

    setMessage(error.message, "error");
  }
}

function renderTasks() {
  tasksListEl.innerHTML = "";

  if (!state.token) {
    return;
  }

  if (state.tasks.length === 0) {
    const emptyItem = document.createElement("li");
    emptyItem.className = "task-item";
    emptyItem.textContent = "No tasks yet. Add your first task.";
    tasksListEl.appendChild(emptyItem);
    return;
  }

  state.tasks.forEach((task) => {
    const node = taskTemplate.content.firstElementChild.cloneNode(true);
    const titleEl = node.querySelector(".task-title");
    const descEl = node.querySelector(".task-desc");
    const doneEl = node.querySelector(".task-done");
    const editButton = node.querySelector(".edit-task");
    const deleteButton = node.querySelector(".delete-task");

    titleEl.textContent = task.title || "(untitled)";
    descEl.textContent = task.desc || "No description";
    doneEl.checked = Boolean(task.marked_as_done);

    node.classList.toggle("done", doneEl.checked);

    doneEl.addEventListener("change", async () => {
      await updateTask(task.id, {
        marked_as_done: doneEl.checked,
      });
    });

    editButton.addEventListener("click", async () => {
      enterEditMode(task);
    });

    deleteButton.addEventListener("click", async () => {
      const confirmDelete = window.confirm("Delete this task?");
      if (!confirmDelete) {
        return;
      }

      await deleteTask(task.id);
    });

    tasksListEl.appendChild(node);
  });
}

async function updateTask(taskId, patch) {
  setBusy(true);

  try {
    if (patch.title !== undefined && !patch.title) {
      throw new Error("Task title cannot be empty.");
    }

    await apiRequest(`/tasks/${taskId}`, {
      method: "PUT",
      body: patch,
    });

    setMessage("Task updated.", "success");
    await loadTasks();
  } catch (error) {
    setMessage(error.message, "error");
    await loadTasks();
  } finally {
    setBusy(false);
  }
}

async function deleteTask(taskId) {
  setBusy(true);

  try {
    await apiRequest(`/tasks/${taskId}`, {
      method: "DELETE",
    });

    if (state.editingTaskId === taskId) {
      resetTaskForm();
    }

    setMessage("Task deleted.", "success");
    await loadTasks();
  } catch (error) {
    setMessage(error.message, "error");
  } finally {
    setBusy(false);
  }
}

async function apiRequest(path, { method = "GET", body, auth = true } = {}) {
  const headers = {
    "Content-Type": "application/json",
  };

  if (auth && state.token) {
    headers.Authorization = `Bearer ${state.token}`;
  }

  const response = await fetch(`${API_BASE_URL}${path}`, {
    method,
    headers,
    body: body ? JSON.stringify(body) : undefined,
  });

  const responseText = await response.text();
  const payload = responseText ? tryParseJson(responseText) : null;

  if (!response.ok) {
    const message =
      payload?.message || payload?.error || `Request failed (${response.status})`;

    const error = new Error(message);
    error.status = response.status;
    throw error;
  }

  return payload;
}

function tryParseJson(text) {
  try {
    return JSON.parse(text);
  } catch (error) {
    return text;
  }
}
