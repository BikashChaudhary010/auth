const output = document.querySelector("#output");
const signinView = document.querySelector("#signin-view");
const signupView = document.querySelector("#signup-view");
const forgotView = document.querySelector("#forgot-view");
const accountPanel = document.querySelector("#account-panel");
let accessToken = localStorage.getItem("accessToken");
let pendingReset = null;
let otpCountdownInterval = null;

function showMessage(message, type = "") {
  output.replaceChildren(document.createTextNode(message));
  output.className = `status ${type}`;
}

function showResult(data, type = "success") {
  output.replaceChildren();
  output.className = `status ${type}`;
  const message = typeof data === "string" ? data : data?.message || JSON.stringify(data, null, 2);
  output.append(document.createTextNode(message));

  if (data?.previewUrl) {
    output.append(document.createElement("br"));
    const link = document.createElement("a");
    link.href = data.previewUrl;
    link.target = "_blank";
    link.rel = "noopener noreferrer";
    link.textContent = "Open test email preview (not delivered to Gmail)";
    output.append(link);
  }
}

async function api(path, options = {}) {
  const response = await fetch(`/api${path}`, {
    ...options,
    headers: {
      ...(options.body ? { "Content-Type": "application/json" } : {}),
      ...(options.headers || {})
    }
  });

  const data = await response.json().catch(() => null);
  if (!response.ok) {
    throw new Error(typeof data === "string" ? data : data?.message || "The request failed. Please try again.");
  }
  return data;
}

function setView(name) {
  const views = { signin: signinView, signup: signupView, forgot: forgotView };
  Object.entries(views).forEach(([key, view]) => {
    const active = key === name;
    view.hidden = !active;
    view.classList.toggle("active", active);
  });
  accountPanel.hidden = true;
  document.querySelector(".page-shell").classList.toggle("reset-mode", name === "forgot");
  document.querySelector(".tabs").hidden = name === "forgot";
  document.querySelector("#signin-tab").classList.toggle("active", name === "signin");
  document.querySelector("#signin-tab").setAttribute("aria-selected", String(name === "signin"));
  document.querySelector("#signup-tab").classList.toggle("active", name === "signup");
  document.querySelector("#signup-tab").setAttribute("aria-selected", String(name === "signup"));
  output.replaceChildren();
  output.className = "status";
}

function setResetStep(name) {
  if (name !== "verify") {
    stopOtpCountdown();
  }
  document.querySelector(".page-shell").classList.toggle("otp-step", name === "verify");

  const steps = {
    request: document.querySelector("#request-otp-step"),
    verify: document.querySelector("#verify-otp-step"),
    password: document.querySelector("#new-password-step")
  };
  Object.entries(steps).forEach(([key, step]) => {
    const active = key === name;
    step.hidden = !active;
    step.classList.toggle("active", active);
  });
}

function stopOtpCountdown() {
  if (otpCountdownInterval) {
    clearInterval(otpCountdownInterval);
    otpCountdownInterval = null;
  }
}

function startOtpCountdown() {
  stopOtpCountdown();
  let secondsLeft = 120;
  const resendButton = document.querySelector("#resend-code");
  const countdown = document.querySelector("#otp-countdown");

  const render = () => {
    const minutes = Math.floor(secondsLeft / 60).toString().padStart(2, "0");
    const seconds = (secondsLeft % 60).toString().padStart(2, "0");
    countdown.textContent = `${minutes}:${seconds}`;
    resendButton.disabled = secondsLeft > 0;
  };

  render();
  otpCountdownInterval = setInterval(() => {
    secondsLeft -= 1;
    render();
    if (secondsLeft <= 0) {
      stopOtpCountdown();
    }
  }, 1000);
}

function resetOtpInputs() {
  document.querySelectorAll("[data-otp-digit]").forEach((input) => {
    input.value = "";
  });
}

function getOtpValue() {
  return [...document.querySelectorAll("[data-otp-digit]")]
    .map((input) => input.value)
    .join("");
}

