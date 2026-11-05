"use strict";

const LOGIN_CONFIG = {
  endpoint: "/api/admin/login",
  dashboard: "/admin",
  home: "/",
  timeout: 15000
};

const loginForm = document.getElementById("loginForm");
const usernameInput = document.getElementById("username");
const passwordInput = document.getElementById("password");
const loginButton = document.getElementById("loginButton");
const loginMessage = document.getElementById("loginMessage");
const togglePassword = document.getElementById("togglePassword");

function showMessage(message, type = "error") {
  if (!loginMessage) return;

  loginMessage.textContent = message;
  loginMessage.className = `login-message visible ${type}`;
}

function clearMessage() {
  if (!loginMessage) return;

  loginMessage.textContent = "";
  loginMessage.className = "login-message";
}

function setLoading(loading) {
  if (!loginButton) return;

  loginButton.disabled = loading;

  const text = loginButton.querySelector(".button-text");

  if (text) {
    text.textContent = loading
      ? "AUTHENTICATING..."
      : "ENTER DASHBOARD";
  }
}

function validInputs() {
  const username = usernameInput.value.trim();
  const password = passwordInput.value;

  if (!username) {
    showMessage("PLEASE ENTER YOUR USERNAME.");
    usernameInput.focus();
    return false;
  }

  if (!password) {
    showMessage("PLEASE ENTER YOUR PASSWORD.");
    passwordInput.focus();
    return false;
  }

  return true;
}

async function requestLogin(username, password) {
  const controller = new AbortController();

  const timeout = window.setTimeout(
    () => controller.abort(),
    LOGIN_CONFIG.timeout
  );

  try {
    const response = await fetch(LOGIN_CONFIG.endpoint, {
      method: "POST",
      credentials: "same-origin",
      cache: "no-store",
      headers: {
        "Content-Type": "application/json",
        "Accept": "application/json"
      },
      body: JSON.stringify({
        username,
        password
      }),
      signal: controller.signal
    });

    let data = {};

    try {
      data = await response.json();
    } catch {
      data = {};
    }

    if (!response.ok) {
      const message =
        data.message ||
        data.error ||
        (response.status === 401
          ? "INVALID USERNAME OR PASSWORD."
          : "LOGIN FAILED. PLEASE TRY AGAIN.");

      throw new Error(message);
    }

    if (data.success === false) {
      throw new Error(
        data.message || "INVALID USERNAME OR PASSWORD."
      );
    }

    return data;
  } finally {
    window.clearTimeout(timeout);
  }
}

async function handleLogin(event) {
  event.preventDefault();

  clearMessage();

  if (!validInputs()) return;

  const username = usernameInput.value.trim();
  const password = passwordInput.value;

  setLoading(true);

  try {
    await requestLogin(username, password);

    showMessage("LOGIN SUCCESSFUL. REDIRECTING...", "success");

    window.location.replace(LOGIN_CONFIG.dashboard);
  } catch (error) {
    console.error("[LuKa Login]", error);

    if (error.name === "AbortError") {
      showMessage("REQUEST TIMED OUT. PLEASE TRY AGAIN.");
    } else {
      showMessage(
        error.message || "UNABLE TO SIGN IN."
      );
    }

    setLoading(false);
    passwordInput.value = "";
    passwordInput.focus();
  }
}

function initializePasswordToggle() {
  if (!togglePassword || !passwordInput) return;

  togglePassword.addEventListener("click", () => {
    const showing = passwordInput.type === "text";

    passwordInput.type = showing ? "password" : "text";

    togglePassword.textContent = showing
      ? "SHOW"
      : "HIDE";

    togglePassword.setAttribute(
      "aria-label",
      showing ? "Show password" : "Hide password"
    );
  });
}

function initializeLogin() {
  const year = document.getElementById("loginYear");

  if (year) {
    year.textContent = new Date().getFullYear();
  }

  if (!loginForm) return;

  loginForm.addEventListener("submit", handleLogin);

  initializePasswordToggle();

  if (usernameInput) {
    usernameInput.focus();
  }
}

if (document.readyState === "loading") {
  document.addEventListener(
    "DOMContentLoaded",
    initializeLogin,
    { once: true }
  );
} else {
  initializeLogin();
}