async function sendResetCode(email) {
  const data = await api("/forgot-password", {
    method: "POST",
    body: JSON.stringify({ email })
  });

  if (data?.registered === false) {
    pendingReset = null;
    resetOtpInputs();
    setResetStep("request");
    showMessage(data.message, "error");
    const emailInput = document.querySelector('#forgot-form [name="email"]');
    emailInput.focus();
    emailInput.select();
    return;
  }
  if (data?.registered !== true) {
    throw new Error("Unable to confirm the reset request. Please try again.");
  }

  pendingReset = { email, otp: null };
  resetOtpInputs();
  setResetStep("verify");
  startOtpCountdown();
  if (data?.previewUrl) {
    showResult(data, "success");
  } else {
    showMessage(data.message, "success");
  }
}

function setSignedIn(username) {
  [signinView, signupView, forgotView].forEach((view) => {
    view.hidden = true;
    view.classList.remove("active");
  });
  accountPanel.hidden = false;
  document.querySelector(".page-shell").classList.remove("reset-mode");
  document.querySelector(".tabs").hidden = true;
  document.querySelector(".page-note").textContent = `Welcome, ${username}.`;
  showMessage("Sign-in successful.", "success");
}

document.querySelector("#signin-tab").addEventListener("click", () => setView("signin"));
document.querySelector("#signup-tab").addEventListener("click", () => setView("signup"));
document.querySelector("#forgot-link").addEventListener("click", () => {
  pendingReset = null;
  setResetStep("request");
  setView("forgot");
  document.querySelector("#forgot-form").reset();
});

document.querySelectorAll("[data-switch]").forEach((button) => {
  button.addEventListener("click", () => {
    if (button.dataset.switch === "signin") {
      pendingReset = null;
      setResetStep("request");
    }
    setView(button.dataset.switch);
  });
});

document.querySelectorAll("[data-password]").forEach((button) => {
  button.addEventListener("click", () => {
    const input = document.getElementById(button.dataset.password);
    const shouldShow = input.type === "password";
    input.type = shouldShow ? "text" : "password";
    button.classList.toggle("password-visible", shouldShow);
    button.setAttribute("aria-label", `${shouldShow ? "Hide" : "Show"} password`);
  });
});

document.querySelectorAll("[data-otp-digit]").forEach((input, index, inputs) => {
  input.addEventListener("input", () => {
    const digits = input.value.replace(/\D/g, "").slice(0, inputs.length);
    if (digits.length > 1) {
      [...digits].forEach((digit, offset) => {
        if (inputs[index + offset]) {
          inputs[index + offset].value = digit;
        }
      });
      inputs[Math.min(index + digits.length, inputs.length - 1)].focus();
      return;
    }

    input.value = digits;
    if (digits && inputs[index + 1]) {
      inputs[index + 1].focus();
    }
  });

  input.addEventListener("keydown", (event) => {
    if (event.key === "Backspace" && !input.value && inputs[index - 1]) {
      inputs[index - 1].focus();
    } else if (event.key ===inputs[index - 1]) {
      inputs[index - 1].focus();
    } else if (event.key ===  inputs[index + 1]) {
      inputs[index + 1].focus();
    }
  });

  input.addEventListener("paste", (event) => {
    event.preventDefault();
    const digits = event.clipboardData.getData("text").replace(/\D/g, "").slice(0, inputs.length);
    [...digits].forEach((digit, offset) => {
      if (inputs[offset]) {
        inputs[offset].value = digit;
      }
    });
    inputs[Math.min(digits.length, inputs.length - 1)].focus();
  });
});

document.querySelector("#register-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  const form = event.currentTarget;
  const values = Object.fromEntries(new FormData(form));
  if (values.password !== values.confirmPassword) {
    showMessage("Passwords do not match.", "error");
    return;
  }

  try {
    await api("/register", {
      method: "POST",
      body: JSON.stringify({
        username: values.fullName.trim(),
        email: values.email.trim(),
        password: values.password
      })
    });
    form.reset();
    setView("signin");
    showResult({ message: "Account created. You can now sign in." }, "success");
    document.querySelector('#login-form [name="email"]').value = values.email.trim();
  } catch (error) {
    showMessage(error.message, "error");
  }
});

document.querySelector("#login-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  const values = Object.fromEntries(new FormData(event.currentTarget));
  try {
    const data = await api("/login", {
      method: "POST",
      body: JSON.stringify({ email: values.email.trim(), password: values.password })
    });
    accessToken = data.userData.accessToken;
    localStorage.setItem("accessToken", accessToken);
    setSignedIn(data.userData.username);
  } catch (error) {
    showMessage(error.message, "error");
  }
});

document.querySelector("#forgot-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  const email = new FormData(event.currentTarget).get("email").trim();
  try {
    await sendResetCode(email);
  } catch (error) {
    showMessage(error.message, "error");
  }
});

document.querySelector("#verify-otp-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  const otp = getOtpValue();
  if (!pendingReset?.email) {
    showMessage("Start the password reset again.", "error");
    return;
  }

  try {
    await api("/verify-reset-otp", {
      method: "POST",
      body: JSON.stringify({ email: pendingReset.email, otp })
    });
    pendingReset.otp = otp;
    setResetStep("password");
    showMessage("", "");
  } catch (error) {
    showMessage(error.message, "error");
  }
});

document.querySelector("#resend-code").addEventListener("click", async () => {
  if (document.querySelector("#resend-code").disabled) {
    return;
  }

  if (!pendingReset?.email) {
    showMessage("Enter your email address to request a reset code.", "error");
    setResetStep("request");
    return;
  }
  try {
    await sendResetCode(pendingReset.email);
  } catch (error) {
    showMessage(error.message, "error");
  }
});

document.querySelector("#try-again").addEventListener("click", () => {
  resetOtpInputs();
  setResetStep("request");
  showMessage("", "");
});

document.querySelector("#reset-password-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  const form = event.currentTarget;
  const values = Object.fromEntries(new FormData(form));
  if (!pendingReset?.email || !pendingReset.otp) {
    showMessage("Verify your reset code before setting a new password.", "error");
    setResetStep("verify");
    return;
  }
  if (values.password !== values.confirmPassword) {
    showMessage("Passwords do not match.", "error");
    return;
  }

  try {
    const data = await api("/reset-password", {
      method: "POST",
      body: JSON.stringify({
        email: pendingReset.email,
        otp: pendingReset.otp,
        password: values.password
      })
    });
    const resetEmail = pendingReset.email;
    pendingReset = null;
    form.reset();
    setResetStep("request");
    setView("signin");
    showResult(data, "success");
    document.querySelector('#login-form [name="email"]').value = resetEmail;
  } catch (error) {
    showMessage(error.message, "error");
  }
});
document.querySelector("#profile-button").addEventListener("click", async () => {
  if (!accessToken) {
    showMessage("Sign in again to open your profile.", "error");
    return;
  }
  try {
    const data = await api("/profile", {
      method: "POST",
      headers: { Authorization: `Bearer ${accessToken}` }
    });
    showResult(data);
  } catch (error) {
    showMessage(error.message, "error");
  }
});

document.querySelector("#refresh-button").addEventListener("click", async () => {
  try {
    const data = await api("/refreshtoken", { method: "POST" });
    accessToken = data.accessToken;
    localStorage.setItem("accessToken", accessToken);
    showMessage("Session refreshed.", "success");
  } catch (error) {
    showMessage(error.message, "error");
  }
});

document.querySelector("#logout-button").addEventListener("click", async () => {
  try {
    const data = await api("/logout", { method: "POST" });
    accessToken = null;
    localStorage.removeItem("accessToken");
    document.querySelector(".tabs").hidden = false;
    document.querySelector(".page-note").textContent = "A simple, secure way to continue your journey.";
    setView("signin");
    showResult(data, "success");
  } catch (error) {
    showMessage(error.message, "error");
  }
});

if (accessToken) {
  setSignedIn("again");
}
