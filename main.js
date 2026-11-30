// ============================================================
// FIREBASE IMPORTS
// ============================================================
import { initializeApp } from "https://www.gstatic.com/firebasejs/10.7.0/firebase-app.js";
import {
  getFirestore, collection, addDoc, updateDoc, deleteDoc, doc,
  onSnapshot, query, where, getDoc, getDocs, setDoc, serverTimestamp, increment
} from "https://www.gstatic.com/firebasejs/10.7.0/firebase-firestore.js";
import {
  getAuth, createUserWithEmailAndPassword, signInWithEmailAndPassword,
  signOut, onAuthStateChanged
} from "https://www.gstatic.com/firebasejs/10.7.0/firebase-auth.js"

// For Firebase JS SDK v7.20.0 and later, measurementId is optional
const firebaseConfig = {
  apiKey: "AIzaSyB71i5ocb2DJ16p_us8RjY0Z-TjHnKTTm8",
  authDomain: "hbike-fc55e.firebaseapp.com",
  projectId: "hbike-fc55e",
  storageBucket: "hbike-fc55e.firebasestorage.app",
  messagingSenderId: "972722419806",
  appId: "1:972722419806:web:344ef684000c3774989ccf",
  measurementId: "G-FNMK00MV48"
};

const app = initializeApp(firebaseConfig);
const db = getFirestore(app);
const auth = getAuth(app);

// ============================================================
// GLOBAL STATE
// ============================================================
let currentUser = null;      // firebase auth user
let currentUserData = null;  // firestore user doc (with role)
let currentRole = null;
let slides = [];
let currentSlide = 0;
let slideIntervalId = null;
let currentView = "grid";

// ============================================================
// GLOBAL UTILITIES
// ============================================================
function toggleButtonLoading(btn, isLoading, loadingText = "Inatuma...") {
  if (!btn) return;
  if (isLoading) {
    if (!btn.dataset.originalText) {
      btn.dataset.originalText = btn.innerHTML;
    }
    btn.disabled = true;
    btn.innerHTML = `<span class="spinner"></span> ${loadingText}`;
    btn.style.opacity = "0.7";
    btn.style.cursor = "not-allowed";
  } else {
    btn.disabled = false;
    btn.innerHTML = btn.dataset.originalText || "Tuma";
    btn.style.opacity = "1";
    btn.style.cursor = "pointer";
  }
}

// ============================================================
// UTILITIES
// ============================================================
const $ = (id) => document.getElementById(id);
const show = (el) => el?.classList.remove("hidden");
const hide = (el) => el?.classList.add("hidden");
const _searchState = { query: "", debounceId: null, reqToken: 0 };

function hideAllViews() {
  ["mainSite", "authView", "userDashboard", "adminDashboard", "superDashboard"]
    .forEach(id => hide($(id)));
}

function showMainSite() {
  hideAllViews();
  show($("mainSite"));
}

function goHome() {
  hideAllViews();
  show($("mainSite"));
  window.scrollTo({ top: 0, behavior: "smooth" });
}
window.goHome = goHome;

// ============================================================
// AUTH UI — OPEN / CLOSE
// ============================================================
$("openAuthBtn")?.addEventListener("click", () => {
  hideAllViews();
  show($("authView"));
});
window.closeAuth = () => {
  hideAllViews();
  if (currentUser) routeToDashboard();
  else showMainSite();
};

// Tab toggling inside auth view
$("tabLogin")?.addEventListener("click", () => {
  $("tabLogin").classList.add("active");
  $("tabSignup").classList.remove("active");
  $("authTitle").textContent = "Login";
  show($("loginForm"));
  hide($("signupForm"));
});
$("tabSignup")?.addEventListener("click", () => {
  $("tabSignup").classList.add("active");
  $("tabLogin").classList.remove("active");
  $("authTitle").textContent = "Create Account";
  show($("signupForm"));
  hide($("loginForm"));
});

// ============================================================
// CURRENCY — Tsh 50,000,250
// ============================================================
const CURRENCY_PREFIX = "Tsh ";

/**
 * Format any number-ish value as "Tsh 50,000,250".
 * Accepts:
 *   - number:        50000250
 *   - string:        "50000250" | "50,000,250" | "$50,000,250" | "Tsh 50,000,250"
 *   - decimals:      "50000250.75"  (rounded to 2 places)
 * @param {string|number} value
 * @param {boolean} withPrefix   include "Tsh " prefix (default true)
 * @returns {string}
 */
function formatMoney(value, withPrefix = true) {
  if (value === null || value === undefined || value === "") return "";
  if (typeof value === "number") {
    if (!isFinite(value)) return "";
  }

  // Keep only digits and one dot
  const raw = String(value).replace(/[^0-9.]/g, "");
  if (!raw) return "";

  // Split integer / decimal
  const [intPart, decPart] = raw.split(".");

  // Strip leading zeros (but keep at least one digit)
  const cleanInt = intPart.replace(/^0+(?=\d)/, "") || "0";

  // Add thousand separators
  const formattedInt = cleanInt.replace(/\B(?=(\d{3})+(?!\d))/g, ",");

  // Decimals (max 2, no trailing .00)
  let formatted = formattedInt;
  if (decPart) {
    const trimmed = decPart.slice(0, 2);
    if (trimmed && trimmed !== "00") formatted += "." + trimmed;
  }

  return withPrefix ? CURRENCY_PREFIX + formatted : formatted;
}

/**
 * Parse any money string back to a number.
 * "Tsh 50,000,250" → 50000250
 */
function parseMoney(value) {
  if (typeof value === "number") return value;
  if (!value) return 0;
  const clean = String(value).replace(/[^0-9.]/g, "");
  return parseFloat(clean) || 0;
}

window.formatMoney = formatMoney;
window.parseMoney  = parseMoney;


$("signupForm")?.addEventListener("submit", async (e) => {
  e.preventDefault();
  
  const btn = e.target.querySelector('button[type="submit"]');
  toggleButtonLoading(btn, true, "Inatengeneza...");

  const username = $("signupUsername").value.trim();
  const phone = $("signupPhone").value.trim();
  const email = $("signupEmail").value.trim();
  const password = $("signupPassword").value;
  const confirm = $("signupConfirm").value;
  const terms = $("signupTerms").checked;
  
  const errEl = $("signupError");
  const okEl = $("signupSuccess");
  errEl.textContent = "";
  okEl.textContent = "";
  
  if (!username || username.length < 3) {
    errEl.textContent = "Username must be at least 3 characters.";
    toggleButtonLoading(btn, false); return;
  }
  if (!/^\+?[0-9]{7,15}$/.test(phone.replace(/[\s-]/g, ""))) {
    errEl.textContent = "Enter a valid phone number.";
    toggleButtonLoading(btn, false); return;
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    errEl.textContent = "Enter a valid email address.";
    toggleButtonLoading(btn, false); return;
  }
  if (password.length < 6) {
    errEl.textContent = "Password must be at least 6 characters.";
    toggleButtonLoading(btn, false); return;
  }
  if (password !== confirm) {
    errEl.textContent = "Passwords do not match.";
    toggleButtonLoading(btn, false); return;
  }
  if (!terms) {
    errEl.textContent = "You must accept the Terms & Conditions.";
    toggleButtonLoading(btn, false); return;
  }
  
  try {
    const usersRef = collection(db, "users");
    
    const [uSnap, pSnap] = await Promise.all([
      getDocs(query(usersRef, where("username", "==", username))),
      getDocs(query(usersRef, where("phone", "==", phone)))
    ]);
    
    if (!uSnap.empty) { errEl.textContent = "Username already taken."; toggleButtonLoading(btn, false); return; }
    if (!pSnap.empty) { errEl.textContent = "Phone number already registered."; toggleButtonLoading(btn, false); return; }
    
    const allUsersSnap = await getDocs(usersRef);
    const isFirstUser = allUsersSnap.empty;
    const role = isFirstUser ? "superadmin" : "user";
    
    const cred = await createUserWithEmailAndPassword(auth, email, password);
    
    await setDoc(doc(db, "users", cred.user.uid), {
      uid: cred.user.uid, username, phone, email, role,
      active: true, acceptedTerms: true, createdAt: serverTimestamp()
    });
    
    okEl.textContent = `Account created! You are registered as ${role}.`;
    toast(`Welcome! You're registered as ${role}.`, "success");
    
    $("signupForm").reset();
    document.querySelectorAll(".toggle-eye").forEach(b => {
      b.textContent = "👁️";
      b.classList.remove("showing");
    });
    
    setTimeout(() => routeToDashboard(), 800);
    
  } catch (err) {
    console.error("Signup error:", err);
    switch (err.code) {
      case "auth/email-already-in-use": errEl.textContent = "Email already registered."; break;
      case "auth/invalid-email": errEl.textContent = "Invalid email."; break;
      case "auth/weak-password": errEl.textContent = "Weak password."; break;
      default: errEl.textContent = err.message?.replace("Firebase: ", "") || "Signup failed.";
    }
  } finally {
    toggleButtonLoading(btn, false);
  }
});

$("loginForm")?.addEventListener("submit", async (e) => {
  e.preventDefault();
  
  const btn = e.target.querySelector('button[type="submit"]');
  toggleButtonLoading(btn, true, "Inaingia...");
  
  const identifier = $("loginIdentifier").value.trim();
  const password = $("loginPassword").value;
  const errEl = $("loginError");
  errEl.textContent = "";
  
  if (!identifier || !password) {
    errEl.textContent = "Please fill in all fields.";
    toggleButtonLoading(btn, false);
    return;
  }
  
  try {
    const usersRef = collection(db, "users");
    const isEmail = identifier.includes("@");
    const isPhone = /^\+?[0-9\s-]{7,}$/.test(identifier) && !isEmail;
    
    let snap;
    
    if (isEmail) {
      snap = await getDocs(query(usersRef, where("email", "==", identifier.toLowerCase())));
    } else if (isPhone) {
      const normalized = identifier.replace(/[\s-]/g, "");
      snap = await getDocs(query(usersRef, where("phone", "==", normalized)));
      if (snap.empty) {
        snap = await getDocs(query(usersRef, where("phone", "==", identifier)));
      }
    } else {
      snap = await getDocs(query(usersRef, where("username", "==", identifier)));
    }
    
    if (snap.empty) {
      const tries = [
        query(usersRef, where("username", "==", identifier)),
        query(usersRef, where("email", "==", identifier.toLowerCase())),
        query(usersRef, where("phone", "==", identifier)),
        query(usersRef, where("phone", "==", identifier.replace(/[\s-]/g, "")))
      ];
      for (const q of tries) {
        const s = await getDocs(q);
        if (!s.empty) { snap = s; break; }
      }
    }
    
    if (snap.empty) {
      errEl.textContent = "No account found with that username, phone, or email.";
      toggleButtonLoading(btn, false);
      return;
    }
    
    const userDoc = snap.docs[0].data();
    
    if (userDoc.active === false) {
      errEl.textContent = "Account deactivated. Please contact support.";
      toggleButtonLoading(btn, false);
      return;
    }
    
    await signInWithEmailAndPassword(auth, userDoc.email, password);
    toast("Logged in successfully.", "success");
    
    $("loginForm").reset();
    const eyeBtn = document.querySelector('#loginForm .toggle-eye');
    if (eyeBtn) {
      eyeBtn.textContent = "👁️";
      eyeBtn.classList.remove("showing");
    }
    // onAuthStateChanged will redirect
    
  } catch (err) {
    console.error("Login error:", err);
    if (err.code === "auth/wrong-password" || err.code === "auth/invalid-credential") {
      errEl.textContent = "Incorrect password. Please try again.";
    } else if (err.code === "auth/too-many-requests") {
      errEl.textContent = "Too many attempts. Try again later.";
    } else {
      errEl.textContent = "Login failed. Please try again.";
    }
  } finally {
    toggleButtonLoading(btn, false);
  }
});

// ============================================================
// LOGOUT
// ============================================================
async function logoutUser() {
  await signOut(auth);
  currentUser = null; currentUserData = null; currentRole = null;
  hide($("dashboardBtn"));
  hide($("logoutBtn"));
  show($("openAuthBtn"));
  goHome();
  toast("You've been logged out.", "info");
}

window.logoutUser = logoutUser;
$("logoutBtn")?.addEventListener("click", logoutUser);

// ============================================================
// AUTH STATE — ROUTE TO DASHBOARD BY ROLE
// ============================================================
// ============================================================
// AUTH STATE — route by role + update navbar
// ============================================================
onAuthStateChanged(auth, async (user) => {
  // ---- LOGGED OUT ----
  if (!user) {
    currentUser = null;
    currentUserData = null;
    currentRole = null;
    
    hide($("userLinks"));
    hide($("dashLink"));
    hide($("logoutLink"));
    show($("authLinks"));
    
    // Return to public site if a dashboard was showing
    const anyDashOpen = ["userDashboard", "adminDashboard", "superDashboard"]
      .some(id => !$(id).classList.contains("hidden"));
    if (anyDashOpen) showMainSite();
    return;
  }
  
  // ---- LOGGED IN ----
  currentUser = user;
  
  const snap = await getDoc(doc(db, "users", user.uid));
  if (!snap.exists()) {
    // user doc missing — sign them out to avoid half-broken state
    await signOut(auth);
    return;
  }
  
  currentUserData = snap.data();
  currentRole = currentUserData.role;
window.currentRole = currentRole; // <-- Weka hii hapa
  
  // ---- Update navbar ----
  hide($("authLinks"));
  show($("userLinks"));
  show($("dashLink"));
  show($("logoutLink"));
  
  // Show username in navbar
  const navUser = $("navUsername");
  if (navUser) navUser.textContent = currentUserData.username || "User";
  
  // Dashboard button → route by role
  $("dashboardBtn").onclick = () => routeToDashboard();
  
  const navAv = $("navAvatar");
if (navAv) {
  if (currentUserData.avatar) {
    navAv.src = currentUserData.avatar;
    navAv.style.display = "inline-block";
  } else {
    navAv.style.display = "none";
  }
}
  // ---- Auto-route to role dashboard after login ----
  // This fires on both initial page load (if logged in) AND after fresh login.
  // ---- Auto-route to role dashboard after login ----
routeToDashboard();

// ============================================================
// SASISHA KADI ZA BIDHAA ILI VITUFE VYA ADMIN VIONEKANE
// ============================================================
if (typeof loadPublicProducts === "function") {
  setTimeout(() => {
    loadPublicProducts();
  }, 500); // Subiri kidogo HTML ikae
}
});

function routeToDashboard() {
  hideAllViews();
  if (currentRole === "superadmin") {
    renderSuperAdmin();
    show($("superDashboard"));
  } else if (currentRole === "admin") {
    show($("adminDashboard"));
    renderAdminDashboard();
  } else {
    renderUserDashboard();
    show($("userDashboard"));
  }
}
window.routeToDashboard = routeToDashboard;

// ============================================================
// USER DASHBOARD
// ============================================================
let _profileEditing = false;

function renderUserDashboard() {
  if (!currentUserData) return;

  const name = currentUserData.username || "User";
  const initial = name.charAt(0).toUpperCase();

  // Header / sidebar names + avatars
  $("udName").textContent = name;
  $("udSideName").textContent = name;
  $("udAvatar").textContent = initial;
  $("udSideAvatar").textContent = initial;

  // Fill profile panel
  fillProfilePanel();

  // Wire events once
  if (!renderUserDashboard._wired) {
    renderUserDashboard._wired = true;
    wireUserDashboardNav();
    wireProfileEvents();
    loadUserCart();
    loadUserBills();
    loadUserProgress();
    loadProfileStats();
  }
}

// ============================================================
// PROFILE — view-only renderer
// ============================================================
function fillProfilePanel() {
  const u = currentUserData || {};
  const name = u.username || "User";
  const initial = (u.fullName || name).charAt(0).toUpperCase();

  // Header
  $("profileHeaderName").textContent  = u.fullName || name;
  $("profileHeaderEmail").textContent = u.email || "—";
  $("profileHeaderRole").textContent  = u.role || "user";

  // Avatar
  const img = $("profileAvatarImg");
  const ini = $("profileAvatarInitial");
  if (u.avatar) {
    img.src = u.avatar;
    img.style.display = "block";
    ini.style.display = "none";
  } else {
    img.style.display = "none";
    ini.style.display = "flex";
    ini.textContent = initial;
  }

  // Read-only view rows
  $("pvUsername").textContent = u.username || "—";
  $("pvFullName").textContent = u.fullName || "—";
  $("pvPhone").textContent    = u.phone || "—";
  $("pvEmail").textContent    = u.email || "—";
  $("pvAddress").textContent  = u.address || "—";
  $("pvCity").textContent     = u.city || "—";
  $("pvCountry").textContent  = u.country || "—";
  $("pvBio").textContent      = u.bio || "—";

  // Joined date
  $("pvJoined").textContent = u.createdAt?.toDate
    ? u.createdAt.toDate().toLocaleDateString("en-GB", {
        day: "2-digit", month: "short", year: "numeric"
      })
    : "—";

  // Status pill
  const statusEl = $("pvStatus");
  const active = u.active !== false;
  statusEl.textContent = active ? "Active" : "Deactivated";
  statusEl.className = "status-pill " + (active ? "active" : "inactive");
}

// ============================================================
// EDIT PROFILE — open / close / save
// ============================================================
function openEditProfileModal() {
  const u = currentUserData || {};

  $("epUsername").value = u.username || "";
  $("epFullName").value = u.fullName || "";
  $("epPhone").value    = u.phone || "";
  $("epEmail").value    = u.email || "";
  $("epAddress").value  = u.address || "";
  $("epCity").value     = u.city || "";
  $("epCountry").value  = u.country || "";
  $("epBio").value      = u.bio || "";

  $("epError").textContent = "";

  $("editProfileModal").classList.add("active");
  document.body.style.overflow = "hidden";

  setTimeout(() => $("epFullName")?.focus(), 100);
}

window.closeEditProfileModal = () => {
  $("editProfileModal").classList.remove("active");
  document.body.style.overflow = "";
};

// Close on backdrop click + Escape
$("editProfileModal")?.addEventListener("click", (e) => {
  if (e.target.id === "editProfileModal") closeEditProfileModal();
});
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape" && $("editProfileModal")?.classList.contains("active")) {
    closeEditProfileModal();
  }
});

// Save changes
$("editProfileForm")?.addEventListener("submit", async (e) => {
  e.preventDefault();
  const errEl = $("epError");
  errEl.textContent = "";

  const fullName = $("epFullName").value.trim();
  const phone    = $("epPhone").value.trim();
  const address  = $("epAddress").value.trim();
  const city     = $("epCity").value.trim();
  const country  = $("epCountry").value.trim();
  const bio      = $("epBio").value.trim();

  // Validation
  if (fullName && fullName.length < 2) {
    errEl.textContent = "Full name must be at least 2 characters.";
    return;
  }
  if (phone && !/^\+?[0-9\s\-]{7,20}$/.test(phone)) {
    errEl.textContent = "Enter a valid phone number.";
    return;
  }

  // Phone uniqueness check (if changed)
  if (phone && phone !== (currentUserData.phone || "")) {
    try {
      const q = query(collection(db, "users"), where("phone", "==", phone));
      const snap = await getDocs(q);
      const taken = snap.docs.some(d => d.id !== currentUser.uid);
      if (taken) {
        errEl.textContent = "That phone number is already registered.";
        return;
      }
    } catch (err) {
      console.error("Phone check failed:", err);
    }
  }

  // Disable button during save
  const btn = $("epSaveBtn");
  const originalText = btn.textContent;
  btn.disabled = true;
  btn.textContent = "Saving…";

  try {
    await updateDoc(doc(db, "users", currentUser.uid), {
      fullName, phone, address, city, country, bio,
      updatedAt: serverTimestamp()
    });

    // Refresh local cache
    currentUserData = {
      ...currentUserData,
      fullName, phone, address, city, country, bio
    };
    fillProfilePanel();
    closeEditProfileModal();
    toast("✅ Profile updated.", "success");
  } catch (err) {
    console.error(err);
    errEl.textContent = "Failed to save. Please try again.";
  } finally {
    btn.disabled = false;
    btn.textContent = originalText;
  }
});

// ============================================================
// EDIT MODE
// ============================================================
function setProfileEditing(on) {
  _profileEditing = !!on;

  // Toggle disabled state
  ["pfFullName", "pfPhone", "pfAddress", "pfCity", "pfCountry", "pfBio"]
    .forEach(id => { const el = $(id); if (el) el.disabled = !on; });

  // Show/hide actions
  $("profileFormActions").classList.toggle("hidden", !on);
  $("profileEditBtn").classList.toggle("hidden", on);

  if (on) $("pfFullName").focus();
}

function wireProfileEvents() {
  // Open edit modal
  $("profileEditBtn")?.addEventListener("click", openEditProfileModal);
  
  // Avatar upload
  $("profileAvatarBtn")?.addEventListener("click", () => {
    $("profileAvatarInput")?.click();
  });
  
  $("profileAvatarInput")?.addEventListener("change", async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    
    if (file.size > 2 * 1024 * 1024) {
      toast("Image must be under 2 MB.", "warning");
      return;
    }
    if (!file.type.startsWith("image/")) {
      toast("Please choose an image file.", "warning");
      return;
    }
    
    const reader = new FileReader();
    reader.onload = async (ev) => {
      const dataUrl = ev.target.result;
      try {
        await updateDoc(doc(db, "users", currentUser.uid), {
          avatar: dataUrl,
          updatedAt: serverTimestamp()
        });
        currentUserData.avatar = dataUrl;
        fillProfilePanel();
        toast("✅ Photo updated.", "success");
      } catch (err) {
        console.error(err);
        toast("Failed to upload photo.", "error");
      }
    };
    reader.readAsDataURL(file);
    e.target.value = "";
  });
  
  // Change password modal
  $("openChangePasswordBtn")?.addEventListener("click", () => {
    $("changePasswordForm").reset();
    $("cpError").textContent = "";
    $("changePasswordModal").classList.add("active");
    document.body.style.overflow = "hidden";
  });
  
  // Request deactivation
  $("requestDeactivateBtn")?.addEventListener("click", requestDeactivation);
}

// ============================================================
// CHANGE PASSWORD
// ============================================================
window.closeChangePasswordModal = () => {
  $("changePasswordModal").classList.remove("active");
  document.body.style.overflow = "";
};

$("changePasswordForm")?.addEventListener("submit", async (e) => {
  e.preventDefault();
  const errEl = $("cpError");
  errEl.textContent = "";

  const current = $("cpCurrent").value;
  const next    = $("cpNew").value;
  const confirm = $("cpConfirm").value;

  if (!current || !next || !confirm) {
    errEl.textContent = "All fields are required.";
    return;
  }
  if (next.length < 6) {
    errEl.textContent = "New password must be at least 6 characters.";
    return;
  }
  if (next !== confirm) {
    errEl.textContent = "New passwords do not match.";
    return;
  }
  if (next === current) {
    errEl.textContent = "New password must differ from the current one.";
    return;
  }

  try {
    // Re-authenticate first (required by Firebase)
    const cred = EmailAuthProvider.credential(
      currentUser.email,
      current
    );
    await reauthenticateWithCredential(currentUser, cred);

    // Update password
    await updatePassword(currentUser, next);

    toast("✅ Password updated.", "success");
    closeChangePasswordModal();
  } catch (err) {
    console.error("Change password error:", err);
    if (err.code === "auth/wrong-password") {
      errEl.textContent = "Current password is incorrect.";
    } else if (err.code === "auth/weak-password") {
      errEl.textContent = "New password is too weak.";
    } else if (err.code === "auth/requires-recent-login") {
      errEl.textContent = "Please log out and log back in, then try again.";
    } else {
      errEl.textContent = "Failed: " + (err.message || "unknown error");
    }
  }
});

// ============================================================
// PROFILE STATS (cart, orders, shipments)
// ============================================================
function loadProfileStats() {
  if (!currentUser) return;

  onSnapshot(query(collection(db, "carts"), where("userId", "==", currentUser.uid)),
    (snap) => { const el = $("profileStatCart"); if (el) el.textContent = snap.size; });

  onSnapshot(query(collection(db, "orders"), where("userId", "==", currentUser.uid)),
    (snap) => { const el = $("profileStatOrders"); if (el) el.textContent = snap.size; });

  onSnapshot(query(collection(db, "progress"), where("userId", "==", currentUser.uid)),
    (snap) => {
      const active = snap.docs.filter(d => (d.data().stage || 1) < 5).length;
      const el = $("profileStatProgress"); if (el) el.textContent = active;
    });
}

async function requestDeactivation(btnElement = null) {
  if (btnElement) toggleButtonLoading(btnElement, true, "Inatuma...");
  
  const ok = confirm("Send a deactivation request to the admin?...");
  if (!ok) {
    if (btnElement) toggleButtonLoading(btnElement, false);
    return;
  }
  
  try {
    await addDoc(collection(db, "deactivationRequests"), {
      userId: currentUser.uid,
      username: currentUserData.username || "",
      phone: currentUserData.phone || "",
      email: currentUserData.email || "",
      reason: "User requested deactivation",
      status: "pending",
      createdAt: serverTimestamp()
    });
    toast("📨 Request sent. Admin will review shortly.", "success", 4500);
  } catch (err) {
    console.error(err);
    toast("Failed to send request.", "error");
  } finally {
    if (btnElement) toggleButtonLoading(btnElement, false);
  }
}

// ---- Sidebar open/close ----
function wireUserDashboardNav() {
  const sidebar  = $("udSidebar");
  const backdrop = $("udBackdrop");

  const open = () => { sidebar.classList.add("open"); backdrop.classList.add("open"); };
  const close = () => { sidebar.classList.remove("open"); backdrop.classList.remove("open"); };

  $("udMenuBtn").onclick  = open;
  $("udCloseBtn").onclick = close;
  backdrop.onclick        = close;

  // Nav buttons
  document.querySelectorAll("#userDashboard .ud-nav-btn").forEach(btn => {
    btn.onclick = () => {
      udGo(btn.dataset.ud);
      if (window.innerWidth < 900) close();
    };
  });
}

// ---- Switch panel ----
window.udGo = (panel) => {
  document.querySelectorAll("#userDashboard .ud-nav-btn").forEach(b => {
    b.classList.toggle("active", b.dataset.ud === panel);
  });
  document.querySelectorAll("#userDashboard .ud-panel").forEach(p => {
    p.classList.toggle("active", p.id === "ud-" + panel);
  });
  document.querySelector("#userDashboard .ud-content")?.scrollIntoView({ behavior: "smooth" });
};

// Function ya kusaidia kusasisha Order pale mzigo unapofika Stage 4
async function updateOrderStatusFromProgress(progressId) {
  try {
    const snap = await getDoc(doc(db, "progress", progressId));
    if (!snap.exists()) return;
    const p = snap.data();

    // Kama stage ni 4 (Arrived Destination) na kuna orderId
    if (p.stage === 4 && p.orderId) {
      await updateDoc(doc(db, "orders", p.orderId), {
        status: "arrived_dar",
        arrivedAt: serverTimestamp()
      });
      toast(`🚢 Mzigo wa Order ${p.orderRef} umefika Bandari! Mteja atadaiwa salio.`, "success", 5000);
    }
  } catch (err) {
    console.error("Error updating order status:", err);
  }
}

// ============================================================
// ADMIN DASHBOARD
// ============================================================
function renderAdminDashboard() {
  if (!currentUserData) return;

  const name = currentUserData.username || "Admin";
  const initial = name.charAt(0).toUpperCase();

  // Header / sidebar
  $("adName").textContent = name;
  $("adSideName").textContent = name;
  $("adAvatar").textContent = initial;
  $("adSideAvatar").textContent = initial;

if (!renderAdminDashboard._wired) {
  renderAdminDashboard._wired = true;
  wireAdminNav();
  setupProductsAdmin();
  setupSlidesAdmin();
  setupAboutContactAdmin();
  setupAdminStats();
  setupPaymentsAdmin();
  setupOrdersAdmin();
  setupProgressAdmin();
  setupOrderCounters();
  setupFooterAdmin(); // ← NEW
}
}

// ---- Sidebar open/close ----
function wireAdminNav() {
  const sidebar  = $("adSidebar");
  const backdrop = $("adBackdrop");

  const open  = () => { sidebar.classList.add("open");  backdrop.classList.add("open"); };
  const close = () => { sidebar.classList.remove("open"); backdrop.classList.remove("open"); };

  $("adMenuBtn").onclick  = open;
  $("adCloseBtn").onclick = close;
  backdrop.onclick        = close;

  document.querySelectorAll("#adminDashboard .ud-nav-btn").forEach(btn => {
    btn.onclick = () => {
      adGo(btn.dataset.ad);
      if (window.innerWidth < 900) close();
    };
  });
}

// ---- Panel switcher ----
window.adGo = (panel) => {
  document.querySelectorAll("#adminDashboard .ud-nav-btn").forEach(b => {
    b.classList.toggle("active", b.dataset.ad === panel);
  });
  document.querySelectorAll("#adminDashboard .ud-panel").forEach(p => {
    p.classList.toggle("active", p.id === "ad-" + panel);
  });
  document.querySelector("#adminDashboard .ud-content")?.scrollIntoView({ behavior: "smooth" });
};

// ---- Live stats ----
function setupAdminStats() {
  onSnapshot(collection(db, "products"), (s) => {
    $("adStatProducts").textContent = s.size;
    $("adProductCount").textContent = s.size;
  });
  onSnapshot(collection(db, "slides"), (s) => {
    $("adStatSlides").textContent = s.size;
    $("adSlideCount").textContent = s.size;
  });
  onSnapshot(collection(db, "users"), (s) => {
    $("adStatUsers").textContent = s.size;
  });
}

// ---- PRODUCTS ADMIN ----
function setupProductsAdmin() {
  const form = $("productForm");
  
  // Shipping radio toggle
  document.querySelectorAll('input[name="shippingType"]').forEach(r => {
    r.addEventListener("change", () => {
      const isPaid = document.querySelector('input[name="shippingType"]:checked').value === "paid";
      $("shippingAmountWrap").classList.toggle("hidden", !isPaid);
      if (!isPaid) $("shippingAmount").value = "";
    });
  });
  
  // Media type toggle
  document.querySelectorAll('input[name="mediaType"]').forEach(r => {
    r.addEventListener("change", updateMediaField);
  });
  
  // Live YouTube preview
  $("productMediaUrl")?.addEventListener("input", updateYoutubePreview);
  
  // Submit
  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    
    const id = $("productId").value;
    const shippingType = document.querySelector('input[name="shippingType"]:checked').value;
    const mediaType = document.querySelector('input[name="mediaType"]:checked').value;
    const mediaUrl = $("productMediaUrl").value.trim();
    
    if (shippingType === "paid" && !$("shippingAmount").value.trim()) {
      toast("Enter a shipping amount.", "warning");
      $("shippingAmount").focus();
      return;
    }
    
    if (mediaType === "youtube" && !extractYoutubeId(mediaUrl)) {
      toast("Invalid YouTube URL.", "error");
      return;
    }
    
    const data = {
      name: $("productName").value.trim(),
      price: $("productPrice").value.trim(),
      shippingType,
      shippingFee: shippingType === "free" ? "Free" : $("shippingAmount").value.trim(),
      mediaType,
      mediaUrl,
      // Backwards-compatible fields
      image: mediaType === "image" ? mediaUrl : "",
      video: mediaType === "video" ? mediaUrl : "",
      youtube: mediaType === "youtube" ? mediaUrl : "",
      description: $("productDesc").value.trim(),
      active: $("productActive").checked
    };
    
    try {
      if (id) {
        await updateDoc(doc(db, "products", id), data);
        toast("Product updated.", "success");
      } else {
        await addDoc(collection(db, "products"), data);
        toast("Product added.", "success");
      }
      resetProductForm();
    } catch (err) {
      console.error(err);
      toast("Failed to save product.", "error");
    }
  });
  
  // Live list
  onSnapshot(collection(db, "products"), (snap) => {
    const list = $("adminProductList");
    list.innerHTML = "";
    $("adProductCount").textContent = snap.size;
    
    if (snap.empty) {
      list.innerHTML = '<p class="ud-empty">No products yet. Add your first one above.</p>';
      return;
    }
    
    snap.forEach(d => {
      const p = d.data();
      const thumb = p.mediaType === "youtube" ?
        `https://img.youtube.com/vi/${extractYoutubeId(p.youtube || p.mediaUrl)}/default.jpg` :
        (p.image || "");
      const mediaBadge = p.mediaType === "youtube" ? "▶️ YouTube" :
        p.mediaType === "video" ? "🎥 Video" :
        "🖼️ Image";
      const shipLabel = p.shippingType === "free" ? "🆓 Free ship" : `🚚 ${p.shippingFee || ""}`;
      
      const div = document.createElement("div");
      div.className = "ad-item";
      div.innerHTML = `
        <img class="ad-item-thumb" src="${thumb}" alt="">
        <div class="ad-item-body">
          <h5>
            ${p.name}
            <span class="ad-badge ${p.active ? 'on' : 'off'}">${p.active ? 'Active' : 'Inactive'}</span>
          </h5>
          <p>
            <span class="price">${p.price}</span> ·
            ${shipLabel} ·
            ${mediaBadge}
          </p>
        </div>
        <div class="ad-item-actions">
          <button class="btn-edit" onclick="editProduct('${d.id}')">Edit</button>
          <button class="btn-toggle" onclick="toggleProduct('${d.id}', ${p.active})">${p.active ? "Disable" : "Enable"}</button>
          <button class="btn-delete" onclick="deleteProduct('${d.id}')">Delete</button>
        </div>`;
      list.appendChild(div);
    });
  });
}

window.resetProductForm = () => {
  $("productForm").reset();
  $("productId").value = "";
  $("productActive").checked = true;
  $("adProductFormTitle").textContent = "➕ Add New Product";
  $("productForm").querySelector(".btn-primary").textContent = "💾 Save Product";
};

window.editProduct = async (id) => {
  try {
    const snap = await getDoc(doc(db, "products", id));
    if (!snap.exists()) { toast("Product not found.", "error"); return; }
    const d = snap.data();
    
    // 1. Jaza fomu
    $("epProductId").value = id;
    $("epProductName").value = d.name || "";
    $("epProductPrice").value = formatMoney(d.price) || "";
    $("epProductDesc").value = d.description || "";
    $("epProductMediaUrl").value = d.mediaUrl || d.image || "";
    $("epProductColours").value = (d.colours || []).join(", ");
    $("epProductActive").checked = d.active !== false;
    
    // Gallery & External Link
    $("epProductGallery").value = (d.gallery || []).join("\n");
    $("epProductLink").value = d.link || "";
    
    // Shipping
    const shipType = d.shippingType || (d.shippingFee && d.shippingFee !== "Free" ? "paid" : "free");
    const shipRadio = document.querySelector(`input[name="epShippingType"][value="${shipType}"]`);
    if (shipRadio) shipRadio.checked = true;
    $("epShippingAmountWrap").classList.toggle("hidden", shipType !== "paid");
    $("epShippingAmount").value = shipType === "paid" ? (formatMoney(d.shippingFee) || "") : "";
    
    // Media Type
    const mediaType = d.mediaType || (d.video ? "video" : d.youtube ? "youtube" : "image");
    const mediaRadio = document.querySelector(`input[name="epMediaType"][value="${mediaType}"]`);
    if (mediaRadio) mediaRadio.checked = true;
    updateEpMediaField();
    
    // Preview na UI
    updateEpColourPreview();
    $("epProductDescPreview").innerHTML = formatDescription(d.description || "");
    
    // 2. Fungua Modal
    $("editProductModal").classList.add("active");
    document.body.style.overflow = "hidden";
    
  } catch (err) {
    console.error("editProduct error:", err);
    toast("Failed to load product details.", "error");
  }
};

window.closeEditProductModal = () => {
  $("editProductModal").classList.remove("active");
  document.body.style.overflow = "";
};

window.closeEditProductModal = () => {
  $("editProductModal").classList.remove("active");
  document.body.style.overflow = "";
};

$("editProductForm")?.addEventListener("submit", async (e) => {
  e.preventDefault();
  
  const btn = $("epSaveBtn");
  toggleButtonLoading(btn, true, "Inahifadhi...");
  
  const id = $("epProductId").value;
  const name = $("epProductName").value.trim();
  const price = formatMoney($("epProductPrice").value);
  const desc = $("epProductDesc").value;
  const mediaUrl = $("epProductMediaUrl").value.trim();
  const colours = $("epProductColours").value.split(",").map(c => c.trim()).filter(Boolean);
  const active = $("epProductActive").checked;
  
  // Pata Gallery na Link
  const gallery = ($("epProductGallery").value || "").split(/\r?\n/).map(u => u.trim()).filter(u => u && /^https?:\/\//i.test(u));
  const link = $("epProductLink").value.trim();
  
  const shipType = document.querySelector('input[name="epShippingType"]:checked').value;
  const shipFee = shipType === "paid" ? formatMoney($("epShippingAmount").value) : "Free";
  const mediaType = document.querySelector('input[name="epMediaType"]:checked').value;
  
  try {
    await updateDoc(doc(db, "products", id), {
      name,
      price,
      description: desc,
      mediaUrl,
      image: mediaType === "image" ? mediaUrl : "",
      video: mediaType === "video" ? mediaUrl : "",
      youtube: mediaType === "youtube" ? mediaUrl : "",
      mediaType,
      colours,
      gallery,
      link,
      active,
      shippingType: shipType,
      shippingFee: shipFee
    });
    
    toast("✅ Product updated successfully!", "success");
    closeEditProductModal();
    
  } catch (err) {
    console.error("Update error:", err);
    toast("Failed to save changes.", "error");
  } finally {
    toggleButtonLoading(btn, false);
  }
});

// Toggle shipping amount in Edit Modal
document.querySelectorAll('input[name="epShippingType"]').forEach(r => {
  r.addEventListener("change", () => {
    const isPaid = document.querySelector('input[name="epShippingType"]:checked').value === "paid";
    $("epShippingAmountWrap").classList.toggle("hidden", !isPaid);
    if (!isPaid) $("epShippingAmount").value = "";
  });
});

window.deleteProduct = async (id) => {
  if (!confirm("Delete this product permanently?")) return;
  try {
    await deleteDoc(doc(db, "products", id));
    toast("Product deleted.", "success");
  } catch (e) { toast("Delete failed.", "error"); }
};

// ============================================================
// PRODUCT CARD — toggle inline details on mobile
// ============================================================
window.toggleProductDetails = (productId, btn) => {
  const card = document.querySelector(`.product-card[data-product-id="${productId}"]`);
  if (!card) return;
  
  const desc = card.querySelector(".product-desc-wrap");
  const isOpen = desc.classList.toggle("open");
  
  const label = btn.querySelector(".label");
  const arrow = btn.querySelector(".arrow");
  if (label) label.textContent = isOpen ? "Hide Details" : "More Details";
  if (arrow) arrow.textContent = isOpen ? "▴" : "▾";
};

window.resetProductForm = () => {
  $("productForm").reset();
  $("productId").value = "";
  $("productActive").checked = true;
  $("shippingAmountWrap").classList.add("hidden");
  $("shippingAmount").value = "";
  $("colourPreview").innerHTML = "";
  $("galleryPreview").innerHTML = "";
  $("adProductFormTitle").textContent = "➕ Add New Product";
  const btn = $("productForm").querySelector(".btn-primary");
  if (btn) btn.textContent = "💾 Save Product";
};

window.deleteProduct = async (id) => {
  if (confirm("Delete this product?")) await deleteDoc(doc(db, "products", id));
};
window.toggleProduct = async (id, cur) => {
  await updateDoc(doc(db, "products", id), { active: !cur });
};

// ---- SLIDES ADMIN ----
function setupSlidesAdmin() {
  const form = $("slideForm");
  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    const id = $("slideId").value;
    const data = {
      title: $("slideTitle").value.trim(),
      price: $("slidePrice").value.trim(),
      image: $("slideImage").value.trim(),
      video: $("slideVideo").value.trim(),
      description: $("slideDesc").value.trim(),
      active: $("slideActive").checked
    };
    try {
      if (id) {
        await updateDoc(doc(db, "slides", id), data);
        toast("Slide updated.", "success");
      } else {
        await addDoc(collection(db, "slides"), data);
        toast("Slide added.", "success");
      }
      resetSlideForm();
    } catch (err) {
      console.error(err);
      toast("Failed to save slide.", "error");
    }
  });
  
  onSnapshot(collection(db, "slides"), (snap) => {
    const list = $("adminSlideList");
    list.innerHTML = "";
    if (snap.empty) {
      list.innerHTML = '<p class="ud-empty">No slides yet. Add your first one above.</p>';
      return;
    }
    snap.forEach(d => {
      const s = d.data();
      const div = document.createElement("div");
      div.className = "ad-item";
      div.innerHTML = `
        <img class="ad-item-thumb" src="${s.image || ''}" alt="">
        <div class="ad-item-body">
          <h5>
            ${s.title}
            <span class="ad-badge ${s.active ? 'on' : 'off'}">${s.active ? 'Active' : 'Inactive'}</span>
          </h5>
          <p><span class="price">${s.price}</span> · ${s.description?.slice(0, 50) || ""}${s.description?.length > 50 ? "…" : ""}</p>
        </div>
        <div class="ad-item-actions">
          <button class="btn-edit" onclick="editSlide('${d.id}')">Edit</button>
          <button class="btn-toggle" onclick="toggleSlide('${d.id}', ${s.active})">${s.active ? "Disable" : "Enable"}</button>
          <button class="btn-delete" onclick="deleteSlide('${d.id}')">Delete</button>
        </div>`;
      list.appendChild(div);
    });
  });
}

window.resetSlideForm = () => {
  $("slideForm").reset();
  $("slideId").value = "";
  $("slideActive").checked = true;
  $("adSlideFormTitle").textContent = "➕ Add New Slide";
  $("slideForm").querySelector(".btn-primary").textContent = "💾 Save Slide";
};

window.deleteSlide = async (id) => {
  if (!confirm("Delete this slide permanently?")) return;
  try {
    await deleteDoc(doc(db, "slides", id));
    toast("Slide deleted.", "success");
  } catch (e) { toast("Delete failed.", "error"); }
};

window.toggleSlide = async (id, cur) => {
  try {
    await updateDoc(doc(db, "slides", id), { active: !cur });
    toast(`Slide ${!cur ? "activated" : "deactivated"}.`, "success");
  } catch (e) { toast("Update failed.", "error"); }
};

// ============================================================
// ABOUT & CONTACT ADMIN
// ============================================================
function setupAboutContactAdmin() {
  // ============================================================
  // ABOUT (unchanged)
  // ============================================================
  const aboutForm = document.getElementById("aboutForm");
  if (aboutForm) {
    aboutForm.addEventListener("submit", async (e) => {
      e.preventDefault();
      const id          = document.getElementById("aboutId").value;
      const title       = document.getElementById("aboutTitleInput").value.trim();
      const description = document.getElementById("aboutDescInput").value.trim();
      const image       = document.getElementById("aboutImageInput").value.trim();
      const active      = document.getElementById("aboutActiveInput").checked;

      if (!title || !description) {
        toast("Title and description are required.", "warning");
        return;
      }
      const data = { title, description, image, active, updatedAt: serverTimestamp() };
      try {
        if (id) {
          await updateDoc(doc(db, "aboutItems", id), data);
          toast("About item updated.", "success");
        } else {
          data.createdAt = serverTimestamp();
          await addDoc(collection(db, "aboutItems"), data);
          toast("About item added.", "success");
        }
        resetAboutForm();
      } catch (err) {
        console.error(err);
        toast("Save failed: " + (err.code || err.message), "error");
      }
    });
  }

  onSnapshot(collection(db, "aboutItems"), (snap) => {
    const list = document.getElementById("adminAboutList");
    if (!list) return;
    list.innerHTML = "";
    const cnt = document.getElementById("adAboutCount");
    if (cnt) cnt.textContent = snap.size;
    if (snap.empty) {
      list.innerHTML = '<p class="ud-empty">No About items yet.</p>';
      return;
    }
    snap.forEach(d => {
      const a = d.data();
      const div = document.createElement("div");
      div.className = "ad-item";
      div.innerHTML = `
        ${a.image ? `<img class="ad-item-thumb" src="${a.image}" alt="">` : ""}
        <div class="ad-item-body">
          <h5>${a.title} <span class="ad-badge ${a.active ? 'on' : 'off'}">${a.active ? 'Active' : 'Inactive'}</span></h5>
          <p>${(a.description || "").slice(0, 80)}${a.description?.length > 80 ? "…" : ""}</p>
        </div>
        <div class="ad-item-actions">
          <button class="btn-edit" onclick="editAbout('${d.id}')">Edit</button>
          <button class="btn-toggle" onclick="toggleAbout('${d.id}', ${a.active})">${a.active ? "Disable" : "Enable"}</button>
          <button class="btn-delete" onclick="deleteAbout('${d.id}')">Delete</button>
        </div>`;
      list.appendChild(div);
    });
  });

  // ============================================================
  // CONTACT ITEMS (new)
  // ============================================================
  const contactItemForm = document.getElementById("contactItemForm");
  const typeRadios      = document.querySelectorAll('input[name="contactType"]');

  typeRadios.forEach(r => {
    r.addEventListener("change", updateContactFormFields);
  });

  // ============================================================
// CONTACT FORM — SAVE with auto-fill for next entry
// ============================================================
if (contactItemForm) {
  contactItemForm.addEventListener("submit", async (e) => {
    e.preventDefault();

    const id       = document.getElementById("contactId").value;
    const type     = document.querySelector('input[name="contactType"]:checked').value;
    const platform = type === "social" ? document.getElementById("contactPlatform").value : "";
    const label    = document.getElementById("contactLabelInput").value.trim();
    const value    = document.getElementById("contactValueInput").value.trim();
    const icon     = document.getElementById("contactIconInput").value.trim();
    const active   = document.getElementById("contactActiveInput").checked;

    if (!label || !value) {
      toast("Label and value are required.", "warning");
      return;
    }

    const data = {
      type, platform, label, value, icon, active,
      updatedAt: serverTimestamp()
    };

    try {
      if (id) {
        await updateDoc(doc(db, "contacts", id), data);
        toast("Contact updated.", "success");
        // After EDIT, fully reset back to add-new mode
        resetContactForm();
      } else {
        data.createdAt = serverTimestamp();
        data.order = Date.now();
        await addDoc(collection(db, "contacts"), data);
        toast("Contact added.", "success");
        // After ADD, keep type/platform/label for fast re-entry
        keepContactFormForNext(type, platform, label);
      }
    } catch (err) {
      console.error(err);
      toast("Save failed: " + (err.code || err.message), "error");
    }
  });
}

  onSnapshot(collection(db, "contacts"), (snap) => {
    const list = document.getElementById("adminContactList");
    if (!list) return;
    list.innerHTML = "";
    const cnt = document.getElementById("adContactCount");
    if (cnt) cnt.textContent = snap.size;

    if (snap.empty) {
      list.innerHTML = '<p class="ud-empty">No contact items yet. Add your first one above.</p>';
      return;
    }

    snap.forEach(d => {
      const c = d.data();
      const icon = c.icon || defaultContactIcon(c);
      const div = document.createElement("div");
      div.className = "ad-item";
      div.innerHTML = `
        <div class="contact-icon" style="width:44px;height:44px;border-radius:50%;background:#f0f9ff;display:flex;align-items:center;justify-content:center;font-size:1.2rem;">${icon}</div>
        <div class="ad-item-body">
          <h5>${c.label} <span class="ad-badge ${c.active ? 'on' : 'off'}">${c.active ? 'Active' : 'Inactive'}</span></h5>
          <p>${c.value}${c.platform ? ` · ${c.platform}` : ""}</p>
        </div>
        <div class="ad-item-actions">
          <button class="btn-edit" onclick="editContact('${d.id}')">Edit</button>
          <button class="btn-toggle" onclick="toggleContact('${d.id}', ${c.active})">${c.active ? "Disable" : "Enable"}</button>
          <button class="btn-delete" onclick="deleteContact('${d.id}')">Delete</button>
        </div>`;
      list.appendChild(div);
    });
  });

  // ============================================================
  // MAP URL (separate)
  // ============================================================
  const mapForm = document.getElementById("contactMapForm");
  if (mapForm) {
    mapForm.addEventListener("submit", async (e) => {
      e.preventDefault();
      const mapUrl = document.getElementById("contactMapInput").value.trim();
      try {
        await setDoc(doc(db, "settings", "contact"), { mapUrl, updatedAt: serverTimestamp() }, { merge: true });
        toast("Map location saved.", "success");
      } catch (err) {
        console.error(err);
        toast("Failed to save map.", "error");
      }
    });

    onSnapshot(doc(db, "settings", "contact"), (d) => {
      if (d.exists() && document.getElementById("contactMapInput")) {
        document.getElementById("contactMapInput").value = d.data().mapUrl || "";
      }
    });
  }
}

// ---- Update contact form fields when type changes ----
function updateContactFormFields() {
  const type = document.querySelector('input[name="contactType"]:checked')?.value || "phone";
  const platformWrap  = document.getElementById("socialPlatformWrap");
  const labelField    = document.getElementById("contactLabelField");
  const labelInput    = document.getElementById("contactLabelInput");
  const valueField    = document.getElementById("contactValueField");
  const valueInput    = document.getElementById("contactValueInput");
  const iconHint      = document.getElementById("contactIconHint");

  if (!labelInput || !valueInput) return;

  // Reset toggles
  platformWrap.classList.add("hidden");

  if (type === "phone") {
    labelField.textContent = "Label";
    labelInput.placeholder = "e.g. Call Us";
    valueField.textContent = "Phone Number";
    valueInput.placeholder = "e.g. +255 700 000 000";
    iconHint.textContent = "Leave blank to use 📞 automatically";
  } else if (type === "email") {
    labelField.textContent = "Label";
    labelInput.placeholder = "e.g. Email Us";
    valueField.textContent = "Email Address";
    valueInput.placeholder = "e.g. info@business.com";
    iconHint.textContent = "Leave blank to use ✉️ automatically";
  } else if (type === "social") {
    platformWrap.classList.remove("hidden");
    labelField.textContent = "Label";
    labelInput.placeholder = "e.g. Follow Us";
    valueField.textContent = "Link URL";
    valueInput.placeholder = "e.g. https://instagram.com/yourbusiness";
    iconHint.textContent = "Leave blank to use the platform's icon automatically";
  } else {
    // other
    labelField.textContent = "Label";
    labelInput.placeholder = "e.g. Working Hours";
    valueField.textContent = "Value";
    valueInput.placeholder = "e.g. Mon–Sat · 8am–6pm";
    iconHint.textContent = "Paste an emoji, HTML entity, or <i class=\"fa fa-...\"></i>";
  }
}

// ---- Build clickable link for a contact item ----
function buildContactLink(c) {
  if (c.type === "phone") return `tel:${c.value.replace(/[^\d+]/g, "")}`;
  if (c.type === "email") return `mailto:${c.value}`;
  if (c.type === "social" || c.type === "other") {
    if (/^https?:\/\//i.test(c.value)) return c.value;
  }
  return "#";
}

// ---- Reset contact form ----
window.resetContactForm = () => {
  const form = document.getElementById("contactItemForm");
  if (form) form.reset();
  const idEl = document.getElementById("contactId");
  if (idEl) idEl.value = "";
  document.querySelector('input[name="contactType"][value="phone"]').checked = true;
  document.getElementById("contactActiveInput").checked = true;
  const title = document.getElementById("adContactFormTitle");
  if (title) title.textContent = "➕ Add Contact Item";
  const btn = document.querySelector("#contactItemForm .btn-primary");
  if (btn) btn.textContent = "💾 Save Contact";
  updateContactFormFields();
};

// ---- Edit contact ----
window.editContact = async (id) => {
  try {
    const snap = await getDoc(doc(db, "contacts", id));
    if (!snap.exists()) { toast("Not found.", "error"); return; }
    const c = snap.data();

    document.getElementById("contactId").value = id;
    document.querySelector(`input[name="contactType"][value="${c.type || 'phone'}"]`).checked = true;
    document.getElementById("contactLabelInput").value = c.label || "";
    document.getElementById("contactValueInput").value = c.value || "";
    document.getElementById("contactIconInput").value  = c.icon || "";
    document.getElementById("contactActiveInput").checked = c.active !== false;

    if (c.type === "social" && c.platform) {
      document.getElementById("contactPlatform").value = c.platform;
    }

    updateContactFormFields();

    document.getElementById("adContactFormTitle").textContent = "✏️ Edit Contact Item";
    const btn = document.querySelector("#contactItemForm .btn-primary");
    if (btn) btn.textContent = "💾 Update Contact";

    adGo("contact");
    document.getElementById("contactItemForm").scrollIntoView({ behavior: "smooth", block: "start" });
    toast("Editing: " + c.label, "info", 2000);
  } catch (err) {
    console.error(err);
    toast("Load failed.", "error");
  }
};

// ============================================================
// KEEP CONTACT FORM READY FOR NEXT ENTRY
// After saving, keep type + platform + label pre-filled so the
// admin can add another entry of the same kind quickly.
// ============================================================
window.keepContactFormForNext = (type, platform, label) => {
  // 1. Clear the hidden ID (so the next save creates a NEW doc)
  const idEl = document.getElementById("contactId");
  if (idEl) idEl.value = "";

  // 2. Keep the selected type
  const typeRadio = document.querySelector(`input[name="contactType"][value="${type}"]`);
  if (typeRadio) typeRadio.checked = true;

  // 3. Keep the platform if social
  if (type === "social" && platform) {
    const platSel = document.getElementById("contactPlatform");
    if (platSel) platSel.value = platform;
  }

  // 4. Keep the label, clear the value
  const labelEl = document.getElementById("contactLabelInput");
  const valueEl = document.getElementById("contactValueInput");
  const iconEl  = document.getElementById("contactIconInput");

  if (labelEl) {
    labelEl.value = "";                       // clear
    labelEl.placeholder = label + " (next)";  // hint
    labelEl.dataset.lastLabel = label;
  }
  if (valueEl) valueEl.value = "";
  if (iconEl)  iconEl.value  = "";

  // 5. Keep the Active checkbox checked
  const activeEl = document.getElementById("contactActiveInput");
  if (activeEl) activeEl.checked = true;

  // 6. Update form field labels + hints for the current type
  if (typeof updateContactFormFields === "function") {
    updateContactFormFields();
  }

  // 7. Restore form title to "Add" (in case it was edit mode)
  const titleEl = document.getElementById("adContactFormTitle");
  if (titleEl) titleEl.textContent = "➕ Add Contact Item";

  // 8. Reset submit button text
  const btn = document.querySelector("#contactItemForm .btn-primary");
  if (btn) btn.textContent = "💾 Save Contact";

  // 9. Auto-focus the value input (unless on mobile where it pops keyboard abruptly)
  if (valueEl && window.innerWidth >= 900) {
    valueEl.focus();
  }

  // 10. Scroll form into view
  const formEl = document.getElementById("contactItemForm");
  if (formEl) formEl.scrollIntoView({ behavior: "smooth", block: "nearest" });
};

// ---- Toggle active ----
window.toggleContact = async (id, cur) => {
  try {
    await updateDoc(doc(db, "contacts", id), { active: !cur });
    toast(`Contact ${!cur ? "activated" : "deactivated"}.`, "success");
  } catch (err) { toast("Update failed.", "error"); }
};

// ---- Delete ----
window.deleteContact = async (id) => {
  if (!confirm("Delete this contact item permanently?")) return;
  try {
    await deleteDoc(doc(db, "contacts", id));
    toast("Contact deleted.", "success");
  } catch (err) { toast("Delete failed.", "error"); }
};


// ============================================================
// Small action hint shown under each card
// ============================================================
function actionHint(c) {
  if (c.type === "phone") return "Tap to call";
  if (c.type === "email") return "Tap to email";
  if (c.type === "social") return "Tap to open";
  if (/^https?:\/\//i.test(c.value || "")) return "Tap to open";
  return "Tap to copy";
}

// ============================================================
// Fallbacks (in case main helpers are missing)
// ============================================================
function fallbackContactIcon(c) {
  if (c.icon) return c.icon;
  if (c.type === "phone") return "📞";
  if (c.type === "email") return "✉️";
  if (c.type === "social") {
    const map = {
      facebook: "📘", instagram: "📷", whatsapp: "💬", tiktok: "🎵",
      twitter: "🐦", youtube: "▶️", linkedin: "💼", telegram: "✈️",
      snapchat: "👻", pinterest: "📌", other: "🔗"
    };
    return map[c.platform] || "🔗";
  }
  return "🔧";
}



function fallbackContactLink(c) {
  if (c.type === "phone") return "tel:" + String(c.value || "").replace(/[^\d+]/g, "");
  if (c.type === "email") return "mailto:" + c.value;
  if (/^https?:\/\//i.test(c.value || "")) return c.value;
  return "#";
}

// ---- About form reset ----
window.resetAboutForm = () => {
  const form = document.getElementById("aboutForm");
  if (form) form.reset();
  const idEl = document.getElementById("aboutId");
  if (idEl) idEl.value = "";
  const activeEl = document.getElementById("aboutActiveInput");
  if (activeEl) activeEl.checked = true;
  const titleEl = document.getElementById("adAboutFormTitle");
  if (titleEl) titleEl.textContent = "➕ Add About Item";
  const btn = document.querySelector("#aboutForm .btn-primary");
  if (btn) btn.textContent = "💾 Save Item";
};

window.editAbout = async (id) => {
  try {
    const snap = await getDoc(doc(db, "aboutItems", id));
    if (!snap.exists()) { toast("Item not found.", "error"); return; }
    const a = snap.data();
    
    // Tumia if-checks au Optional Chaining (?.)
    const idEl = document.getElementById("aboutId");
    if (idEl) idEl.value = id;
    
    const titleEl = document.getElementById("aboutTitleInput");
    if (titleEl) titleEl.value = a.title || "";
    
    const descEl = document.getElementById("aboutDescInput");
    if (descEl) descEl.value = a.description || "";
    
    const imgEl = document.getElementById("aboutImageInput");
    if (imgEl) imgEl.value = a.image || "";
    
    const linkEl = document.getElementById("aboutLinkInput");
    if (linkEl) linkEl.value = a.link || a.url || "";
    
    const orderEl = document.getElementById("aboutOrderInput");
    if (orderEl) orderEl.value = a.order ?? 1;
    
    const activeEl = document.getElementById("aboutActiveInput");
    if (activeEl) activeEl.checked = a.active !== false;
    
    // Update UI
    const formTitle = document.getElementById("adAboutFormTitle");
    if (formTitle) formTitle.textContent = "✏️ Edit About Item";
    
    const btn = document.querySelector("#aboutForm .btn-primary");
    if (btn) btn.textContent = "💾 Update Item";
    
    if (typeof adGo === "function") adGo("about");
    
    const formEl = document.getElementById("aboutForm");
    if (formEl) formEl.scrollIntoView({ behavior: "smooth", block: "start" });
    
    toast("Editing: " + (a.title || "item"), "info", 2000);
    
    // Update preview (kama ipo)
    if (descEl && document.getElementById("aboutDescPreview")) {
      descEl.dispatchEvent(new Event("input"));
    }
    
  } catch (err) {
    console.error(err);
    toast("Failed to load item.", "error");
  }
};

// ---- Toggle active ----
window.toggleAbout = async (id, cur) => {
  try {
    await updateDoc(doc(db, "aboutItems", id), { active: !cur });
    toast(`Item ${!cur ? "activated" : "deactivated"}.`, "success");
  } catch (err) {
    toast("Update failed.", "error");
  }
};

// ---- Delete item ----
window.deleteAbout = async (id) => {
  if (!confirm("Delete this About item permanently?")) return;
  try {
    await deleteDoc(doc(db, "aboutItems", id));
    toast("Item deleted.", "success");
  } catch (err) {
    toast("Delete failed.", "error");
  }
};


// ============================================================
// SUPERADMIN DASHBOARD
// ============================================================
function renderSuperAdmin() {
  // Users list with role management
  onSnapshot(collection(db, "users"), (snap) => {
    const list = $("userManagementList");
    list.innerHTML = "";
    let count = 0;
    snap.forEach(d => {
      count++;
      const u = d.data();
      const div = document.createElement("div");
      div.className = "admin-item";
      div.innerHTML = `
        <span>${u.username} (${u.role}) — ${u.phone}</span>
        <div class="actions">
          <select onchange="changeUserRole('${d.id}', this.value)" style="padding:0.4rem;border-radius:6px;">
            <option value="user" ${u.role === "user" ? "selected" : ""}>User</option>
            <option value="admin" ${u.role === "admin" ? "selected" : ""}>Admin</option>
            <option value="superadmin" ${u.role === "superadmin" ? "selected" : ""}>Superadmin</option>
          </select>
          <button class="btn-toggle" onclick="toggleUserActive('${d.id}', ${u.active !== false})">${u.active !== false ? "Deactivate" : "Activate"}</button>
        </div>`;
      list.appendChild(div);
    });
    $("statUsers").textContent = count;
  });

  onSnapshot(collection(db, "products"), (s) => $("statProducts").textContent = s.size);
  onSnapshot(collection(db, "slides"), (s) => $("statSlides").textContent = s.size);
}

window.changeUserRole = async (uid, role) => {
  await updateDoc(doc(db, "users", uid), { role });
  toast(`Role updated to ${role}.`, "success");
};
window.toggleUserActive = async (uid, cur) => {
  await updateDoc(doc(db, "users", uid), { active: !cur });
};

function loadPublicProducts() {
  const container = $("productContainer");
  if (!container) return;
  
  const q = query(collection(db, "products"), where("active", "==", true));
  onSnapshot(q, (snap) => {
    container.innerHTML = ""; // Futa kadi zote za zamani kabla ya kuweka mpya
    if (snap.empty) {
      container.innerHTML = "<p style='text-align:center;grid-column:1/-1'>No products available yet.</p>";
      return;
    }
    snap.forEach(d => renderProduct({ id: d.id, ...d.data() }));
  });
}

function renderProduct(product) {
  const container = $("productContainer");
  if (!container) return;
  
  const card = document.createElement("div");
  card.className = "product-card";
  card.dataset.productId = product.id;
  
  // Media
  let mediaHtml = "";
  const type = product.mediaType || (product.video ? "video" : product.youtube ? "youtube" : "image");
  const url = product.mediaUrl || product.image || product.video || product.youtube;
  
  if (type === "youtube") {
    const ytId = extractYoutubeId(url);
    mediaHtml = ytId ? `<iframe class="product-yt" src="https://www.youtube.com/embed/${ytId}" frameborder="0" allowfullscreen></iframe>` : `<img src="" alt="${escapeHtml(product.name)}">`;
  } else if (type === "video") {
    mediaHtml = `<video src="${url}" autoplay muted loop playsinline></video>`;
  } else {
    mediaHtml = `<img src="${url}" alt="${escapeHtml(product.name)}" loading="lazy">`;
  }
  
  const shipLabel = product.shippingType === "free" ? "🆓 Free Shipping" : product.shippingFee ? `🚚 Shipping: ${product.shippingFee}` : "";
  const coloursList = (product.colours || []).map(c => String(c).trim()).filter(Boolean);
  const hasLink = /^https?:\/\//i.test(product.link || "");
  
  // ============================================================
  // TAKWIMU (STATS)
  // ============================================================
  const stats = product.stats || { interested: 0, addedToCart: 0, orders: 0 };
  
  const isAdminUser = currentRole === "admin" || currentRole === "superadmin";
  
  let actionButtonsHtml = "";
  
  if (isAdminUser) {
    actionButtonsHtml = `
      <div class="product-actions admin-actions" style="margin-top: 10px; border-top: 1px dashed #cbd5e1; padding-top: 10px; display: flex; gap: 5px;">
        <button class="btn-edit" onclick="editProduct('${product.id}')" style="flex:1; background:#0ea5e9; color:#fff; border:none; padding:6px; border-radius:6px; cursor:pointer;">✏️ Edit</button>
        <button class="btn-toggle" onclick="toggleProduct('${product.id}', ${product.active})" style="flex:1; background:#f59e0b; color:#fff; border:none; padding:6px; border-radius:6px; cursor:pointer;">${product.active ? "🚫 Disable" : "✅ Enable"}</button>
        <button class="btn-delete" onclick="deleteProduct('${product.id}')" style="flex:1; background:#ef4444; color:#fff; border:none; padding:6px; border-radius:6px; cursor:pointer;">🗑️ Delete</button>
      </div>
    `;
  } else {
    actionButtonsHtml = `
      <div class="product-actions" style="margin-top: auto; display: flex; gap: 5px;">
        <button class="btn-add-cart" onclick='openProductModalById("${product.id}", "cart")' style="flex:1;">🛒 Add to Cart</button>
        <button class="btn-place-order" onclick='openProductModalById("${product.id}", "order")' style="flex:1;">⚡ Place Order</button>
      </div>
    `;
  }
  
  card.innerHTML = `
    <div class="product-media">
      ${mediaHtml}
      ${coloursList.length > 1 ? `<span class="product-badge">${coloursList.length} colours</span>` : ""}
    </div>

    <div class="product-info">
      <h3>${escapeHtml(product.name)}</h3>
      <p class="price">${product.price}</p>
      
<!-- SEHEMU YA TAKWIMU (STATS) -->
<div class="product-stats-row">
  <span title="Watu walioiangalia"><i class="fas fa-eye"></i> ${stats.interested || 0}</span>
  <span title="Walioweka kwenye Cart"><i class="fas fa-shopping-cart"></i> ${stats.addedToCart || 0}</span>
  <span title="Walioweka Order"><i class="fas fa-bolt"></i> ${stats.orders || 0}</span>
</div>

      ${shipLabel ? `<p class="ship-tag">${shipLabel}</p>` : ""}
      
      ${!isAdminUser && coloursList.length ? `
        <div class="colour-strip" data-product-colour="${product.id}">
          ${coloursList.map(c => `<button type="button" class="colour-dot" data-colour="${escapeHtml(c)}" title="${escapeHtml(c)}" style="background:${colourToCss(c)}"></button>`).join("")}
        </div>` : ""}

      <div class="product-desc-wrap" data-desc-id="${product.id}">
        <div class="product-desc formatted">${formatDescription(product.description || "")}</div>
      </div>

      <button type="button" class="btn-more-details" onclick="toggleProductDetails('${product.id}', this)">
        <span class="label">More Details</span><span class="arrow">▾</span>
      </button>

      ${actionButtonsHtml}

      ${hasLink ? `<a class="product-ext-link" href="${product.link}" target="_blank" rel="noopener noreferrer">🔗 More info</a>` : ""}
    </div>
  `;
  
  if (!isAdminUser) {
    card.querySelectorAll(".colour-dot").forEach(dot => {
      dot.addEventListener("click", (e) => {
        e.stopPropagation();
        openProductModalById(product.id, "cart", dot.dataset.colour);
      });
    });
  }
  
  container.appendChild(card);
}

let _allPublicProducts = [];
onSnapshot(query(collection(db, "products"), where("active", "==", true)), (snap) => {
  _allPublicProducts = [];
  snap.forEach(d => _allPublicProducts.push({ id: d.id, ...d.data() }));
});

window.openProductModalById = (id, intent, colour) => {
  const p = _allPublicProducts.find(x => x.id === id);
  if (!p) return;
  
  // ============================================================
  // ONGEZA TAKWIMU YA "INTERESTED"
  // ============================================================
  try {
    updateDoc(doc(db, "products", id), {
      "stats.interested": increment(1)
    });
  } catch (e) { console.error("Stats update error:", e); }
  
  openProductModal(p, intent, colour);
};
let _modalProduct    = null;
let _modalColour     = "";
let _modalGalleryIdx = 0;

window.openProductModal = (product, intent, preselectColour) => {
  _modalProduct = product;
  _modalColour = "";
  _modalGalleryIdx = 0;

  // ---------- Basic fields ----------
  $("modalTitle").textContent = product.name;
  $("modalPrice").textContent = product.price;

  const shipTag = $("modalShipTag");
  if (product.shippingType === "free") {
    shipTag.textContent = "🆓 Free Shipping";
    shipTag.style.display = "inline-block";
  } else if (product.shippingFee) {
    shipTag.textContent = `🚚 Shipping: ${product.shippingFee}`;
    shipTag.style.display = "inline-block";
  } else {
    shipTag.style.display = "none";
  }

  // ---------- Description ----------
  $("modalDesc").innerHTML = formatDescription(product.description || "");

  // ---------- External link ----------
  const ext = $("modalExtLink");
  if (/^https?:\/\//i.test(product.link || "")) {
    ext.href = product.link;
    ext.classList.remove("hidden");
  } else {
    ext.classList.add("hidden");
  }

  // ---------- Gallery ----------
  const gallery = [];
  const mainImg = product.mediaUrl || product.image || "";
  if (mainImg) gallery.push(mainImg);
  (product.gallery || []).forEach(g => {
    if (g && !gallery.includes(g)) gallery.push(g);
  });

  renderModalMedia(product, gallery, 0);

  // ---------- Colours ----------
  const colours = (product.colours || []).map(c => String(c).trim()).filter(Boolean);
  const colourWrap = $("modalColourWrap");
  const colourBox = $("modalColours");
  colourBox.innerHTML = "";

  if (colours.length > 0) {
    colourWrap.classList.remove("hidden");
    colours.forEach((c, i) => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "modal-colour-btn";
      btn.dataset.colour = c;
      btn.innerHTML = `
        <span class="dot" style="background:${colourToCss(c)}"></span>
        <span class="name">${escapeHtml(c)}</span>
      `;
      btn.addEventListener("click", () => selectModalColour(c, btn));
      colourBox.appendChild(btn);
    });

    // Preselect colour
    const initial = preselectColour && colours.includes(preselectColour)
      ? preselectColour
      : colours[0];
    const firstBtn = colourBox.querySelector(`[data-colour="${CSS.escape(initial)}"]`);
    if (firstBtn) selectModalColour(initial, firstBtn);
  } else {
    colourWrap.classList.add("hidden");
    $("modalColourSelected").textContent = "";
    _modalColour = "";
  }

  // ---------- Reset qty ----------
  setModalQty(1);

  // ---------- Buttons ----------
  $("modalAddCart").onclick = () => addToCart(product.id, _modalQty, _modalColour);
  $("modalPlaceOrder").onclick = () => placeOrder(product.id, _modalQty, _modalColour);

  // ---------- Highlight the tapped button ----------
  $("modalAddCart").classList.toggle("pulse-highlight", intent === "cart");
  $("modalPlaceOrder").classList.toggle("pulse-highlight", intent === "order");

  $("productModal").classList.add("active");
  document.body.style.overflow = "hidden";
};

// ---------- Gallery renderer ----------
function renderModalMedia(product, gallery, idx) {
  const img = $("modalImage");
  const vid = $("modalVideo");
  const wrap = document.querySelector(".modal-media");
  wrap.querySelector(".modal-yt")?.remove();

  const type = product.mediaType || (product.video ? "video" : product.youtube ? "youtube" : "image");
  const mainUrl = product.mediaUrl || product.image || product.video || product.youtube;

  img.style.display = "none";
  vid.style.display = "none";
  vid.pause();
  vid.src = "";

  // Show main media only when gallery index is 0 and mediaType isn't plain image with gallery
  if (idx === 0) {
    if (type === "youtube") {
      const ytId = extractYoutubeId(mainUrl);
      if (ytId) {
        const iframe = document.createElement("iframe");
        iframe.className = "modal-yt";
        iframe.src = `https://www.youtube.com/embed/${ytId}?autoplay=1`;
        iframe.allow = "accelerometer; autoplay; encrypted-media; gyroscope; picture-in-picture";
        iframe.allowFullscreen = true;
        iframe.style.cssText =
          "width:100%;aspect-ratio:16/9;border:none;border-radius:8px;margin-bottom:1rem;";
        wrap.appendChild(iframe);
      }
    } else if (type === "video") {
      vid.style.display = "block";
      vid.src = mainUrl;
      vid.play().catch(() => {});
    } else {
      img.style.display = "block";
      img.src = mainUrl;
    }
  } else {
    img.style.display = "block";
    img.src = gallery[idx] || mainUrl;
  }

  // ---------- Thumbnail strip ----------
  const strip = $("modalGallery");
  strip.innerHTML = "";
  if (gallery.length > 1) {
    gallery.forEach((url, i) => {
      const t = document.createElement("img");
      t.src = url;
      t.className = "modal-thumb" + (i === idx ? " active" : "");
      t.addEventListener("click", () => renderModalMedia(product, gallery, i));
      strip.appendChild(t);
    });
  }
}

// ---------- Colour selection ----------
function selectModalColour(colour, btn) {
  _modalColour = colour;
  document.querySelectorAll(".modal-colour-btn").forEach(b => {
    b.classList.toggle("selected", b === btn);
  });
  $("modalColourSelected").textContent = "Selected: " + colour;
}

window.selectModalColour = selectModalColour;

// ---------- Update closeProductModal ----------
window.closeProductModal = () => {
  $("productModal").classList.remove("active");
  const vid = $("modalVideo");
  if (vid) { vid.pause(); vid.src = ""; }
  document.querySelectorAll(".modal-yt").forEach(el => el.remove());
  document.body.style.overflow = "";
};

window.closeProductModal = () => {
  $("productModal").classList.remove("active");
  const vid = $("modalVideo");
  if (vid) { vid.pause(); vid.src = ""; }
  document.querySelectorAll(".modal-yt").forEach(el => el.remove());
};

// View toggle
$("gridViewBtn")?.addEventListener("click", () => {
  currentView = "grid";
  $("productContainer").className = "product-grid";
  const sr = document.getElementById("searchResults");
  if (sr) sr.className = "product-grid";
  $("gridViewBtn").classList.add("active");
  $("listViewBtn").classList.remove("active");
});

$("listViewBtn")?.addEventListener("click", () => {
  currentView = "list";
  $("productContainer").className = "product-list";
  const sr = document.getElementById("searchResults");
  if (sr) sr.className = "product-list";
  $("listViewBtn").classList.add("active");
  $("gridViewBtn").classList.remove("active");
});

// ============================================================
// PUBLIC SITE — SLIDES
// ============================================================
function loadSlides() {
  const q = query(collection(db, "slides"), where("active", "==", true));
  onSnapshot(q, (snap) => {
    slides = [];
    snap.forEach(d => slides.push({ id: d.id, ...d.data() }));
    renderSlides();
    startAutoSlide();
  });
}

function renderSlides() {
  const container = $("slideshow");
  const dots = $("slideDots");
  if (!container) return;
  container.innerHTML = "";
  dots.innerHTML = "";
  if (!slides.length) {
    container.innerHTML = "<div class='slide active'><div class='slide-info'><h2>Welcome</h2></div></div>";
    return;
  }
  slides.forEach((slide, i) => {
    const div = document.createElement("div");
    div.className = "slide" + (i === 0 ? " active" : "");
    div.innerHTML = `
      ${slide.video
        ? `<video src="${slide.video}" autoplay muted loop playsinline></video>`
        : `<img src="${slide.image}" alt="${slide.title}">`}
      <div class="slide-info">
        <h2>${slide.title}</h2>
        <p class="price-tag">${slide.price}</p>
        <button class="btn-order" onclick='openSlideModalById("${slide.id}")'>More Details</button>
      </div>`;
    container.appendChild(div);

    const dot = document.createElement("span");
    dot.className = "dot" + (i === 0 ? " active" : "");
    dot.onclick = () => goToSlide(i);
    dots.appendChild(dot);
  });
  currentSlide = 0;
}

window.changeSlide = (dir) => {
  if (!slides.length) return;
  currentSlide = (currentSlide + dir + slides.length) % slides.length;
  goToSlide(currentSlide);
};

function goToSlide(i) {
  currentSlide = i;
  document.querySelectorAll("#slideshow .slide").forEach((s, idx) => s.classList.toggle("active", idx === i));
  document.querySelectorAll("#slideDots .dot").forEach((d, idx) => d.classList.toggle("active", idx === i));
  startAutoSlide();
}

function startAutoSlide() {
  clearInterval(slideIntervalId);
  if (slides.length > 1) slideIntervalId = setInterval(() => changeSlide(1), 5000);
}

window.openSlideModalById = (id) => {
  const s = slides.find(x => x.id === id);
  if (!s) return;
  openProductModal({
    name: s.title,
    price: s.price,
    description: s.description,
    image: s.image,
    video: s.video
  });
};

// ============================================================
// ABOUT — render (2 per row + link mode + more details)
// ============================================================
function loadAboutContact() {
  const q = query(collection(db, "aboutItems"), where("active", "==", true));
  
  onSnapshot(q, (snap) => {
    const container = document.getElementById("aboutContainer");
    if (!container) return;
    container.innerHTML = "";
    
    if (snap.empty) {
      container.innerHTML = '<p class="about-desc">No About information available yet.</p>';
      return;
    }
    
    // ---- Collect + sort ----
    const items = [];
    snap.forEach(d => items.push({ id: d.id, ...d.data() }));
    items.sort((a, b) => (a.order ?? 999) - (b.order ?? 999));
    
    // If only one item, apply a full-width variant
    container.classList.toggle("single", items.length === 1);
    
    // ---- Render each ----
    items.forEach(item => {
      const card = buildAboutCard(item);
      container.appendChild(card);
    });
  }, (err) => {
    console.error("About listener error:", err.code, err.message);
    const container = document.getElementById("aboutContainer");
    if (container) {
      container.innerHTML = '<p class="about-desc">Failed to load about info.</p>';
    }
  });
}

// ============================================================
// BUILD A SINGLE ABOUT CARD
// ============================================================
function buildAboutCard(a) {
  const card = document.createElement("div");
  card.className = "about-card";
  
  // ---- Detect link mode ----
  // Link can come from:
  //   • a.link        (explicit field)
  //   • a.url         (alias)
  //   • a.title containing a URL isn't typical — so we keep it simple
  const link = (a.link || a.url || "").trim();
  const isLink = /^https?:\/\//i.test(link) || /^#/.test(link);
  if (isLink) card.classList.add("link-mode");
  
  // ---- Image ----
  let imageHtml = "";
  if (a.image) {
    const img = document.createElement("img");
    img.className = "about-card-img";
    img.src = a.image;
    img.alt = a.title || "";
    img.loading = "lazy";
    imageHtml = img.outerHTML;
  }
  
  // ---- Title ----
  const titleText = escapeHtml(a.title || "");
  const titleHtml = isLink ?
    `<a href="${link}" ${link.startsWith("http") ? 'target="_blank" rel="noopener noreferrer"' : ""}>${titleText}</a>` :
    titleText;
  
  // ---- Description ----
  const rawDesc = a.description || "";
  const formatted = formatDescription(rawDesc);
  
  // Long-text detection:
  //   • more than 220 characters, OR
  //   • more than 4 rendered "lines" worth (rough estimate)
  const cleanText = String(rawDesc).replace(/\s+/g, " ").trim();
  const isLong = cleanText.length > 220;
  
  // ---- Assemble card ----
  card.innerHTML = `
    ${imageHtml}
    <div class="about-card-body">
      <h3>${titleHtml}</h3>

      <div class="about-desc-wrap ${isLong ? "long collapsed" : "short"}">
        <div class="about-desc formatted">${formatted}</div>
      </div>

      ${isLong ? `
        <button
          type="button"
          class="btn-about-more"
          data-about-id="${a.id}">
          <span class="label">More Details</span>
          <span class="arrow">▾</span>
        </button>` : ""}
    </div>
  `;
  
  // ---- Link mode: whole card clickable (except the More Details button) ----
  if (isLink) {
    card.addEventListener("click", (e) => {
      // If user tapped the More Details button or its children, ignore
      if (e.target.closest(".btn-about-more")) return;
      
      // Don't double-navigate if they tapped the title anchor
      if (e.target.closest("a")) return;
      
      if (link.startsWith("http")) {
        window.open(link, "_blank", "noopener,noreferrer");
      } else {
        // Same-page anchor
        const target = document.querySelector(link);
        if (target) target.scrollIntoView({ behavior: "smooth" });
      }
    });
  }
  
  // ---- Wire the More Details button ----
  const moreBtn = card.querySelector(".btn-about-more");
  if (moreBtn) {
    moreBtn.addEventListener("click", (e) => {
      e.stopPropagation();
      toggleAboutDetails(card, moreBtn);
    });
  }
  
  return card;
}

// ============================================================
// TOGGLE — expand/collapse long about description
// ============================================================
function toggleAboutDetails(card, btn) {
  const wrap = card.querySelector(".about-desc-wrap");
  if (!wrap) return;
  
  const expanded = wrap.classList.toggle("expanded");
  wrap.classList.toggle("collapsed", !expanded);
  
  const label = btn.querySelector(".label");
  const arrow = btn.querySelector(".arrow");
  if (label) label.textContent = expanded ? "Hide" : "More Details";
  if (arrow) arrow.textContent = expanded ? "▴" : "▾";
}

// expose for good measure
window.toggleAboutDetails = toggleAboutDetails;

// ============================================================
// INIT
// ============================================================
wireProductSearch(); // ← add this FIRST
loadPublicProducts();
loadSlides();
loadAboutContact();
loadContacts();
showMainSite();
// ============================================================
// PASSWORD EYE TOGGLE
// ============================================================
window.togglePassword = (inputId, btn) => {
  const input = document.getElementById(inputId);
  if (!input) return;
  const isHidden = input.type === "password";
  input.type = isHidden ? "text" : "password";
  btn.textContent = isHidden ? "🙈" : "👁️";
  btn.classList.toggle("showing", isHidden);
  btn.setAttribute("aria-label", isHidden ? "Hide password" : "Show password");
};

// ============================================================
// TERMS MODAL (simple inline)
// ============================================================
window.openTerms = (e) => {
  e.preventDefault();
  const modal = document.createElement("div");
  modal.className = "terms-modal";
  modal.innerHTML = `
    <div class="terms-card">
      <button class="terms-close" onclick="this.closest('.terms-modal').remove()">&times;</button>
      <h3>Terms &amp; Conditions</h3>
      <p>Welcome to MyBusiness. By creating an account, you agree to the following terms:</p>
      <p><strong>1. Account Use.</strong> You are responsible for maintaining the confidentiality of your login credentials.</p>
      <p><strong>2. Data.</strong> We store your username, phone number, and email to provide our services.</p>
      <p><strong>3. Content.</strong> You may not misuse the platform for illegal activity.</p>
      <p><strong>4. Termination.</strong> We reserve the right to suspend accounts violating these terms.</p>
      <p><strong>5. Updates.</strong> These terms may change; continued use implies acceptance.</p>
    </div>
  `;
  document.body.appendChild(modal);
};

// ============================================================
// TOAST NOTIFICATIONS
// ============================================================
/**
 * Show a toast notification.
 * @param {string} message   Text to display
 * @param {string} type      'success' | 'error' | 'warning' | 'info'
 * @param {number} duration  Milliseconds before auto-dismiss (default 4000)
 */
function toast(message, type = "info", duration = 4000) {
  const container = document.getElementById("toastContainer");
  if (!container) { console.warn("Toast container not found"); return; }

  const icons = {
    success: "✅",
    error:   "❌",
    warning: "⚠️",
    info:    "ℹ️"
  };

  const el = document.createElement("div");
  el.className = `toast ${type}`;
  el.setAttribute("role", type === "error" ? "alert" : "status");

  el.innerHTML = `
    <span class="toast-icon">${icons[type] || icons.info}</span>
    <span class="toast-message"></span>
    <button class="toast-close" aria-label="Dismiss">&times;</button>
  `;

  // Use textContent to prevent HTML injection
  el.querySelector(".toast-message").textContent = message;

  // set animation duration on progress bar
  el.style.setProperty("--toast-duration", duration + "ms");
  el.querySelector(".toast-close").addEventListener("click", () => dismissToast(el));

  container.appendChild(el);

  // Trigger enter animation
  requestAnimationFrame(() => el.classList.add("show"));

  // Auto-dismiss
  const timer = setTimeout(() => dismissToast(el), duration);
  el._timer = timer;

  // Pause on hover (desktop nicety)
  el.addEventListener("mouseenter", () => clearTimeout(el._timer));
  el.addEventListener("mouseleave", () => {
    el._timer = setTimeout(() => dismissToast(el), 2000);
  });

  // Set progress animation duration dynamically
  el.style.animationDuration = duration + "ms";
  const style = document.createElement("style");
  style.textContent = `.toast::after { animation-duration: ${duration}ms; }`;
  el.appendChild(style);
}

function dismissToast(el) {
  if (!el || el._dismissed) return;
  el._dismissed = true;
  clearTimeout(el._timer);
  el.classList.remove("show");
  el.classList.add("hide");
  setTimeout(() => el.remove(), 300);
}

// Expose globally so you can call window.toast(...) from anywhere
window.toast = toast;

// ============================================================
// USER CART — fixed version
// ============================================================
function loadUserCart() {
  if (!currentUser) return;
  
  const q = query(collection(db, "carts"), where("userId", "==", currentUser.uid));
  
  onSnapshot(q, (snap) => {
    const list = $("udCartList");
    if (!list) return;
    
    list.innerHTML = "";
    let total = 0;
    let count = 0;
    
    if (snap.empty) {
      list.innerHTML = '<p class="ud-empty">Your cart is empty.</p>';
      $("udCartTotalWrap").style.display = "none";
    } else {
      snap.forEach(d => {
        const c = d.data();
        count++;
        
        const price = parseMoney(c.price);
        const shipFee = c.shippingType === "paid" ? parseMoney(c.shippingFee) : 0;
        
        total += price * (c.qty || 1) + shipFee;
        
        const colourLine = c.colour ? ` · 🎨 ${c.colour}` : "";
        const shipLine = shipFee ?
          ` · 🚚 +${formatMoney(shipFee)}` :
          " · 🆓 Free ship";
        
        // ✅ Create the element BEFORE using it
        const div = document.createElement("div");
        div.className = "ud-item";
        
        div.innerHTML = `
          <img src="${c.image || ''}" alt=""
               style="width:52px;height:52px;object-fit:cover;border-radius:8px;">
          <div class="ud-item-info">
            <h5>${escapeHtml(c.name || "Product")}</h5>
            <p>Qty: ${c.qty || 1}${colourLine}${shipLine}</p>
          </div>
          <div style="text-align:right">
            <p class="ud-item-price">${c.price || ""}</p>
            <div class="ud-item-actions">
              <button onclick="udRemoveFromCart('${d.id}')" title="Remove">&times;</button>
            </div>
          </div>
        `;
        list.appendChild(div);
      });
      
      $("udCartTotal").textContent = formatMoney(total);
      $("udCartTotalWrap").style.display = "flex";
    }
    
    const countEl = $("udCartCount");
    if (countEl) countEl.textContent = count;
    
    const statEl = $("udStatCart");
    if (statEl) statEl.textContent = count;
    
  }, (err) => {
    console.error("Cart listener error:", err.code, err.message);
    const list = $("udCartList");
    if (list) list.innerHTML =
      `<p class="ud-empty">Failed to load cart: ${err.code || "unknown"}</p>`;
  });
}

window.udRemoveFromCart = async (id) => {
  try {
    await deleteDoc(doc(db, "carts", id));
    toast("Removed from cart.", "info");
  } catch (e) { toast("Failed to remove.", "error"); }
};

window.udCheckout = async () => {
  toast("Checkout coming soon!", "info");
};

function loadUserBills() {
  if (!currentUser) return;
  const q = query(collection(db, "orders"), where("userId", "==", currentUser.uid));
  onSnapshot(q, (snap) => {
    const list = $("udBillsList");
    list.innerHTML = "";
    let pending = 0;
    
    if (snap.empty) {
      list.innerHTML = '<p class="ud-empty">Hauna bills bado.</p>';
      return;
    }
    
    const orders = [];
    snap.forEach(d => orders.push({ id: d.id, ...d.data() }));
    orders.sort((a, b) => (b.createdAt?.seconds || 0) - (a.createdAt?.seconds || 0));
    
    orders.forEach(o => {
      if (["pending_advance", "arrived_dar", "pending_balance"].includes(o.status)) pending++;
      
      // 1. BADGES
      const badgeClass = o.status === "completed" ? "on" : (o.status === "rejected_balance" || o.status === "rejected") ? "off" : "warn";
      let badgeText = "⏳ Inasubiri";
      if (o.status === "pending_advance") badgeText = "⏳ Inasubiri Advance";
      else if (o.status === "approved") badgeText = "✅ Advance Imelipwa";
      else if (o.status === "arrived_dar") badgeText = "🚢 Bandarini (Dai Salio)";
      else if (o.status === "pending_balance") badgeText = "⏳ Malipo Yanahakikiwa";
      else if (o.status === "rejected_balance") badgeText = "❌ Malipo Yamekataliwa";
      else if (o.status === "completed") badgeText = "✅ Umekamilika";
      else if (o.status === "rejected") badgeText = "❌ Imekataliwa";
      
      const itemsHtml = (o.items || []).map(it => `
        <div class="bill-item">
          ${it.image ? `<img src="${it.image}" alt="">` : ""}
          <div class="bill-item-info">
            <p><strong>${it.name}</strong></p>
            <p>Qty: ${it.qty} · ${it.price}</p>
          </div>
        </div>`).join("");
      
      // 2. TENGENEZA VITUFE KULINGANA NA HALI (STATUS)
      let actionButtonsHtml = "";
      
      // A. KAMA INASUBIRI ADVANCE
      if (o.status === "pending_advance") {
        actionButtonsHtml = `
          <div style="width: 100%; padding: 12px; background: #f8fafc; border: 1px solid #cbd5e1; border-radius: 8px; text-align: center;">
            <p style="color: #475569; font-size: 0.9rem;">Malipo yako ya Advance yanasubiri uhakiki wa Admin...</p>
          </div>
        `;
      }
      
      // B. KAMA ADVANCE IMELIPWA (Inasubiri Bandari)
      else if (o.status === "approved") {
        actionButtonsHtml = `
          <button class="btn-primary" onclick="showReceipt('${o.id}')">🧾 Receipt ya Advance</button>
          <button class="btn-secondary" onclick="showInvoice('${o.id}')">📄 Invoice</button>
          <p style="width:100%; font-size: 0.85rem; color: #64748b; margin-top: 8px; text-align: center;">
            Mzigo wako unaelekea bandarini Tanzania. Utajulishwa hapa ukifika.
          </p>
        `;
      }
      
      // C. KAMA UMEFIKA BANDARINI (Dai Salio)
      else if (o.status === "arrived_dar" || o.status === "rejected_balance") {
        let payBtn = "";
        
        if (o.paymentPlan === "cash") {
          payBtn = `
            <button class="btn-primary" style="background: #22c55e; width: 100%; font-size: 1.1rem; margin-top: 8px;" onclick="openBalancePaymentModal('${o.id}', 'cash', ${o.remainingBalance})">
              💳 Lipa Salio: ${formatMoney(o.remainingBalance)}
            </button>
          `;
        } else if (o.paymentPlan === "mkopo") {
          const nextInstallment = (o.installments || []).find(i => i.status === 'unpaid');
          if (nextInstallment) {
            payBtn = `
              <button class="btn-primary" style="width: 100%; font-size: 1.1rem; margin-top: 8px;" onclick="openBalancePaymentModal('${o.id}', 'mkopo', ${nextInstallment.amount})">
                💳 Lipa Awamu ya ${nextInstallment.id}: ${formatMoney(nextInstallment.amount)}
              </button>
            `;
          }
        }
        
        actionButtonsHtml = `
          <div style="width: 100%; background: ${o.status === 'rejected_balance' ? '#fef2f2' : '#fffbeb'}; padding: 12px; border-radius: 8px; border: 1px solid ${o.status === 'rejected_balance' ? '#fecaca' : '#fde68a'};">
            <p style="color: ${o.status === 'rejected_balance' ? '#991b1b' : '#92400e'}; font-weight: bold; margin-bottom: 8px; text-align: center;">
              ${o.status === 'rejected_balance' ? '❌ Malipo yako ya awali yamekataliwa. Jaribu tena.' : '🚢 Mzigo Umefika Bandari! Lipa Salio Lako.'}
            </p>
            ${payBtn}
          </div>
          <div style="display: flex; gap: 8px; width: 100%; margin-top: 10px;">
            <button class="btn-secondary" style="flex: 1;" onclick="showReceipt('${o.id}')">🧾 Receipt</button>
            <button class="btn-secondary" style="flex: 1;" onclick="showInvoice('${o.id}')">📄 Invoice</button>
          </div>
        `;
      }
      
      // D. KAMA MALIPO YA SALIO YANASUBIRI UHAKIKI
      else if (o.status === "pending_balance") {
        actionButtonsHtml = `
          <div style="width: 100%; padding: 12px; background: #f0f9ff; border: 1px solid #bae6fd; border-radius: 8px; text-align: center;">
            <p style="color: #0369a1; font-weight: bold;">⏳ Malipo yako yanasubiri uhakiki wa Admin...</p>
          </div>
          <div style="display: flex; gap: 8px; width: 100%; margin-top: 10px;">
            <button class="btn-secondary" style="flex: 1;" onclick="showReceipt('${o.id}')">🧾 Receipt</button>
            <button class="btn-secondary" style="flex: 1;" onclick="showInvoice('${o.id}')">📄 Invoice</button>
          </div>
        `;
      }
      
      // E. KAMA ORDER IMEKAMILIKA (Amelipa Yote)
      else if (o.status === "completed") {
        actionButtonsHtml = `
          <div style="display: flex; gap: 8px; width: 100%;">
            <button class="btn-secondary" style="flex: 1;" onclick="showReceipt('${o.id}')">🧾 Receipt</button>
            <button class="btn-secondary" style="flex: 1;" onclick="showInvoice('${o.id}')">📄 Invoice</button>
            <button class="btn-primary" style="flex: 1; background: #22c55e;" onclick="downloadAll('${o.id}')">⬇️ Hati</button>
          </div>
        `;
      }
      
      // 3. JENGA KADI
      const div = document.createElement("div");
      div.className = "ud-item bill-card";
      div.innerHTML = `
        <div class="bill-head">
          <div>
            <h5>Order ${o.reference || o.id.slice(0,8).toUpperCase()} - ${o.paymentPlan === 'mkopo' ? 'Mkopo' : 'Cash'}</h5>
            <p class="bill-date">${o.createdAt?.toDate ? o.createdAt.toDate().toLocaleString() : ""}</p>
          </div>
          <span class="ad-badge ${badgeClass}">${badgeText}</span>
        </div>
        
        <div class="bill-items">${itemsHtml}</div>
        
        <div class="bill-total" style="flex-direction: column; align-items: flex-start; margin-bottom: 12px;">
          <span>Salio lililobaki: <strong>${formatMoney(o.remainingBalance || 0)}</strong></span>
        </div>
        
        <div class="bill-actions" style="display: flex; flex-direction: column; gap: 8px;">
          ${actionButtonsHtml}
        </div>
      `;
      
      list.appendChild(div);
    });
    
    $("udStatBills").textContent = pending;
  });
}

// Function ya Mteja kulipa salio (Inafungua modal ya malipo)
window.payRemainingBalance = async (orderId, amount) => {
  // Hapa unaweza kufungua payment modal maalum kwa ajili ya malipo ya salio, 
  // au kumpa maelekezo ya benki moja kwa moja.
  // Kwa mfano huu, tunaonyesha toast na kumtaka atumie mfumo ule ule au WhatsApp:
  
  const msg = `Habari! Nataka kulipa salio la order yangu ${orderId}. Kiasi ni ${formatMoney(amount)}.`;
  const waLink = `https://wa.me/255629899783?text=${encodeURIComponent(msg)}`;
  
  if (confirm(`Utatakiwa kulipa ${formatMoney(amount)} kwa njia uliyochagua awali.\n\nBofya OK kuwasiliana na Admin WhatsApp kuthibitisha malipo yako.`)) {
    window.open(waLink, "_blank");
  }
};

// ---------- Receipt ----------
window.showReceipt = async (orderId) => {
  const snap = await getDoc(doc(db, "orders", orderId));
  if (!snap.exists()) return toast("Not found.", "error");
  const o = snap.data();
  
  const userBlock = await buildUserDetailsBlock(o);
  
  const rows = (o.items || []).map(it => `
    <tr>
      <td>${it.image ? `<img src="${it.image}" style="width:40px;height:40px;object-fit:cover;border-radius:6px;vertical-align:middle;margin-right:8px;">` : ""}${it.name}</td>
      <td>${it.qty}</td>
      <td>${it.price}</td>
      <td>$${((parseFloat(String(it.price).replace(/[^0-9.]/g,"")) || 0) * it.qty).toFixed(2)}</td>
    </tr>`).join("");
  
  // Hati hii inaonyesha malipo yaliyofanyika na yanayodaiwa
  const paymentStatus = o.status === 'completed' ? "✅ FULLY PAID" : "⏳ PARTIAL PAYMENT (ADVANCE)";
  const paidAmount = o.advancePaid || o.grandTotal;
  const balanceAmount = o.remainingBalance || 0;
  
  openDocWindow("Receipt — " + (o.reference || orderId.slice(0, 8)), `
    <div class="doc-wrap">
      <div class="doc-head">
        <h1>🧾 RECEIPT</h1>
        <p class="doc-ref">Ref: ${o.reference || orderId.slice(0,8).toUpperCase()}</p>
        <p class="doc-date">${o.createdAt?.toDate ? o.createdAt.toDate().toLocaleString() : ""}</p>
      </div>

      ${userBlock}

      <div class="doc-party">
        <p><strong>Aina ya Malipo:</strong> ${o.paymentPlan === 'mkopo' ? 'Mkopo (Awamu)' : 'Cash (Advance)'}</p>
        <p><strong>Njia ya Malipo:</strong> ${o.paymentMethodName || "—"}</p>
        <p><strong>Mlipaji:</strong> ${o.payerName || ""} · ${o.payerPhone || ""}</p>
      </div>

      <table class="doc-table">
        <thead><tr><th>Product</th><th>Qty</th><th>Price</th><th>Subtotal</th></tr></thead>
        <tbody>${rows}</tbody>
      </table>

      <div class="doc-totals">
        <p>Jumla Kuu (Total): ${formatMoney(o.grandTotal || 0)}</p>
        <p style="color: #0369a1;">Kianzio Kilicholipwa (Advance): ${formatMoney(paidAmount)}</p>
        ${balanceAmount > 0 ? `<p style="color: #dc2626; font-weight: bold;">Salio Linalodaiwa (Balance): ${formatMoney(balanceAmount)}</p>` : ''}
        <h3>Status: ${paymentStatus}</h3>
      </div>

      <div class="doc-foot">
        <p>Kumbuka: Hati hii inathibitisha malipo ya kianzio pekee. Hati kamili (Full Receipt) itatolewa baada ya malipo yote kukamilika.</p>
      </div>
    </div>
  `, { filename: "Receipt_" + (o.reference || orderId.slice(0, 8)) });
};

// ---------- Invoice ----------
window.showInvoice = async (orderId) => {
  const snap = await getDoc(doc(db, "orders", orderId));
  if (!snap.exists()) return toast("Not found.", "error");
  const o = snap.data();
  
  const userBlock = await buildUserDetailsBlock(o);
  
  const rows = (o.items || []).map(it => `
    <tr>
      <td>${it.name}</td>
      <td>${it.qty}</td>
      <td>${it.price}</td>
      <td>$${((parseFloat(String(it.price).replace(/[^0-9.]/g,"")) || 0) * it.qty).toFixed(2)}</td>
    </tr>`).join("");
  
  const balanceAmount = o.remainingBalance || 0;
  
  openDocWindow("Invoice — " + (o.reference || orderId.slice(0, 8)), `
    <div class="doc-wrap">
      <div class="doc-head">
        <h1>📄 INVOICE / MSTARI WA MALIPO</h1>
        <p class="doc-ref">Invoice #${o.reference || orderId.slice(0,8).toUpperCase()}</p>
        <p class="doc-date">${o.createdAt?.toDate ? o.createdAt.toDate().toLocaleString() : ""}</p>
      </div>

      ${userBlock}

      <table class="doc-table">
        <thead><tr><th>Item</th><th>Qty</th><th>Unit</th><th>Total</th></tr></thead>
        <tbody>${rows}</tbody>
      </table>

      <div class="doc-totals">
        <p>Jumla Kuu (Total): ${formatMoney(o.grandTotal || 0)}</p>
        <p>Iliyolipwa (Paid): ${formatMoney(o.advancePaid || o.grandTotal)}</p>
        ${balanceAmount > 0 ? `<p style="color: #dc2626; font-weight: bold;">Inadaiwa (Due): ${formatMoney(balanceAmount)}</p>` : ''}
        
        <div style="margin-top: 15px; text-align: left; background: #f8fafc; padding: 10px; border-radius: 8px;">
          <p><strong>Mpango wa Malipo (${o.paymentPlan === 'mkopo' ? 'Mkopo' : 'Cash'}):</strong></p>
          ${o.paymentPlan === 'mkopo' ? `
            <p>Mkopo wako umegawanywa mara 4. Unatakiwa kulipa <strong>${formatMoney(o.installmentAmount)}</strong> kila baada ya miezi 3.</p>
          ` : `
            <p>Unalipa kianzio cha nusu (50%). Salio la 50% utalipa pale mzigo unapofika bandarini Tanzania.</p>
          `}
        </div>
      </div>
    </div>
  `, { filename: "Invoice_" + (o.reference || orderId.slice(0, 8)) });
};

// ---------- Delivery docs ----------
window.showDeliveryDocs = async (orderId) => {
  const snap = await getDoc(doc(db, "orders", orderId));
  if (!snap.exists()) return;
  const o = snap.data();
  
  const userBlock = await buildUserDetailsBlock(o);
  const docs = o.deliveryDocs || [];
  
  openDocWindow("Delivery Documents — " + (o.reference || orderId.slice(0, 8)), `
    <div class="doc-wrap">
      <h1>📦 Delivery Documents</h1>
      <p class="doc-ref">Order: ${o.reference || orderId.slice(0,8).toUpperCase()}</p>

      ${userBlock}

      ${docs.length === 0
        ? "<p>No delivery documents uploaded yet.</p>"
        : docs.map(d => `
          <div class="doc-block">
            <h3>${d.title || "Document"}</h3>
            ${d.image ? `<img src="${d.image}" style="max-width:100%;border-radius:8px;">` : ""}
            ${d.note ? `<p>${d.note}</p>` : ""}
          </div>`).join("")}
    </div>
  `, { filename: "DeliveryDocs_" + (o.reference || orderId.slice(0, 8)) });
};



 // ---------- Download everything (Full Order Document) ----------
window.downloadAll = async (orderId) => {
  const snap = await getDoc(doc(db, "orders", orderId));
  if (!snap.exists()) return toast("Order haipo.", "error");
  const o = snap.data();
  
  // Calculate line items
  const rows = (o.items || []).map(it => {
    const lineTotal = parseMoney(it.price) * (it.qty || 1);
    return `<tr>
      <td>${it.name}${it.colour ? ` (${it.colour})` : ""}</td>
      <td>${it.qty}</td>
      <td>${it.price}</td>
      <td>${formatMoney(lineTotal)}</td>
    </tr>`;
  }).join("");
  
  // Payment Info
  const isCompleted = o.status === 'completed';
  const paidAmount = o.advancePaid || o.grandTotal || 0;
  const balanceAmount = o.remainingBalance || 0;
  const planName = o.paymentPlan === 'mkopo' ? 'Mkopo (Awamu 4)' : 'Cash (Advance 50%)';
  
  // Status Badge
  const stampText = isCompleted ?
    "✅ FULLY PAID & COMPLETED" :
    "⏳ PARTIAL PAYMENT (ADVANCE RECEIVED)";
  const stampColor = isCompleted ? "#22c55e" : "#f59e0b";
  
  // Build HTML
  const html = `
<!DOCTYPE html>
<html><head><meta charset="UTF-8"><title>Order ${o.reference || orderId.slice(0,8)}</title>
<style>
  body{font-family:Arial,sans-serif;padding:30px;color:#1e293b;max-width:800px;margin:auto}
  h1{color:#0f172a;border-bottom:2px solid #e2e8f0;padding-bottom:10px}
  table{width:100%;border-collapse:collapse;margin:20px 0}
  th,td{border:1px solid #cbd5e1;padding:10px;text-align:left}
  th{background:#f1f5f9;font-weight:bold}
  .box{background:#f8fafc;padding:15px;border-radius:8px;margin:15px 0;border:1px solid #e2e8f0}
  .stamp{color:${stampColor};font-weight:bold;font-size:1.2rem;text-align:center;margin-top:20px;padding:10px;border:2px dashed ${stampColor};border-radius:8px}
  .paid{color:#0369a1;font-weight:bold}
  .due{color:#dc2626;font-weight:bold}
</style></head>
<body>
  <h1>Hati ya Order (Order Document)</h1>
  
  <div class="box">
    <p><strong>Order Ref:</strong> ${o.reference || orderId.slice(0,8).toUpperCase()}</p>
    <p><strong>Tarehe:</strong> ${o.createdAt?.toDate ? o.createdAt.toDate().toLocaleString() : ""}</p>
    <p><strong>Mteja:</strong> ${o.userName} · ${o.userPhone || ""}</p>
    <p><strong>Mlipaji:</strong> ${o.payerName} · ${o.payerPhone || ""}</p>
    ${o.payerNida ? `<p><strong>NIDA:</strong> ${o.payerNida}</p>` : ""}
  </div>

  <h2>Taarifa za Malipo (Payment Details)</h2>
  <div class="box" style="background:#fffbeb; border-color:#fde68a;">
    <p><strong>Aina ya Malipo:</strong> ${planName}</p>
    <p><strong>Njia:</strong> ${o.paymentMethodName || "—"}</p>
    <p class="paid">Kiasi Kilicholipwa (Advance): ${formatMoney(paidAmount)}</p>
    ${balanceAmount > 0 ? `<p class="due">Salio Linalodaiwa: ${formatMoney(balanceAmount)}</p>` : ""}
    ${o.paymentPlan === 'mkopo' && balanceAmount > 0 ? `
      <p><strong>Awamu (4):</strong> ${formatMoney(o.installmentAmount)} kila baada ya miezi 3.</p>
    ` : ""}
  </div>

  <h2>Bidhaa Zilizoagizwa (Items)</h2>
  <table>
    <tr><th>Bidhaa</th><th>Idadi</th><th>Bei</th><th>Jumla</th></tr>
    ${rows}
  </table>
  
  <div style="text-align:right; margin-top:20px;">
    <p>Jumla Ndogo (Subtotal): ${formatMoney((o.grandTotal || 0) - (o.shipTotal || 0))}</p>
    <p>Usafirishaji (Shipping): ${formatMoney(o.shipTotal || 0)}</p>
    <h2>Jumla Kuu (Grand Total): ${formatMoney(o.grandTotal || 0)}</h2>
  </div>

  <div class="stamp">${stampText}</div>
  
  <p style="text-align:center; color:#64748b; font-size:0.8rem; margin-top:30px;">
    Hati hii imezalishwa kiotomatiki na mfumo wa Tz BIKES.
  </p>
</body></html>`;
  
  // Download logic
  const blob = new Blob([html], { type: "text/html" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `Order_${o.reference || orderId.slice(0,8)}.html`;
  a.click();
  URL.revokeObjectURL(url);
  
  toast("📥 Hati ya Order imepakuliwa kikamilifu.", "success");
};

// ============================================================
// DOCUMENT VIEWER — with Close / PDF / Image / Screenshot
// ============================================================
function openDocWindow(title, bodyHtml, options = {}) {
  const w = window.open("", "_blank");
  if (!w) {
    toast("Popup blocked — allow popups to view documents.", "warning");
    return;
  }

  const docId = "doc-" + Date.now().toString(36);
  const filename = (options.filename || title).replace(/[^\w\-]+/g, "_");

  w.document.write(`
<!DOCTYPE html>
<html>
<head>
<meta charset="UTF-8">
<title>${title}</title>
<script src="https://cdnjs.cloudflare.com/ajax/libs/html2canvas/1.4.1/html2canvas.min.js"><\/script>
<style>
  * { box-sizing: border-box; }
  body {
    font-family: Arial, Helvetica, sans-serif;
    background: #f1f5f9;
    margin: 0;
    padding: 0;
    color: #1e293b;
  }

  /* ---------- Action toolbar ---------- */
  .doc-toolbar {
    position: sticky;
    top: 0;
    z-index: 100;
    background: #0f172a;
    padding: 12px 20px;
    display: flex;
    gap: 10px;
    flex-wrap: wrap;
    justify-content: flex-end;
    box-shadow: 0 2px 12px rgba(0,0,0,.15);
  }
  .doc-toolbar button {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    padding: 9px 16px;
    border: none;
    border-radius: 8px;
    font-size: .85rem;
    font-weight: 600;
    cursor: pointer;
    transition: .15s;
    font-family: inherit;
  }
  .doc-toolbar button:hover { transform: translateY(-1px); }
  .doc-toolbar button:active { transform: translateY(0); }
  .btn-close    { background: #ef4444; color: #fff; }
  .btn-pdf      { background: #0ea5e9; color: #fff; }
  .btn-image    { background: #8b5cf6; color: #fff; }
  .btn-screenshot { background: #22c55e; color: #fff; }
  .btn-print    { background: #64748b; color: #fff; }

  /* ---------- Page wrapper ---------- */
  .doc-page {
    max-width: 860px;
    margin: 24px auto;
    padding: 34px 40px;
    background: #fff;
    border-radius: 14px;
    box-shadow: 0 8px 28px rgba(0,0,0,.08);
  }

  /* ---------- Document content ---------- */
  .doc-wrap h1 {
    color: #0f172a;
    margin: 0 0 6px;
    font-size: 1.7rem;
  }
  .doc-ref, .doc-date { color: #64748b; margin: 3px 0; font-size: .9rem; }

  /* User details block */
  .doc-user {
    background: #f0f9ff;
    border: 1px solid #bae6fd;
    border-radius: 10px;
    padding: 14px 18px;
    margin: 18px 0;
  }
  .doc-user h3 {
    margin: 0 0 10px;
    color: #0369a1;
    font-size: 1rem;
  }
  .doc-user-grid {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(220px, 1fr));
    gap: 8px 20px;
    font-size: .88rem;
  }
  .doc-user-grid p { margin: 0; }
  .doc-user-grid strong { color: #334155; display: inline-block; min-width: 110px; }

  .doc-party {
    margin: 18px 0;
    padding: 12px 16px;
    background: #f8fafc;
    border-radius: 8px;
    font-size: .9rem;
  }
  .doc-party p { margin: 4px 0; }

  .doc-table {
    width: 100%;
    border-collapse: collapse;
    margin: 20px 0;
  }
  .doc-table th, .doc-table td {
    border: 1px solid #cbd5e1;
    padding: 10px;
    text-align: left;
    font-size: .88rem;
  }
  .doc-table th {
    background: #f1f5f9;
    font-weight: 700;
    color: #0f172a;
  }
  .doc-table tr:nth-child(even) td { background: #fafafa; }

  .doc-totals {
    text-align: right;
    margin-top: 14px;
    padding-top: 12px;
    border-top: 2px solid #e2e8f0;
  }
  .doc-totals p { margin: 4px 0; font-size: .92rem; }
  .doc-totals h3 { color: #0f172a; margin: 10px 0 0; font-size: 1.25rem; }

  .paid-stamp {
    display: inline-block;
    margin-top: 10px;
    padding: 6px 16px;
    background: #dcfce7;
    color: #166534;
    border-radius: 8px;
    font-weight: 700;
    font-size: .85rem;
    letter-spacing: .5px;
  }

  .doc-foot {
    margin-top: 24px;
    padding-top: 16px;
    border-top: 1px dashed #cbd5e1;
    color: #475569;
    font-size: .85rem;
  }

  .doc-block {
    margin: 18px 0;
    padding: 16px;
    border: 1px solid #e2e8f0;
    border-radius: 10px;
    background: #fff;
  }
  .doc-block h3 { margin: 0 0 8px; color: #0f172a; }

  /* Toast inside the doc window */
  .doc-toast {
    position: fixed;
    bottom: 24px;
    left: 50%;
    transform: translateX(-50%) translateY(20px);
    background: #0f172a;
    color: #fff;
    padding: 12px 22px;
    border-radius: 10px;
    font-size: .9rem;
    font-weight: 600;
    opacity: 0;
    pointer-events: none;
    transition: .25s;
    z-index: 999;
    box-shadow: 0 8px 24px rgba(0,0,0,.25);
  }
  .doc-toast.show {
    opacity: 1;
    transform: translateX(-50%) translateY(0);
  }
  .doc-toast.error { background: #dc2626; }
  .doc-toast.success { background: #16a34a; }

  /* ---------- Print ---------- */
  @media print {
    body { background: #fff; }
    .doc-toolbar { display: none !important; }
    .doc-page { margin: 0; box-shadow: none; border-radius: 0; padding: 20px; }
  }
</style>
</head>
<body>

<!-- ========== TOOLBAR ========== -->
<div class="doc-toolbar">
  <button class="btn-close"      onclick="window.close()">✕ Close</button>
  <button class="btn-screenshot" onclick="takeScreenshot()">📸 Screenshot</button>
  <button class="btn-image"      onclick="downloadImage()">🖼️ Download Image</button>
  <button class="btn-pdf"        onclick="downloadPDF()">📄 Download PDF</button>
  <button class="btn-print"      onclick="window.print()">🖨️ Print</button>
</div>

<!-- ========== PAGE ========== -->
<div class="doc-page" id="${docId}">
  ${bodyHtml}
</div>

<!-- ========== TOAST ========== -->
<div class="doc-toast" id="docToast"></div>

<script>
  const DOC_ID = "${docId}";
  const FILENAME = "${filename}";

  // ---------- Tiny toast ----------
  function docToast(msg, type = "success") {
    const t = document.getElementById("docToast");
    t.textContent = msg;
    t.className = "doc-toast show " + type;
    clearTimeout(t._timer);
    t._timer = setTimeout(() => t.className = "doc-toast " + type, 2600);
  }

  // ---------- Download as PDF (via print dialog) ----------
  function downloadPDF() {
    docToast("Opening print dialog — choose 'Save as PDF'", "success");
    setTimeout(() => window.print(), 400);
  }

  // ---------- Download as PNG ----------
  async function downloadImage() {
    try {
      docToast("Generating image…", "success");
      const node = document.getElementById(DOC_ID);
      const canvas = await html2canvas(node, {
        backgroundColor: "#ffffff",
        scale: 2,
        useCORS: true,
        logging: false
      });
      const link = document.createElement("a");
      link.download = FILENAME + ".png";
      link.href = canvas.toDataURL("image/png");
      link.click();
      docToast("✅ Image downloaded", "success");
    } catch (err) {
      console.error(err);
      docToast("Failed to create image", "error");
    }
  }

  // ---------- Screenshot → clipboard ----------
  async function takeScreenshot() {
    try {
      docToast("Capturing screenshot…", "success");
      const node = document.getElementById(DOC_ID);
      const canvas = await html2canvas(node, {
        backgroundColor: "#ffffff",
        scale: 2,
        useCORS: true,
        logging: false
      });

      // Copy to clipboard if supported
      if (navigator.clipboard && window.ClipboardItem) {
        canvas.toBlob(async (blob) => {
          try {
            await navigator.clipboard.write([
              new ClipboardItem({ "image/png": blob })
            ]);
            docToast("✅ Copied to clipboard!", "success");
          } catch (e) {
            // Fallback: download it instead
            const link = document.createElement("a");
            link.download = FILENAME + "_screenshot.png";
            link.href = canvas.toDataURL("image/png");
            link.click();
            docToast("✅ Screenshot saved", "success");
          }
        }, "image/png");
      } else {
        // Fallback: download
        const link = document.createElement("a");
        link.download = FILENAME + "_screenshot.png";
        link.href = canvas.toDataURL("image/png");
        link.click();
        docToast("✅ Screenshot saved", "success");
      }
    } catch (err) {
      console.error(err);
      docToast("Screenshot failed", "error");
    }
  }

  // ---------- Keyboard shortcuts ----------
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") window.close();
    if ((e.ctrlKey || e.metaKey) && e.key === "s") {
      e.preventDefault();
      downloadImage();
    }
    if ((e.ctrlKey || e.metaKey) && e.key === "p") {
      e.preventDefault();
      downloadPDF();
    }
  });
<\/script>
</body>
</html>`);
  w.document.close();
}

// ============================================================
// USER PROGRESS (Safarini) — with WhatsApp follow-up
// ============================================================
function loadUserProgress() {
  if (!currentUser) return;
  
  const q = query(collection(db, "progress"), where("userId", "==", currentUser.uid));
  
  onSnapshot(q, (snap) => {
    const list = $("udProgressList");
    if (!list) return;
    list.innerHTML = "";
    let active = 0;
    
    if (snap.empty) {
      list.innerHTML = '<p class="ud-empty">No shipments in progress.</p>';
      $("udStatProgress").textContent = 0;
      return;
    }
    
    const arr = [];
    snap.forEach(d => arr.push({ id: d.id, ...d.data() }));
    arr.sort((a, b) => (b.createdAt?.seconds || 0) - (a.createdAt?.seconds || 0));
    
    arr.forEach(p => {
      const stage = p.stage || 1;
      if (stage < 5) active++;
      
      // Journey stepper — 5 steps
      const steps = ["Ordered", "Packed", "Safarini", "Dar", "Delivered"];
      const stepper = steps.map((s, i) => `
        <div class="ud-step ${i < stage ? 'done' : ''}">
          <div class="ud-dot">${i < stage ? '✓' : i + 1}</div>
          <span>${s}</span>
        </div>
      `).join("");
      
      // Stage detail
      const stages = p.stages || [];
      const current = stages[stage - 1] || {};
      const stageList = stages.map(s => `
        <div class="ad-stage ${s.done ? 'done' : ''}">
          <span class="ad-stage-dot">${s.done ? "✓" : s.key}</span>
          <div>
            <p class="ad-stage-label">${s.label}</p>
            <p class="ad-stage-place">${s.place}${s.at ? " · " + new Date(s.at).toLocaleDateString() : ""}</p>
          </div>
        </div>`).join("");
      
  // ============================================================
// WhatsApp follow-up — always goes to the business line
// ============================================================
const showWhatsApp = stage >= 3; // Safarini or later

const BUSINESS_WHATSAPP = "255629899783"; // ← +255 629 899 783

const waMessage = encodeURIComponent(
  `Hello Tz BIKES! 👋\n\n` +
  `I'd like to follow up on my order:\n\n` +
  `📦 Product: ${p.productName || "—"}\n` +
  `🔖 Tracking: ${p.trackingId || "—"}\n` +
  `📋 Order Ref: ${p.orderRef || "—"}\n` +
  `📍 Current stage: ${current.label || "—"}\n` +
  `🌍 Location: ${current.place || "—"}\n\n` +
  `Thank you!`
);

const waLink = `https://wa.me/${BUSINESS_WHATSAPP}?text=${waMessage}`;
      
      const div = document.createElement("div");
      div.className = "ud-item bill-card";
      div.style.flexDirection = "column";
      div.style.alignItems = "stretch";
      
      div.innerHTML = `
  <div class="bill-head">
    <div>
      <h5>${escapeHtml(p.productName || "Order")}</h5>
      <p class="bill-date">Tracking: <strong>${p.trackingId}</strong></p>
      <p class="bill-date">Ref: ${p.orderRef || "—"} · ${p.price || ""}</p>
    </div>
    <span class="ad-badge ${stage >= 5 ? 'on' : 'warn'}">
      ${stage >= 5 ? "✅ Delivered" : `Stage ${stage}/5`}
    </span>
  </div>

  <!-- ✅ ROUTE BLOCK -->
  ${(p.from || p.to) ? `
    <div class="progress-route">
      <div class="progress-route-point">
        <span class="progress-route-label">FROM</span>
        <span class="progress-route-city">${escapeHtml(p.from || "—")}</span>
      </div>
      <div class="progress-route-line">
        <span class="progress-route-arrow">→</span>
      </div>
      <div class="progress-route-point">
        <span class="progress-route-label">TO</span>
        <span class="progress-route-city">${escapeHtml(p.to || "—")}</span>
      </div>
    </div>
  ` : ""}

  <!-- Journey visual -->
  <div class="ud-progress-bar">${stepper}</div>

  <!-- Current status -->
  <div class="progress-current">
    <p class="progress-current-label">📍 Currently: <strong>${escapeHtml(current.label || "—")}</strong></p>
    <p class="progress-current-place">${escapeHtml(current.place || "")}</p>
  </div>

  <!-- Customer note from admin -->
  ${p.note ? `
    <div class="progress-note">
      <span class="progress-note-icon">📝</span>
      <p>${escapeHtml(p.note)}</p>
    </div>` : ""}

  <!-- Full stage list -->
  <details class="progress-details">
    <summary>View full journey</summary>
    <div class="ad-stage-list">${stageList}</div>
  </details>

  <!-- WhatsApp follow-up -->
  ${showWhatsApp ? `
    <div class="progress-actions">
      <a href="${waLink}" target="_blank" rel="noopener noreferrer" class="btn-whatsapp">
        💬 Contact on WhatsApp
      </a>
      <p class="progress-hint">Chat directly with our team about your shipment.</p>
    </div>
  ` : `
    <div class="progress-actions">
      <p class="progress-hint">
        💬 WhatsApp follow-up becomes available once your order is in transit.
      </p>
    </div>
  `}
`;
      list.appendChild(div);
    });
    
    $("udStatProgress").textContent = active;
  });
}

// ============================================================
// PRODUCT MEDIA / SHIPPING HELPERS
// ============================================================
function updateMediaField() {
  const mediaType = document.querySelector('input[name="mediaType"]:checked')?.value || "image";
  const label = $("mediaUrlLabel");
  const input = $("productMediaUrl");

  if (mediaType === "image") {
    label.textContent = "Image URL";
    input.placeholder = "https://example.com/image.jpg";
  } else if (mediaType === "video") {
    label.textContent = "Video URL";
    input.placeholder = "https://example.com/video.mp4";
  } else {
    label.textContent = "YouTube URL";
    input.placeholder = "https://youtube.com/watch?v=... or https://youtu.be/...";
  }
  updateYoutubePreview();
}

function updateYoutubePreview() {
  const mediaType = document.querySelector('input[name="mediaType"]:checked')?.value;
  const wrap = $("youtubePreviewWrap");
  const frame = $("youtubePreview");
  const url = $("productMediaUrl")?.value.trim();

  if (mediaType !== "youtube") {
    wrap.classList.add("hidden");
    frame.src = "";
    return;
  }

  const id = extractYoutubeId(url);
  if (id) {
    frame.src = `https://www.youtube.com/embed/${id}`;
    wrap.classList.remove("hidden");
  } else {
    wrap.classList.add("hidden");
    frame.src = "";
  }
}

function extractYoutubeId(url) {
  if (!url) return null;
  const patterns = [
    /(?:youtube\.com\/watch\?v=)([^&?/]+)/,
    /(?:youtu\.be\/)([^&?/]+)/,
    /(?:youtube\.com\/embed\/)([^&?/]+)/,
    /(?:youtube\.com\/shorts\/)([^&?/]+)/
  ];
  for (const p of patterns) {
    const m = url.match(p);
    if (m) return m[1];
  }
  if (/^[A-Za-z0-9_-]{11}$/.test(url)) return url;
  return null;
}

window.updateMediaField = updateMediaField;
window.updateYoutubePreview = updateYoutubePreview;

window.addToCart = async (productId, qty = 1, colour = "", btnElement = null) => {
  if (btnElement) toggleButtonLoading(btnElement, true, "Inaongeza...");
  qty = Math.max(1, Math.min(99, parseInt(qty) || 1));

  if (!currentUser) {
    toast("Please log in to add items to your cart.", "warning");
    if (btnElement) toggleButtonLoading(btnElement, false);
    setTimeout(() => { hideAllViews(); show($("authView")); }, 700);
    return;
  }

  const product = _allPublicProducts.find(p => p.id === productId);
  if (!product) { 
    toast("Product not found.", "error"); 
    if (btnElement) toggleButtonLoading(btnElement, false);
    return; 
  }

  try {
    const existingQ = query(
      collection(db, "carts"),
      where("userId", "==", currentUser.uid),
      where("productId", "==", productId)
    );
    const existingSnap = await getDocs(existingQ);
    const sameColour = existingSnap.docs.find(d => (d.data().colour || "") === (colour || ""));

    if (sameColour) {
      const newQty = (sameColour.data().qty || 1) + qty;
      await updateDoc(doc(db, "carts", sameColour.id), { qty: newQty });
      toast(`🛒 Cart updated (Qty: ${newQty}${colour ? " · " + colour : ""})`, "success");
    } else {
      await addDoc(collection(db, "carts"), {
        userId: currentUser.uid,
        productId,
        name: product.name,
        price: product.price,
        image: product.image || product.mediaUrl || "",
        mediaType: product.mediaType || "image",
        shippingType: product.shippingType || "free",
        shippingFee: product.shippingFee || "Free",
        colour: colour || "",
        qty,
        addedAt: serverTimestamp()
      });
      toast(`🛒 Added ${qty} item${qty > 1 ? "s" : ""}${colour ? " · " + colour : ""}!`, "success");
    }

    // ============================================================
    // ONGEZA TAKWIMU YA "ADDED TO CART"
    // ============================================================
    try {
      await updateDoc(doc(db, "products", productId), {
        "stats.addedToCart": increment(1)
      });
    } catch (e) { console.error("Stats update error:", e); }

    $("productModal").classList.remove("active");
    setTimeout(() => openUserCartPanel(), 400);
  } catch (err) {
    console.error("addToCart error:", err);
    toast("Failed to add to cart.", "error");
  } finally {
    if (btnElement) toggleButtonLoading(btnElement, false);
  }
};

window.placeOrder = async (productId, qty = 1, colour = "", btnElement = null) => {
  if (btnElement) toggleButtonLoading(btnElement, true, "Inatuma...");
  
  qty = Math.max(1, Math.min(99, parseInt(qty) || 1));

  if (!currentUser) {
    toast("Please log in to place an order.", "warning");
    if (btnElement) toggleButtonLoading(btnElement, false);
    setTimeout(() => { hideAllViews(); show($("authView")); }, 700);
    return;
  }

  const product = _allPublicProducts.find(p => p.id === productId);
  if (!product) { 
    toast("Product not found.", "error"); 
    if (btnElement) toggleButtonLoading(btnElement, false);
    return; 
  }

  try {
    const existingQ = query(
      collection(db, "carts"),
      where("userId", "==", currentUser.uid),
      where("productId", "==", productId)
    );
    const existingSnap = await getDocs(existingQ);
    const sameColour = existingSnap.docs.find(d => (d.data().colour || "") === (colour || ""));

    if (sameColour) {
      const newQty = (sameColour.data().qty || 1) + qty;
      await updateDoc(doc(db, "carts", sameColour.id), { qty: newQty });
    } else {
      await addDoc(collection(db, "carts"), {
        userId: currentUser.uid,
        productId, name: product.name, price: product.price,
        image: product.image || product.mediaUrl || "",
        mediaType: product.mediaType || "image",
        shippingType: product.shippingType || "free",
        shippingFee: product.shippingFee || "Free",
        colour: colour || "", qty, addedAt: serverTimestamp()
      });
    }

    $("productModal").classList.remove("active");
    toast(`⚡ Proceeding to payment…`, "success");

    setTimeout(async () => { await openPaymentFromCart(); }, 400);
  } catch (err) {
    console.error("placeOrder error:", err);
    toast("Failed to place order.", "error");
  } finally {
    if (btnElement) toggleButtonLoading(btnElement, false);
  }
};

// ============================================================
// PRODUCT MODAL — QUANTITY STEPPER
// ============================================================
let _modalQty = 1;

function setModalQty(n) {
  _modalQty = Math.max(1, Math.min(99, n));
  const input = $("qtyInput");
  if (input) input.value = _modalQty;
  
  // Disable − at 1, + at 99
  $("qtyMinus").disabled = _modalQty <= 1;
  $("qtyPlus").disabled = _modalQty >= 99;
}

// Wire buttons (once)
if (!$("qtyPlus")?._wired) {
  $("qtyPlus")?.addEventListener("click", () => setModalQty(_modalQty + 1));
  $("qtyMinus")?.addEventListener("click", () => setModalQty(_modalQty - 1));
  if ($("qtyPlus")) $("qtyPlus")._wired = true;
}

window.setModalQty = setModalQty;




// Bulletproof detection
function isMobile() {
  const hasTouch = ('ontouchstart' in window) || navigator.maxTouchPoints > 0;
  if (!hasTouch) return false;
  const noHover = window.matchMedia("(hover: none)").matches;
  const coarsePointer = window.matchMedia("(pointer: coarse)").matches;
  return noHover && coarsePointer;
}

// ---------- Normalize URL / handle ----------
function normalizeUrl(value, platform) {
  if (!value) return "#";
  let v = String(value).trim();

  if (platform && /^@?[\w.\-]+$/.test(v) && !v.includes(".") && !/^https?:/i.test(v)) {
    const h = v.replace(/^@/, "");
    const map = {
      facebook:  `https://facebook.com/${h}`,
      instagram: `https://instagram.com/${h}`,
      whatsapp:  `https://wa.me/${h.replace(/\D/g, "")}`,
      tiktok:    `https://tiktok.com/@${h}`,
      twitter:   `https://twitter.com/${h}`,
      youtube:   `https://youtube.com/@${h}`,
      linkedin:  `https://linkedin.com/in/${h}`,
      telegram:  `https://t.me/${h}`,
      snapchat:  `https://snapchat.com/add/${h}`,
      pinterest: `https://pinterest.com/${h}`
    };
    return map[platform] || v;
  }
  if (!/^https?:\/\//i.test(v)) return "https://" + v;
  return v;
}

// ---------- Default icon per type ----------
function defaultContactIcon(c) {
  if (c.icon) return c.icon;
  if (c.type === "phone") return "📞";
  if (c.type === "email") return "✉️";
  if (c.type === "social") {
    const map = {
      facebook: "📘", instagram: "📷", whatsapp: "💬", tiktok: "🎵",
      twitter: "🐦", youtube: "▶️", linkedin: "💼", telegram: "✈️",
      snapchat: "👻", pinterest: "📌", other: "🔗"
    };
    return map[c.platform] || "🔗";
  }
  return "🔧";
}

function buildContactAction(c) {
  const type = (c.type || "").toLowerCase();
  const platform = (c.platform || "").toLowerCase();
  const raw = String(c.value || "").trim();
  const mobile = isMobile();
  
  // ---------- 📞 PHONE ----------
  if (type === "phone") {
    const clean = raw.replace(/[^\d+]/g, "");
    
    if (!mobile) {
      // Desktop → copy
      return { mode: "copy", copyValue: raw, hint: "Copy number" };
    }
    
    return { mode: "call", href: "tel:" + clean, hint: "Tap to call" };
  }
  
  // ---------- ✉️ EMAIL ----------
  if (type === "email") {
    const subject = encodeURIComponent(c.emailSubject || `Inquiry — ${c.label || "Website"}`);
    const body = encodeURIComponent(c.emailBody || "Hello,\n\nI'm reaching out from your website.\n\nThanks!");
    
    if (!mobile) {
      // Desktop → copy
      return { mode: "copy", copyValue: raw, hint: "Copy email" };
    }
    
    return {
      mode: "email",
      href: `mailto:${raw}?subject=${subject}&body=${body}`,
      hint: "Tap to compose email"
    };
  }
  
  // ---------- 💬 WHATSAPP ----------
  if (platform === "whatsapp") {
    const num = raw.replace(/\D/g, "");
    return {
      mode: "message",
      href: `https://wa.me/${num}`,
      target: "_blank",
      hint: "Tap to message"
    };
  }
  
  // ---------- 🔗 SOCIAL ----------
  if (type === "social") {
    return {
      mode: "open",
      href: normalizeUrl(raw, platform),
      target: "_blank",
      hint: "Tap to open"
    };
  }
  
  // ---------- 🔧 OTHER ----------
  if (/^https?:\/\//i.test(raw) || /^www\./i.test(raw)) {
    return {
      mode: "open",
      href: normalizeUrl(raw),
      target: "_blank",
      hint: "Tap to open"
    };
  }
  
  return { mode: "copy", copyValue: raw, hint: "Tap to copy" };
}

// ============================================================
// LOAD CONTACTS — homepage renderer
// ============================================================
function loadContacts() {
  console.log("🔵 loadContacts() started");

  const container = document.getElementById("contactContainer");
  if (!container) {
    console.error("❌ #contactContainer NOT FOUND");
    return;
  }

  const q = query(collection(db, "contacts"), where("active", "==", true));

  onSnapshot(q,
    (snap) => {
      console.log("📥 Contacts snapshot. Active:", snap.size);
      container.innerHTML = "";

      if (snap.empty) {
        container.innerHTML = '<p class="about-desc">No contact information yet.</p>';
        return;
      }

      const items = [];
      snap.forEach(d => items.push({ id: d.id, ...d.data() }));
      items.sort((a, b) => (a.order || 0) - (b.order || 0));

      items.forEach(c => {
        try {
          const icon   = c.icon || defaultContactIcon(c);
          const action = buildContactAction(c);

          console.log("   🔧", c.type, c.platform || "—", "→", action.mode, action.href);

          const card = document.createElement("a");
          card.className = "contact-card";
          card.dataset.type = c.type || "";
          if (c.platform) card.dataset.platform = c.platform;
          card.title = action.hint;

          // ---- Bind the action ----
          if (action.mode === "copy") {
            card.href = "javascript:void(0)";
            card.addEventListener("click", (e) => {
              e.preventDefault();
              if (navigator.clipboard) {
                navigator.clipboard.writeText(action.copyValue)
                  .then(() => toast("📋 Copied: " + action.copyValue, "success"))
                  .catch(() => toast("Copy failed.", "error"));
              } else {
                const tmp = document.createElement("input");
                tmp.value = action.copyValue;
                document.body.appendChild(tmp);
                tmp.select();
                document.execCommand("copy");
                tmp.remove();
                toast("📋 Copied: " + action.copyValue, "success");
              }
            });
          } else {
            card.href = action.href;
            if (action.target) {
              card.target = action.target;
              card.rel = "noopener noreferrer";
            }
          }

          // ---- Build visible content ----
          // ---- Build visible content ----
const iconEl = document.createElement("span");
iconEl.className = "contact-icon";
iconEl.innerHTML = icon;

const labelEl = document.createElement("span");
labelEl.className = "contact-label";
labelEl.textContent = c.label || "";

card.appendChild(iconEl);
card.appendChild(labelEl);

// ============================================================
// Always show the value for phone, email, and other
// (hide raw URL for social links — the label says it all)
// ============================================================
const shouldShowValue =
  c.type === "phone" ||
  c.type === "email" ||
  c.type === "other";

if (shouldShowValue) {
  const valueEl = document.createElement("span");
  valueEl.className = "contact-value";
  valueEl.innerHTML = formatDescription(c.value || "");
  card.appendChild(valueEl);
}

const hintEl = document.createElement("span");
hintEl.className = "contact-hint";
hintEl.textContent = action.hint;
card.appendChild(hintEl); 



          container.appendChild(card);
        } catch (err) {
          console.error("❌ Render error:", c, err);
        }
      });

      console.log("✅ Rendered", container.children.length, "cards");
    },
    (err) => {
      console.error("❌ Contacts listener error:", err.code, err.message);
      container.innerHTML = '<p class="about-desc">Failed to load contact info.</p>';
    }
  );
}


// ============================================================
// PAYMENT SYSTEM — USER SIDE (Cash & Mkopo)
// ============================================================
let _payMethods = [];
let _balMethods = [];
let _balCurrentType = "bank";
let _payCurrentType = "bank"; // bank, mobile, lipa
let _payCurrentPlan = "cash"; // cash, mkopo
let _payPendingOrder = null;
let _payCalculatedAmounts = { total: 0, advance: 0, balance: 0 };

// Load active payment methods
onSnapshot(query(collection(db, "payments"), where("active", "==", true)), (snap) => {
  _payMethods = [];
  snap.forEach(d => _payMethods.push({ id: d.id, ...d.data() }));
  _payMethods.sort((a, b) => (a.order || 0) - (b.order || 0));
  populatePayMethods();
});

// Tabs for Bank/Mobile/Lipa
document.querySelectorAll(".pay-method-tab").forEach(btn => {
  btn.addEventListener("click", () => {
    document.querySelectorAll(".pay-method-tab").forEach(b => b.classList.remove("active"));
    btn.classList.add("active");
    _payCurrentType = btn.dataset.methodtype;
    populatePayMethods();
  });
});

// Tabs for Cash / Mkopo
document.querySelectorAll(".pay-type-btn").forEach(btn => {
  btn.addEventListener("click", () => {
    document.querySelectorAll(".pay-type-btn").forEach(b => b.classList.remove("active"));
    btn.classList.add("active");
    _payCurrentPlan = btn.dataset.paytype;
    
    // Toggle UI
    if (_payCurrentPlan === "cash") {
      $("cashInfoBox").classList.remove("hidden");
      $("mkopoInfoBox").classList.add("hidden");
      $("mkopoExtraFields").classList.add("hidden");
    } else {
      $("cashInfoBox").classList.add("hidden");
      $("mkopoInfoBox").classList.remove("hidden");
      $("mkopoExtraFields").classList.remove("hidden");
    }
  });
});

function populatePayMethods() {
  const sel = $("payMethodSelect");
  if (!sel) return;
  sel.innerHTML = "";
  
  const filtered = _payMethods.filter(m => m.type === _payCurrentType);
  
  if (filtered.length === 0) {
    sel.innerHTML = `<option value="__manual__">⚠️ Hakuna njia iliyowekwa (Tumia maelezo ya mkono)</option>`;
    $("payMethodDetails").classList.add("hidden");
    return;
  }
  
  sel.innerHTML = `<option value="">— Chagua Njia —</option>`;
  filtered.forEach(m => {
    const opt = document.createElement("option");
    opt.value = m.id;
    opt.textContent = m.name;
    sel.appendChild(opt);
  });
}

$("payMethodSelect")?.addEventListener("change", (e) => {
  const id = e.target.value;
  const m = _payMethods.find(x => x.id === id);
  if (!m) { $("payMethodDetails").classList.add("hidden"); return; }
  
  $("payMethodDetails").classList.remove("hidden");
  $("payMethodName").textContent = m.name || "";
  $("payAccountName").textContent = m.accountName ? "👤 " + m.accountName : "";
  $("payAccountNumber").textContent = m.accountNumber ? "🔢 " + m.accountNumber : "";
  
  const lipa = $("payLipaNumber");
  if (m.lipaNumber) {
    lipa.textContent = "🔢 Lipa No: " + m.lipaNumber;
    lipa.classList.remove("hidden");
  } else {
    lipa.classList.add("hidden");
  }
  
  $("payInstructions").textContent = m.instructions || autoInstructions(m);
});

// Open Payment Modal
window.openPaymentModal = (cartItems) => {
  if (!currentUser) {
    toast("Tafadhali ingia kwanza.", "warning");
    setTimeout(() => { hideAllViews(); show($("authView")); }, 700);
    return;
  }
  if (!cartItems || cartItems.length === 0) {
    toast("Cart yako ni tupu.", "warning");
    return;
  }

  _payPendingOrder = cartItems;

  // Calculate totals
  let subtotal = 0, shipTotal = 0;
  cartItems.forEach(c => {
    const p = parseMoney(c.price);
    const s = c.shippingType === "paid" ? parseMoney(c.shippingFee) : 0;
    subtotal += p * (c.qty || 1);
    shipTotal += s;
  });
  
  const total = subtotal + shipTotal;
  const advance = total / 2;
  const balance = total - advance;
  const installment = balance / 4; // Mgawanyo wa 4 kwa Mkopo

  _payCalculatedAmounts = { total, advance, balance, installment };

  // Populate UI
  $("payGrandTotal").textContent = formatMoney(total);
  $("advanceAmountDisplay").textContent = formatMoney(advance);
  $("mkopoAdvanceDisplay").textContent = formatMoney(advance);
  $("mkopoBalanceDisplay").textContent = formatMoney(balance);

  // Reset steps
  $("payStep1").classList.remove("hidden");
  $("payStep2").classList.add("hidden");
  $("payError").textContent = "";
  
  // Default plan to Cash
  _payCurrentPlan = "cash";
  document.querySelectorAll(".pay-type-btn").forEach(b => {
    b.classList.toggle("active", b.dataset.paytype === "cash");
  });
  $("cashInfoBox").classList.remove("hidden");
  $("mkopoInfoBox").classList.add("hidden");
  $("mkopoExtraFields").classList.add("hidden");

  // Pre-fill user info
  $("payFullName").value = currentUserData?.fullName || currentUserData?.username || "";
  $("payPhoneOrAccount").value = currentUserData?.phone || "";
  
  // Reset Mkopo fields
  $("payNida").value = "";
  $("payKins").value = "";
  $("payBankAccount").value = "";

  $("paymentModal").classList.add("active");
  document.body.style.overflow = "hidden";
};

window.closePaymentModal = () => {
  $("paymentModal").classList.remove("active");
  document.body.style.overflow = "";
};

// Submit Payment
window.submitPayment = async () => {
  const btn = $("paySubmitBtn");
  toggleButtonLoading(btn, true, "Inatuma...");

  const fullName = $("payFullName").value.trim();
  const phoneOrAcc = $("payPhoneOrAccount").value.trim();
  const methodId = $("payMethodSelect").value;

  if (!fullName || !phoneOrAcc) {
    toast("Jaza jina na namba ya simu/account.", "warning");
    toggleButtonLoading(btn, false);
    return;
  }

  if (_payCurrentPlan === "mkopo") {
    const nida = $("payNida").value.trim();
    const kins = $("payKins").value.trim();
    if (!nida || !kins) {
      toast("Kwa Mkopo, Namba ya NIDA na Taarifa muhimu (Kins) zinatakiwa.", "warning");
      toggleButtonLoading(btn, false);
      return;
    }
  }

  const method = _payMethods.find(m => m.id === methodId) || {
    id: "__manual__", name: "Manual", type: _payCurrentType
  };

  const items = _payPendingOrder.map(c => ({
    productId: c.productId, name: c.name, price: c.price,
    qty: c.qty || 1, image: c.image || "", colour: c.colour || "",
    shippingFee: c.shippingFee || "Free", shippingType: c.shippingType || "free"
  }));

  const reference = "ORD-" + Date.now().toString(36).toUpperCase();

  const orderData = {
    userId: currentUser.uid,
    userName: currentUserData.username || "",
    userPhone: currentUserData.phone || "",
    items,
    subtotal: _payCalculatedAmounts.total,
    grandTotal: _payCalculatedAmounts.total,
    
    paymentPlan: _payCurrentPlan,
    advancePaid: _payCalculatedAmounts.advance,
    remainingBalance: _payCalculatedAmounts.balance,
    installmentAmount: _payCurrentPlan === "mkopo" ? _payCalculatedAmounts.installment : 0,
    
    installments: _payCurrentPlan === "mkopo" ? [
      { id: 1, amount: _payCalculatedAmounts.installment, status: 'unpaid', dueDate: null },
      { id: 2, amount: _payCalculatedAmounts.installment, status: 'unpaid', dueDate: null },
      { id: 3, amount: _payCalculatedAmounts.installment, status: 'unpaid', dueDate: null },
      { id: 4, amount: _payCalculatedAmounts.installment, status: 'unpaid', dueDate: null }
    ] : [],
    
    paymentMethodId: method.id,
    paymentMethodName: method.name,
    paymentType: method.type,
    
    payerName: fullName,
    payerPhone: phoneOrAcc,
    payerNida: _payCurrentPlan === "mkopo" ? $("payNida").value.trim() : "",
    payerKins: _payCurrentPlan === "mkopo" ? $("payKins").value.trim() : "",
    payerBankAccount: _payCurrentPlan === "mkopo" ? $("payBankAccount").value.trim() : "",

    reference,
    status: "pending_advance",
    createdAt: serverTimestamp()
  };

  try {
    // 1. Save Order
    await addDoc(collection(db, "orders"), orderData);

    // 2. Clear user's cart
    const cartQ = query(collection(db, "carts"), where("userId", "==", currentUser.uid));
    const cartSnap = await getDocs(cartQ);
    await Promise.all(cartSnap.docs.map(d => deleteDoc(doc(db, "carts", d.id))));

    // ============================================================
    // ONGEZA TAKWIMU YA "ORDERS" KWA KILA BIDHAA
    // ============================================================
    for (const item of items) {
      if (item.productId) {
        try {
          await updateDoc(doc(db, "products", item.productId), {
            "stats.orders": increment(item.qty || 1)
          });
        } catch (e) { console.error("Stats update error:", e); }
      }
    }

    // 3. Show success
    $("payReference").textContent = reference;
    $("payStep2Msg").textContent = _payCurrentPlan === "cash" 
      ? "Umealipa kianzio cha Cash. Admin anahakiki malipo yako."
      : "Maombi ya Mkopo yamepokelewa. Admin anahakiki taarifa zako.";
      
    $("payStep1").classList.add("hidden");
    $("payStep2").classList.remove("hidden");
    toast("✅ Maombi yamefanikiwa!", "success");

  } catch (err) {
    console.error(err);
    toast("Imeshindikana kutuma maombi. Jaribu tena.", "error");
  } finally {
    toggleButtonLoading(btn, false);
  }
};
// ============================================================
// ADMIN — PAYMENT METHODS CRUD
// ============================================================
function setupPaymentsAdmin() {
  const form = $("paymentForm");
  if (!form) return;

  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    const id = $("payId").value;
    const type = document.querySelector('input[name="payType"]:checked').value;
    const name = $("payNameInput").value.trim();
    const accountName = $("payAccountNameInput").value.trim();
    const accountNumber = $("payAccountNumberInput").value.trim();
    const phone = $("payPhoneInput").value.trim();
    const lipaNumber = $("payLipaInput").value.trim();
    const order = parseInt($("payOrderInput").value) || 1;
    const active = $("payActiveInput").checked;
    let instructions = $("payInstructionsInput").value.trim();

    if (!name) { toast("Method name required.", "warning"); return; }
    if (type === "bank" && !accountNumber) { toast("Account number required for bank.", "warning"); return; }
    if (type === "mobile" && !phone) { toast("Phone required for mobile money.", "warning"); return; }
    if (type === "lipa" && !lipaNumber) { toast("Lipa Number required.", "warning"); return; }

    // Auto-generate if blank
    if (!instructions) {
      instructions = autoInstructions({ type, accountName, accountNumber, phone, lipaNumber });
    }

    const data = {
      type, name, accountName, accountNumber, phone, lipaNumber,
      instructions, order, active, updatedAt: serverTimestamp()
    };

    try {
      if (id) {
        await updateDoc(doc(db, "payments", id), data);
        toast("Payment method updated.", "success");
      } else {
        data.createdAt = serverTimestamp();
        await addDoc(collection(db, "payments"), data);
        toast("Payment method added.", "success");
      }
      resetPaymentForm();
    } catch (err) {
      console.error(err);
      toast("Save failed.", "error");
    }
  });

  onSnapshot(collection(db, "payments"), (snap) => {
    const list = $("adminPaymentList");
    list.innerHTML = "";
    $("adPayCount").textContent = snap.size;
    if (snap.empty) {
      list.innerHTML = '<p class="ud-empty">No payment methods yet.</p>';
      return;
    }
    const arr = [];
    snap.forEach(d => arr.push({ id: d.id, ...d.data() }));
    arr.sort((a,b) => (a.order||0)-(b.order||0));

    arr.forEach(p => {
      const icon = p.type === "bank" ? "🏦" : p.type === "mobile" ? "📱" : "🔢";
      const div = document.createElement("div");
      div.className = "ad-item";
      div.innerHTML = `
        <div class="contact-icon" style="width:44px;height:44px;border-radius:50%;background:#f0f9ff;display:flex;align-items:center;justify-content:center;font-size:1.2rem;">${icon}</div>
        <div class="ad-item-body">
          <h5>${p.name} <span class="ad-badge ${p.active ? 'on':'off'}">${p.active ? 'Active':'Inactive'}</span></h5>
          <p>${p.type} · ${p.accountName || ""} · ${p.accountNumber || p.phone || p.lipaNumber || ""}</p>
        </div>
        <div class="ad-item-actions">
          <button class="btn-edit" onclick="editPayment('${p.id}')">Edit</button>
          <button class="btn-toggle" onclick="togglePayment('${p.id}', ${p.active})">${p.active ? 'Disable':'Enable'}</button>
          <button class="btn-delete" onclick="deletePayment('${p.id}')">Delete</button>
        </div>`;
      list.appendChild(div);
    });
  });
}

window.resetPaymentForm = () => {
  const f = $("paymentForm");
  if (!f) return;
  f.reset();
  $("payId").value = "";
  $("payActiveInput").checked = true;
  $("payOrderInput").value = 1;
  $("adPayFormTitle").textContent = "➕ Add Payment Method";
  f.querySelector(".btn-primary").textContent = "💾 Save Payment Method";
};

window.editPayment = async (id) => {
  const snap = await getDoc(doc(db, "payments", id));
  if (!snap.exists()) return toast("Not found.", "error");
  const p = snap.data();
  $("payId").value = id;
  document.querySelector(`input[name="payType"][value="${p.type}"]`).checked = true;
  $("payNameInput").value = p.name || "";
  $("payAccountNameInput").value = p.accountName || "";
  $("payAccountNumberInput").value = p.accountNumber || "";
  $("payPhoneInput").value = p.phone || "";
  $("payLipaInput").value = p.lipaNumber || "";
  $("payInstructionsInput").value = p.instructions || "";
  $("payOrderInput").value = p.order || 1;
  $("payActiveInput").checked = p.active !== false;
  $("adPayFormTitle").textContent = "✏️ Edit Payment Method";
  $("paymentForm").querySelector(".btn-primary").textContent = "💾 Update";
  adGo("payments");
};

window.togglePayment = async (id, cur) => {
  await updateDoc(doc(db, "payments", id), { active: !cur });
  toast(`Method ${!cur ? "activated":"deactivated"}.`, "success");
};

window.deletePayment = async (id) => {
  if (!confirm("Delete this payment method?")) return;
  await deleteDoc(doc(db, "payments", id));
  toast("Deleted.", "success");
};

// ============================================================
// ADMIN — ORDER APPROVAL
// ============================================================
function setupOrdersAdmin() {
  onSnapshot(collection(db, "orders"), (snap) => {
    const pendingList = $("adminPendingOrders");
    const allList = $("adminAllOrders");
    if (!pendingList || !allList) return;
    
    const orders = [];
    snap.forEach(d => orders.push({ id: d.id, ...d.data() }));
    orders.sort((a, b) => (b.createdAt?.seconds || 0) - (a.createdAt?.seconds || 0));
    
    const pending = orders.filter(o => o.status === "pending");
    // ✅ Badge is updated by setupOrderCounters — no need to touch it here
    
    pendingList.innerHTML = "";
    if (pending.length === 0) {
      pendingList.innerHTML = '<p class="ud-empty">No pending orders.</p>';
    } else {
      pending.forEach(o => pendingList.appendChild(renderOrderCard(o, true)));
    }
    
    allList.innerHTML = "";
    if (orders.length === 0) {
      allList.innerHTML = '<p class="ud-empty">No orders yet.</p>';
    } else {
      orders.forEach(o => allList.appendChild(renderOrderCard(o, false)));
    }
  });
}

function renderOrderCard(o, isPending) {
  // 1. BADGES (Hali ya Order)
  const badgeClass = o.status === "completed" ? "on" : (o.status === "rejected_balance" || o.status === "rejected") ? "off" : "warn";
  let badgeText = "⏳ Inasubiri";
  if (o.status === "pending_advance") badgeText = "⏳ Inasubiri Advance";
  else if (o.status === "approved") badgeText = "✅ Advance Imelipwa";
  else if (o.status === "arrived_dar") badgeText = "🚢 Bandarini (Dai Salio)";
  else if (o.status === "pending_balance") badgeText = "⏳ Salio Linahakikiwa";
  else if (o.status === "rejected_balance") badgeText = "❌ Salio Limekataliwa";
  else if (o.status === "completed") badgeText = "✅ Umekamilika";
  else if (o.status === "rejected") badgeText = "❌ Imekataliwa";
  
  // 2. ITEMS
  const itemsHtml = (o.items || []).map(it => `
    <div class="bill-item">
      ${it.image ? `<img src="${it.image}" alt="">` : ""}
      <div class="bill-item-info">
        <p><strong>${it.name}</strong>${it.colour ? ` <span class="colour-tag">${it.colour}</span>` : ""}</p>
        <p>Qty: ${it.qty} · ${it.price}</p>
      </div>
    </div>`).join("");
  
  // 3. TAARIFA ZA ZIADA (Mkopo au Malipo ya Salio)
  let extraDetails = "";
  
  // A. Kama ni Mkopo (Onyesha NIDA na Kins)
  if (o.paymentPlan === "mkopo") {
    extraDetails += `
      <div style="background: #f8fafc; padding: 10px; border-radius: 8px; font-size: 0.85rem; margin-top: 8px;">
        <p><strong>Taarifa za Mkopo:</strong> NIDA: ${o.payerNida || "—"} | Kins: ${o.payerKins || "—"}</p>
      </div>
    `;
  }
  
  // B. Kama kuna malipo ya salio yanayohakikiwa (Onyesha taarifa za mlipaji)
  if (o.status === "pending_balance" && o.balancePaymentDetails) {
    extraDetails += `
      <div style="background: #f0f9ff; padding: 10px; border-radius: 8px; font-size: 0.85rem; margin-top: 8px; border: 1px solid #bae6fd;">
        <p><strong>Mlipaji wa Salio:</strong> ${o.balancePaymentDetails.payerName || "—"} (${o.balancePaymentDetails.payerPhone || "—"})</p>
        <p><strong>Njia:</strong> ${o.balancePaymentDetails.methodName || "—"} (${o.balancePaymentDetails.methodType || "—"})</p>
      </div>
    `;
  }
  
  // 4. KADI
  const div = document.createElement("div");
  div.className = "ud-item bill-card";
  div.innerHTML = `
    <div class="bill-head">
      <div>
        <h5>${o.reference || o.id.slice(0,8)} - ${o.paymentPlan ? o.paymentPlan.toUpperCase() : 'CASH'}</h5>
        <p class="bill-date">${o.userName} · ${o.userPhone || ""}</p>
      </div>
      <span class="ad-badge ${badgeClass}">${badgeText}</span>
    </div>
    
    <div class="bill-items">${itemsHtml}</div>
    ${extraDetails}
    
    <div class="bill-total" style="flex-direction: column; align-items: flex-start; gap: 4px; margin-top: 10px;">
      <div><span>Jumla (Total):</span> <strong>${formatMoney(o.grandTotal)}</strong></div>
      <div style="color: #dc2626;"><span>Salio (Balance):</span> <strong>${formatMoney(o.remainingBalance || 0)}</strong></div>
    </div>
    
    <div class="bill-actions">
      <!-- KITUFE CHA KUIDHINISHA ADVANCE -->
      ${o.status === "pending_advance" ? `
        <button class="btn-primary" onclick="approveOrder('${o.id}')">✅ Thibitisha Advance</button>
        <button class="btn-delete" onclick="rejectOrder('${o.id}')">❌ Kataa Advance</button>
      ` : ""}
      
      <!-- KITUFE CHA KUIDHINISHA MALIPO YA SALIO -->
      ${o.status === "pending_balance" ? `
        <button class="btn-primary" style="background: #22c55e;" onclick="approveBalance('${o.id}')">✅ Thibitisha Malipo</button>
        <button class="btn-delete" onclick="rejectBalance('${o.id}')">❌ Kataa Malipo</button>
      ` : ""}
      
      <!-- KAMA MZIGO UMEFIKA BANDARINI LAKINI MTEAJA HAJALIPA -->
      ${o.status === "arrived_dar" ? `
        <p style="font-size: 0.85rem; color: #64748b; width: 100%; text-align: center; padding: 8px; background: #f1f5f9; border-radius: 6px;">
          ⏳ Inasubiri mteja alipe salio...
        </p>
      ` : ""}
      
      <!-- KAMA UMESHAKAMILIKA -->
      ${o.status === "completed" ? `
        <button class="btn-secondary" onclick="downloadAll('${o.id}')">📄 Pakua Hati</button>
      ` : ""}
    </div>
  `;
  return div;
}

// ============================================================
// ADMIN — APPROVE ORDER (opens route modal)
// ============================================================
let _approveOrderId = null;

window.approveOrder = async (id, btnElement) => {
  if (btnElement) toggleButtonLoading(btnElement, true, "Inathibitisha...");
  if (!confirm("Thibitisha malipo ya Advance?")) {
    if (btnElement) toggleButtonLoading(btnElement, false);
    return;
  }
  
  try {
    const orderSnap = await getDoc(doc(db, "orders", id));
    if (!orderSnap.exists()) return;
    const order = orderSnap.data();
    
    await updateDoc(doc(db, "orders", id), {
      status: "approved",
      approvedAt: serverTimestamp(),
      approvedBy: currentUser.uid
    });
    
    await addDoc(collection(db, "progress"), {
      userId: order.userId,
      orderId: id,
      orderRef: order.reference || id.slice(0, 8).toUpperCase(),
      productName: (order.items?.[0]?.name || "Order") + (order.items?.length > 1 ? ` +${order.items.length - 1} more` : ""),
      price: order.grandTotal,
      items: order.items || [],
      trackingId: "TRK-" + Date.now().toString(36).toUpperCase(),
      stage: 1,
      stages: [
        { key: 1, label: "Order Confirmed", place: "China Warehouse", done: true, at: new Date().toISOString() },
        { key: 2, label: "Packed & Ready", place: "China Warehouse", done: false, at: null },
        { key: 3, label: "In Transit (Safarini)", place: "China → Tanzania", done: false, at: null },
        { key: 4, label: "Arrived Dar es Salaam", place: "Dar es Salaam", done: false, at: null },
        { key: 5, label: "Delivered", place: "Customer Address", done: false, at: null }
      ],
      contactPhone: order.userPhone || "",
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp()
    });
    
    toast("✅ Advance imethibitishwa. Mzigo umesajiliwa kwenye Shipments.", "success");
  } catch (err) {
    console.error(err);
    toast("Imeshindikana kuthibitisha.", "error");
  } finally {
    if (btnElement) toggleButtonLoading(btnElement, false);
  }
};

window.closeApproveModal = () => {
  $("approveOrderModal").classList.remove("active");
  document.body.style.overflow = "";
  _approveOrderId = null;
};

// Route chip shortcuts — click to fill the corresponding input
document.querySelectorAll(".route-chip").forEach(chip => {
  chip.addEventListener("click", () => {
    const targetId = chip.dataset.target;
    const val = chip.dataset.val;
    const input = document.getElementById(targetId);
    if (input) input.value = val;
  });
});

// Submit
$("approveOrderForm")?.addEventListener("submit", async (e) => {
  e.preventDefault();
  
  const errEl = $("approveError");
  errEl.textContent = "";
  
  const id = _approveOrderId;
  if (!id) return;
  
  const from = $("approveFromInput").value.trim();
  const to = $("approveToInput").value.trim();
  let tracking = $("approveTrackingInput").value.trim();
  const note = $("approveNoteInput").value.trim();
  
  if (!from) { errEl.textContent = "Enter where the package is coming from."; return; }
  if (!to) { errEl.textContent = "Enter where the package is going."; return; }
  
  if (!tracking) {
    tracking = "TRK-" + Date.now().toString(36).toUpperCase();
  }
  
  const btn = $("approveSubmitBtn");
  const origText = btn.textContent;
  btn.disabled = true;
  btn.textContent = "Approving…";
  
  try {
    const snap = await getDoc(doc(db, "orders", id));
    if (!snap.exists()) throw new Error("Order gone");
    const order = snap.data();
    
    // 1) Mark order approved
    await updateDoc(doc(db, "orders", id), {
      status: "approved",
      approvedAt: serverTimestamp(),
      approvedBy: currentUser.uid
    });
    
    // 2) Create progress doc with route
    await addDoc(collection(db, "progress"), {
      userId: order.userId,
      orderId: id,
      orderRef: order.reference || id.slice(0, 8).toUpperCase(),
      productName: (order.items?.[0]?.name || "Order") +
        (order.items?.length > 1 ? ` +${order.items.length - 1} more` : ""),
      price: formatMoney(order.grandTotal || 0),
      items: order.items || [],
      trackingId: tracking,
      
      // ---- ROUTE ----
      from, // e.g. "Guangzhou, China"
      to, // e.g. "Dar es Salaam, Tanzania"
      note, // optional customer note
      
      // ---- Journey stages ----
      stage: 1,
      stages: [
        { key: 1, label: "Order Confirmed", place: from, done: true, at: new Date().toISOString() },
        { key: 2, label: "Packed & Ready", place: from, done: false, at: null },
        { key: 3, label: "In Transit (Safarini)", place: `${from} → ${to}`, done: false, at: null },
        { key: 4, label: "Arrived Destination", place: to, done: false, at: null },
        { key: 5, label: "Delivered", place: "Customer Address", done: false, at: null }
      ],
      
      // ---- WhatsApp follow-up ----
      contactPhone: order.userPhone || "",
      adminPhone: currentUserData?.phone || "",
      
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp()
    });
    
    toast("✅ Order approved. Route saved & tracking started.", "success", 4000);
    closeApproveModal();
  } catch (err) {
    console.error(err);
    errEl.textContent = "Failed to approve order.";
  } finally {
    btn.disabled = false;
    btn.textContent = origText;
  }
});

// Close on backdrop + Escape
$("approveOrderModal")?.addEventListener("click", (e) => {
  if (e.target.id === "approveOrderModal") closeApproveModal();
});
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape" && $("approveOrderModal")?.classList.contains("active")) {
    closeApproveModal();
  }
});

window.rejectOrder = async (id) => {
  if (!confirm("Reject this order?")) return;
  await updateDoc(doc(db, "orders", id), {
    status: "rejected",
    rejectedAt: serverTimestamp()
  });
  toast("Order rejected.", "info");
};

// ============================================================
// HELPER — open the user's Cart panel from anywhere
// ============================================================
async function openUserCartPanel() {
  // Make sure we're on the user dashboard
  if (currentRole === "superadmin") {
    hideAllViews(); show($("superDashboard"));
    return;
  }
  if (currentRole === "admin") {
    hideAllViews(); show($("adminDashboard"));
    return;
  }

  // Show user dashboard
  hideAllViews();
  show($("userDashboard"));

  // Ensure the cart listeners are wired
  if (typeof renderUserDashboard === "function") renderUserDashboard();

  // Switch to the cart panel
  setTimeout(() => {
    if (typeof udGo === "function") udGo("cart");
  }, 150);
}
window.openUserCartPanel = openUserCartPanel;

// ============================================================
// HELPER — pull current cart and open the Payment modal
// ============================================================
async function openPaymentFromCart() {
  if (!currentUser) {
    toast("Please log in first.", "warning");
    setTimeout(() => { hideAllViews(); show($("authView")); }, 700);
    return;
  }

  const q = query(collection(db, "carts"), where("userId", "==", currentUser.uid));
  const snap = await getDocs(q);

  if (snap.empty) {
    toast("Your cart is empty.", "warning");
    return;
  }

  const items = [];
  snap.forEach(d => items.push({ id: d.id, ...d.data() }));

  openPaymentModal(items);
}
window.openPaymentFromCart = openPaymentFromCart;

// ============================================================
// BUILD USER DETAILS BLOCK (used inside every document)
// ============================================================
async function buildUserDetailsBlock(order) {
  // Prefer the live user doc; fall back to order snapshot
  let u = {};
  try {
    if (order.userId) {
      const snap = await getDoc(doc(db, "users", order.userId));
      if (snap.exists()) u = snap.data();
    }
  } catch (e) { /* ignore */ }

  const name    = u.username   || order.userName  || "—";
  const phone   = u.phone      || order.userPhone || "—";
  const email   = u.email      || "—";
  const joined  = u.createdAt?.toDate
    ? u.createdAt.toDate().toLocaleDateString()
    : "—";
  const address = u.address || u.location || "—";
  const role    = u.role    || "user";

  return `
    <div class="doc-user">
      <h3>👤 Customer Details</h3>
      <div class="doc-user-grid">
        <p><strong>Full Name:</strong> ${name}</p>
        <p><strong>Phone:</strong> ${phone}</p>
        <p><strong>Email:</strong> ${email}</p>
        <p><strong>Address:</strong> ${address}</p>
        <p><strong>Member Since:</strong> ${joined}</p>
        <p><strong>Role:</strong> ${role}</p>
      </div>
    </div>
  `;
}

// ---------- Robust close ----------
function closeDoc() {
  // Strategy 1: plain close
  try { window.close(); } catch (e) {}

  // Strategy 2: after a short delay, if we're still here, go blank + close
  setTimeout(() => {
    try {
      if (!window.closed) {
        window.open("", "_self");
        window.close();
      }
    } catch (e) {}
  }, 120);

  // Strategy 3: if still alive, go back / show message
  setTimeout(() => {
    try {
      if (!window.closed) {
        if (window.history.length > 1) {
          window.history.back();
        } else {
          // Last resort — tell the user
          const t = document.getElementById("docToast");
          if (t) {
            t.textContent = "Please close this tab manually (Ctrl+W / ⌘W)";
            t.className = "doc-toast show error";
            clearTimeout(t._timer);
            t._timer = setTimeout(() => t.className = "doc-toast error", 5000);
          }
        }
      }
    } catch (e) {}
  }, 400);
}

// ============================================================
// ADMIN — SHIPMENT PROGRESS CONTROL
// ============================================================
function setupProgressAdmin() {
  const q = query(collection(db, "progress"));
  onSnapshot(q, (snap) => {
    const list = $("adminProgressList");
    if (!list) return;
    list.innerHTML = "";

    if (snap.empty) {
      list.innerHTML = '<p class="ud-empty">No shipments yet.</p>';
      return;
    }

    const arr = [];
    snap.forEach(d => arr.push({ id: d.id, ...d.data() }));
    arr.sort((a, b) => (b.createdAt?.seconds || 0) - (a.createdAt?.seconds || 0));

    arr.forEach(p => {
      const stageLabels = ["Ordered", "Packed", "Safarini", "Dar es Salaam", "Delivered"];
      const currentLabel = stageLabels[(p.stage || 1) - 1];

      const stagesHtml = (p.stages || []).map(s => `
        <div class="ad-stage ${s.done ? 'done' : ''}">
          <span class="ad-stage-dot">${s.done ? "✓" : s.key}</span>
          <div>
            <p class="ad-stage-label">${s.label}</p>
            <p class="ad-stage-place">${s.place}</p>
          </div>
        </div>`).join("");

      const div = document.createElement("div");
div.className = "ud-item bill-card";
div.innerHTML = `
  <div class="bill-head">
    <div>
      <h5>${escapeHtml(p.orderRef || "—")} — ${escapeHtml(p.productName || "")}</h5>
      <p class="bill-date">Tracking: ${p.trackingId || "—"}</p>
      <p class="bill-date">Customer phone: ${p.contactPhone || "—"}</p>
    </div>
    <span class="ad-badge on">Stage ${p.stage}/5 · ${currentLabel}</span>
  </div>

  ${(p.from || p.to) ? `
    <div class="progress-route compact">
      <div class="progress-route-point">
        <span class="progress-route-label">FROM</span>
        <span class="progress-route-city">${escapeHtml(p.from || "—")}</span>
      </div>
      <div class="progress-route-line"><span class="progress-route-arrow">→</span></div>
      <div class="progress-route-point">
        <span class="progress-route-label">TO</span>
        <span class="progress-route-city">${escapeHtml(p.to || "—")}</span>
      </div>
    </div>
  ` : ""}

  <div class="ad-stage-list">${stagesHtml}</div>

  <div class="bill-actions">
    <button class="btn-secondary" onclick="advanceProgress('${p.id}')">
      ⏭️ Advance to Next Stage
    </button>
    <button class="btn-secondary" onclick="setProgressStage('${p.id}')">
      🎯 Set Stage…
    </button>
    <button class="btn-delete" onclick="deleteProgress('${p.id}')">
      🗑️ Delete
    </button>
  </div>
`;
list.appendChild(div);
    });
  });
}

// Advance one stage
window.advanceProgress = async (progressId) => {
  try {
    const snap = await getDoc(doc(db, "progress", progressId));
    if (!snap.exists()) return;
    const p = snap.data();
    
    const nextStage = Math.min(5, (p.stage || 1) + 1);
    const updatedStages = (p.stages || []).map(s => ({
      ...s,
      done: s.key <= nextStage,
      at: s.key <= nextStage && !s.at ? new Date().toISOString() : s.at
    }));
    
    // 1. Update Progress doc
    await updateDoc(doc(db, "progress", progressId), {
      stage: nextStage,
      stages: updatedStages,
      updatedAt: serverTimestamp()
    });
    
    // 2. Detection: Kama stage ni 4, badilisha Order status kuwa arrived_dar
    if (nextStage === 4 && p.orderId) {
      await updateDoc(doc(db, "orders", p.orderId), {
        status: "arrived_dar",
        arrivedAt: serverTimestamp()
      });
      toast("🚢 Mzigo umefika Dar! Mteja atadaiwa salio.", "success", 5000);
    } else {
      toast(`✅ Mzigo umefika stage ${nextStage}/5`, "success");
    }
    
  } catch (err) {
    console.error(err);
    toast("Imeshindikana ku-advance.", "error");
  }
};

// ============================================================
// SET STAGE MODAL — replace / advance / reset
// ============================================================
let _stageModalCtx = {
  progressId: null,
  current: 1,
  mode: "replace",
  selected: null,
  advanceBy: null
};

// Opens the modal from the admin panel
window.setProgressStage = async (id) => {
  try {
    const snap = await getDoc(doc(db, "progress", id));
    if (!snap.exists()) return toast("Not found.", "error");
    const p = snap.data();
    
    _stageModalCtx = {
      progressId: id,
      current: p.stage || 1,
      mode: "replace",
      selected: null,
      advanceBy: null
    };
    
    // Fill header
    $("setStageOrderInfo").textContent = `Order: ${p.orderRef || id.slice(0, 8)} · ${p.productName || ""}`;
    $("stageCurrentValue").textContent = `${_stageModalCtx.current}/5 — ${stageLabel(_stageModalCtx.current)}`;
    
    // Reset mode
    document.querySelectorAll(".stage-mode-btn").forEach(b => {
      b.classList.toggle("active", b.dataset.mode === "replace");
    });
    $("stagePickerWrap").classList.remove("hidden");
    $("stageAdvanceWrap").classList.add("hidden");
    $("stageResetWrap").classList.add("hidden");
    
    // Reset picker
    document.querySelectorAll(".stage-opt").forEach(b => b.classList.remove("active"));
    document.querySelectorAll(".stage-adv-btn").forEach(b => b.classList.remove("active"));
    $("setStageError").textContent = "";
    
    $("setStageModal").classList.add("active");
    document.body.style.overflow = "hidden";
  } catch (err) {
    console.error(err);
    toast("Failed to load stage.", "error");
  }
};

window.closeSetStageModal = () => {
  $("setStageModal").classList.remove("active");
  document.body.style.overflow = "";
  _stageModalCtx = { progressId: null, current: 1, mode: "replace", selected: null, advanceBy: null };
};

// Stage label helper
function stageLabel(n) {
  const labels = ["Order Confirmed", "Packed & Ready", "In Transit (Safarini)", "Arrived Dar es Salaam", "Delivered"];
  return labels[(n || 1) - 1] || "";
}

// Mode buttons
document.querySelectorAll(".stage-mode-btn").forEach(btn => {
  btn.addEventListener("click", () => {
    const mode = btn.dataset.mode;
    _stageModalCtx.mode = mode;
    document.querySelectorAll(".stage-mode-btn").forEach(b => {
      b.classList.toggle("active", b === btn);
    });
    
    $("stagePickerWrap").classList.toggle("hidden", mode !== "replace");
    $("stageAdvanceWrap").classList.toggle("hidden", mode !== "advance");
    $("stageResetWrap").classList.toggle("hidden", mode !== "reset");
    $("setStageError").textContent = "";
  });
});

// Stage picker buttons
document.querySelectorAll(".stage-opt").forEach(btn => {
  btn.addEventListener("click", () => {
    _stageModalCtx.selected = parseInt(btn.dataset.stage);
    document.querySelectorAll(".stage-opt").forEach(b => {
      b.classList.toggle("active", b === btn);
    });
  });
});

// Advance buttons
document.querySelectorAll(".stage-adv-btn").forEach(btn => {
  btn.addEventListener("click", () => {
    _stageModalCtx.advanceBy = parseInt(btn.dataset.advance);
    document.querySelectorAll(".stage-adv-btn").forEach(b => {
      b.classList.toggle("active", b === btn);
    });
  });
});

// Apply
$("setStageApplyBtn")?.addEventListener("click", async () => {
  const { progressId, current, mode, selected, advanceBy } = _stageModalCtx;
  const errEl = $("setStageError");
  errEl.textContent = "";
  
  if (!progressId) return;
  
  let targetStage = current;
  
  if (mode === "replace") {
    if (!selected) { errEl.textContent = "Pick a stage to set."; return; }
    targetStage = selected;
  } else if (mode === "advance") {
    if (!advanceBy) { errEl.textContent = "Pick how many stages to advance."; return; }
    targetStage = Math.min(5, current + advanceBy);
    if (targetStage === current) {
      errEl.textContent = "Already at the final stage.";
      return;
    }
  } else if (mode === "reset") {
    targetStage = 1;
  }
  
  targetStage = Math.max(1, Math.min(5, targetStage));
  
  // Disable button
  const btn = $("setStageApplyBtn");
  btn.disabled = true;
  btn.textContent = "Applying…";
  
  try {
    const snap = await getDoc(doc(db, "progress", progressId));
    if (!snap.exists()) throw new Error("Progress doc gone");
    const p = snap.data();
    const now = new Date().toISOString();
    
    // Rebuild stages array
    const baseStages = (p.stages && p.stages.length === 5) ? p.stages : [
      { key: 1, label: "Order Confirmed", place: "China Warehouse", done: false, at: null },
      { key: 2, label: "Packed & Ready", place: "China Warehouse", done: false, at: null },
      { key: 3, label: "In Transit (Safarini)", place: "China → Tanzania", done: false, at: null },
      { key: 4, label: "Arrived Dar es Salaam", place: "Dar es Salaam", done: false, at: null },
      { key: 5, label: "Delivered", place: "Customer Address", done: false, at: null }
    ];
    
    const stages = baseStages.map(s => {
      if (s.key <= targetStage) {
        // Done — keep existing timestamp if already done, else stamp now
        return { ...s, done: true, at: s.at || now };
      } else {
        // Not done — clear timestamp
        return { ...s, done: false, at: null };
      }
    });
    
    await updateDoc(doc(db, "progress", progressId), {
      stage: targetStage,
      stages,
      updatedAt: serverTimestamp()
    });
    
    toast(`✅ Stage set to ${targetStage}/5 — ${stageLabel(targetStage)}`, "success", 3500);
    closeSetStageModal();
  } catch (err) {
    console.error(err);
    errEl.textContent = "Failed to update stage.";
  } finally {
    btn.disabled = false;
    btn.textContent = "✅ Apply";
  }
});

// Close on backdrop + Escape
$("setStageModal")?.addEventListener("click", (e) => {
  if (e.target.id === "setStageModal") closeSetStageModal();
});
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape" && $("setStageModal")?.classList.contains("active")) {
    closeSetStageModal();
  }
});

window.deleteProgress = async (id) => {
  if (!confirm("Delete this progress record?")) return;
  await deleteDoc(doc(db, "progress", id));
  toast("Deleted.", "success");
};

// ============================================================
// LOCATION — copy address to clipboard
// ============================================================
window.copyLocationAddress = async (btn) => {
  const text = "57PV+M45, Dar es Salaam, Tanzania";

  try {
    if (navigator.clipboard) {
      await navigator.clipboard.writeText(text);
    } else {
      // Fallback for older browsers / non-secure contexts
      const tmp = document.createElement("input");
      tmp.value = text;
      document.body.appendChild(tmp);
      tmp.select();
      document.execCommand("copy");
      tmp.remove();
    }

    toast("📋 Address copied!", "success");

    // Tiny visual feedback on the button itself
    if (btn) {
      const original = btn.innerHTML;
      btn.innerHTML = "✅ Copied!";
      btn.disabled = true;
      setTimeout(() => {
        btn.innerHTML = original;
        btn.disabled = false;
      }, 1600);
    }
  } catch (err) {
    console.error("Copy failed:", err);
    toast("Couldn't copy — please copy manually.", "error");
  }
};

// ============================================================
// LOCATION SETTINGS — admin editable
// ============================================================
(function setupLocationSettings() {
  const form = document.getElementById("locationSettingsForm");
  if (!form) return;

  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    const address    = document.getElementById("locationAddressInput").value.trim();
    const mapUrl     = document.getElementById("locationMapInput").value.trim();
    const directions = document.getElementById("locationDirectionsInput").value.trim();

    try {
      await setDoc(
        doc(db, "settings", "location"),
        { address, mapUrl, directions, updatedAt: serverTimestamp() },
        { merge: true }
      );
      toast("✅ Location saved.", "success");
    } catch (err) {
      console.error(err);
      toast("Failed to save location.", "error");
    }
  });

  onSnapshot(doc(db, "settings", "location"), (d) => {
    if (!d.exists()) return;
    const data = d.data();
    if (document.getElementById("locationAddressInput"))
      document.getElementById("locationAddressInput").value = data.address || "";
    if (document.getElementById("locationMapInput"))
      document.getElementById("locationMapInput").value = data.mapUrl || "";
    if (document.getElementById("locationDirectionsInput"))
      document.getElementById("locationDirectionsInput").value = data.directions || "";
  });
})();

// ============================================================
// PUBLIC LOCATION — apply saved settings
// ============================================================
onSnapshot(doc(db, "settings", "location"), (d) => {
  if (!d.exists()) return;
  const { address, mapUrl, directions } = d.data();

  const addrEl = document.getElementById("locationAddressText");
  if (addrEl && address) addrEl.textContent = address;

  const map = document.getElementById("mapFrame");
  if (map && mapUrl) map.src = mapUrl;

  const dirBtn = document.querySelector(".location-actions .btn-primary");
  if (dirBtn && directions) dirBtn.href = directions;

  // Update copy function target
  if (address) {
    window._locationAddress = address;
  }
});

// ============================================================
// ORDER COUNTERS — single source of truth for all badges
// ============================================================
function setupOrderCounters() {
  onSnapshot(collection(db, "orders"), (snap) => {
    const total = snap.size;
    const pending = snap.docs.filter(d => d.data().status === "pending").length;
    const approved = snap.docs.filter(d => d.data().status === "approved").length;
    const rejected = snap.docs.filter(d => d.data().status === "rejected").length;

    console.log("📊 Orders:", { total, pending, approved, rejected });

    // Update every badge that exists — harmless if missing
    const set = (id, val) => {
      const el = document.getElementById(id);
      if (el) el.textContent = val;
    };

    // Admin sidebar badge — shows PENDING count
    set("adOrdersBadge", pending);

    // Admin overview stat — shows TOTAL count
    set("adStatOrders", total);

    // Optional: if you show an approved count too
    set("adStatOrdersPending", pending);
    set("adStatOrdersApproved", approved);
    set("adStatOrdersRejected", rejected);

    // Hide badge if 0 pending, show if > 0
    const badge = document.getElementById("adOrdersBadge");
    if (badge) {
      badge.style.display = pending > 0 ? "inline-flex" : "none";
    }
  }, (err) => {
    console.error("Order counter listener failed:", err.code, err.message);
  });
}

// ============================================================
// EDIT SLIDE — load slide data into the admin form
// ============================================================
window.editSlide = async (id) => {
  try {
    const snap = await getDoc(doc(db, "slides", id));
    if (!snap.exists()) {
      toast("Slide not found.", "error");
      return;
    }
    const s = snap.data();

    // ---- Populate form fields ----
    $("slideId").value       = id;
    $("slideTitle").value    = s.title || "";
    $("slidePrice").value    = s.price || "";
    $("slideImage").value    = s.image || "";
    $("slideVideo").value    = s.video || "";
    $("slideDesc").value     = s.description || "";
    $("slideActive").checked = s.active !== false;

    // ---- Update form title + button ----
    $("adSlideFormTitle").textContent = "✏️ Edit Slide";
    const submitBtn = $("slideForm")?.querySelector(".btn-primary");
    if (submitBtn) submitBtn.textContent = "💾 Update Slide";

    // ---- Navigate to slides panel + scroll to form ----
    if (typeof adGo === "function") adGo("slides");

    setTimeout(() => {
      $("slideForm")?.scrollIntoView({ behavior: "smooth", block: "start" });
    }, 150);

    toast("Editing: " + (s.title || "slide"), "info", 2500);
  } catch (err) {
    console.error("editSlide error:", err);
    toast("Failed to load slide.", "error");
  }
};

// ============================================================
// FORMAT DESCRIPTION — preserves newlines, auto-detects lists
// ============================================================
function formatDescription(text) {
  if (!text) return "";

  // Escape HTML to prevent injection
  const escaped = String(text)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");

  const lines = escaped.split(/\r?\n/);

  // Detect if the text is predominantly a list
  const listLines = lines.filter(l => /^\s*([-*•]|\d+\.)\s+/.test(l));
  const isList = listLines.length >= 2 &&
                 listLines.length >= Math.ceil(lines.filter(l => l.trim()).length / 2);

  if (isList) {
    // Render as <ul> (or <ol> if numbered)
    const isOrdered = listLines.every(l => /^\s*\d+\.\s+/.test(l));
    const tag = isOrdered ? "ol" : "ul";

    const items = lines
      .filter(l => l.trim())
      .map(line => {
        // Strip the bullet/number prefix
        const cleaned = line
          .replace(/^\s*[-*•]\s+/, "")
          .replace(/^\s*\d+\.\s+/, "");
        return `<li>${cleaned}</li>`;
      })
      .join("");

    return `<${tag} class="desc-list">${items}</${tag}>`;
  }

  // Not a list — render paragraphs, preserving blank-line breaks
  return lines
    .map(line => line.trim())
    .filter(line => line.length > 0)
    .map(line => `<p>${line}</p>`)
    .join("");
}

window.formatDescription = formatDescription;

// ============================================================
// LIVE DESCRIPTION PREVIEW
// ============================================================
(function setupDescPreviews() {
  const pairs = [
    { input: "aboutDescInput",   preview: "aboutDescPreview" },
    { input: "slideDesc",        preview: "slideDescPreview" },
    { input: "productDesc",      preview: "productDescPreview" }
  ];

  pairs.forEach(({ input, preview }) => {
    const inEl = document.getElementById(input);
    const pvEl = document.getElementById(preview);
    if (!inEl || !pvEl) return;

    const update = () => {
      pvEl.innerHTML = formatDescription(inEl.value);
    };
    inEl.addEventListener("input", update);
    update(); // initial
  });
})();

// ============================================================
// FOOTER — public side
// ============================================================
(function setupFooter() {
  // Auto year
  const yearEl = document.getElementById("footerYear");
  if (yearEl) yearEl.textContent = new Date().getFullYear();

  // Load settings (brand, tagline, copyright, credit, links)
  onSnapshot(doc(db, "settings", "footer"), (d) => {
    if (!d.exists()) return;
    const f = d.data();

    if (f.brandName) {
      document.getElementById("footerBrandName").textContent = f.brandName;
    }
    if (f.tagline) {
      document.getElementById("footerTagline").textContent = f.tagline;
    }
    if (f.credit) {
      document.getElementById("footerCredit").textContent = f.credit;
    }

    // Copyright — build with current year
    const copyEl = document.getElementById("footerCopyright");
    if (copyEl && f.copyrightText) {
      const year = new Date().getFullYear();
      copyEl.innerHTML =
        `© <span id="footerYear">${year}</span> ${f.copyrightText}`;
    }

    // Custom quick links (optional override)
    if (Array.isArray(f.quickLinks) && f.quickLinks.length > 0) {
      const ul = document.getElementById("footerQuickLinks");
      ul.innerHTML = "";
      f.quickLinks.forEach(link => {
        const li = document.createElement("li");
        const a = document.createElement("a");
        a.href = link.href || "#";
        a.textContent = link.label || "";
        if (link.href?.startsWith("http")) {
          a.target = "_blank";
          a.rel = "noopener noreferrer";
        }
        li.appendChild(a);
        ul.appendChild(li);
      });
    }
  });

  // Load live contacts into footer (phone/email/address + socials)
  onSnapshot(query(collection(db, "contacts"), where("active", "==", true)), (snap) => {
    const contactList = document.getElementById("footerContactList");
    const socialsBox  = document.getElementById("footerSocials");

    // Collect items
    const items = [];
    snap.forEach(d => items.push({ id: d.id, ...d.data() }));
    items.sort((a, b) => (a.order || 0) - (b.order || 0));

    // ---- Contact list (phone / email / other) ----
    const contactItems = items.filter(c =>
      c.type === "phone" || c.type === "email" || c.type === "other"
    );

    contactList.innerHTML = "";
    if (contactItems.length === 0) {
      contactList.innerHTML =
        "<li><span class='fc-icon'>📍</span><span>Dar es Salaam, Tanzania</span></li>";
    } else {
      contactItems.slice(0, 5).forEach(c => {
        const li = document.createElement("li");
        const icon = c.icon || defaultContactIcon(c);
        const href = buildContactHref(c);

        li.innerHTML = `
          <span class="fc-icon">${icon}</span>
          ${href
            ? `<a href="${href}" ${href.startsWith("http") ? 'target="_blank" rel="noopener noreferrer"' : ""}>${escapeHtml(c.value || "")}</a>`
            : `<span>${escapeHtml(c.value || "")}</span>`}
        `;
        contactList.appendChild(li);
      });
    }

    // ---- Socials ----
    const socialItems = items.filter(c => c.type === "social");
    socialsBox.innerHTML = "";
    socialItems.slice(0, 8).forEach(c => {
      const icon = c.icon || defaultContactIcon(c);
      const href = normalizeUrl(c.value || "", c.platform || "");
      const a = document.createElement("a");
      a.href = href;
      a.target = "_blank";
      a.rel = "noopener noreferrer";
      a.title = c.label || c.platform || "Social";
      a.innerHTML = icon;
      socialsBox.appendChild(a);
    });

    if (socialItems.length === 0) {
      socialsBox.innerHTML =
        `<span style="color:#64748b;font-size:.8rem">No socials yet.</span>`;
    }
  });

  // Newsletter submit
  const nlForm = document.getElementById("footerNewsletterForm");
  if (nlForm) {
    nlForm.addEventListener("submit", async (e) => {
      e.preventDefault();
      const email = document.getElementById("footerNewsletterEmail").value.trim();
      const msgEl = document.getElementById("footerNewsletterMsg");
      msgEl.className = "footer-msg";
      msgEl.textContent = "";

      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        msgEl.textContent = "Please enter a valid email.";
        msgEl.classList.add("err");
        return;
      }

      try {
        await addDoc(collection(db, "subscribers"), {
          email: email.toLowerCase(),
          source: "footer",
          createdAt: serverTimestamp()
        });
        msgEl.textContent = "✅ Thanks for subscribing!";
        msgEl.classList.add("ok");
        nlForm.reset();
      } catch (err) {
        console.error(err);
        msgEl.textContent = "Failed to subscribe. Try again.";
        msgEl.classList.add("err");
      }
    });
  }
})();

// Small helpers used above
function escapeHtml(s) {
  return String(s)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function buildContactHref(c) {
  if (c.type === "phone") return "tel:" + String(c.value || "").replace(/[^\d+]/g, "");
  if (c.type === "email") return "mailto:" + c.value;
  if (/^https?:\/\//i.test(c.value || "")) return c.value;
  return "";
}

// ============================================================
// ADMIN — FOOTER
// ============================================================
function setupFooterAdmin() {
  // ----- Settings form -----
  const form = document.getElementById("footerSettingsForm");
  if (form) {
    form.addEventListener("submit", async (e) => {
      e.preventDefault();
      const data = {
        brandName:     document.getElementById("ftBrandName").value.trim(),
        tagline:       document.getElementById("ftTagline").value.trim(),
        copyrightText: document.getElementById("ftCopyright").value.trim(),
        credit:        document.getElementById("ftCredit").value.trim(),
        updatedAt:     serverTimestamp()
      };
      try {
        await setDoc(doc(db, "settings", "footer"), data, { merge: true });
        toast("✅ Footer saved.", "success");
      } catch (err) {
        console.error(err);
        toast("Failed to save footer.", "error");
      }
    });

    // Live-load existing settings
    onSnapshot(doc(db, "settings", "footer"), (d) => {
      if (!d.exists()) return;
      const f = d.data();
      document.getElementById("ftBrandName").value  = f.brandName || "";
      document.getElementById("ftTagline").value    = f.tagline || "";
      document.getElementById("ftCopyright").value  = f.copyrightText || "";
      document.getElementById("ftCredit").value     = f.credit || "";
    });
  }

  // ----- Quick links form -----
  const linkForm = document.getElementById("footerLinkForm");
  if (linkForm) {
    linkForm.addEventListener("submit", async (e) => {
      e.preventDefault();
      const idx   = document.getElementById("ftLinkIndex").value;
      const label = document.getElementById("ftLinkLabel").value.trim();
      const href  = document.getElementById("ftLinkHref").value.trim();

      if (!label || !href) {
        toast("Label and URL are required.", "warning");
        return;
      }

      // Read current links
      const snap = await getDoc(doc(db, "settings", "footer"));
      const current = (snap.exists() && Array.isArray(snap.data().quickLinks))
        ? [...snap.data().quickLinks]
        : [];

      if (idx === "") {
        current.push({ label, href });
      } else {
        current[parseInt(idx)] = { label, href };
      }

      try {
        await setDoc(doc(db, "settings", "footer"),
          { quickLinks: current, updatedAt: serverTimestamp() },
          { merge: true });
        toast("✅ Link saved.", "success");
        resetFooterLinkForm();
      } catch (err) {
        console.error(err);
        toast("Failed to save link.", "error");
      }
    });
  }

  // ----- Live list of quick links -----
  onSnapshot(doc(db, "settings", "footer"), (d) => {
    const list = document.getElementById("adminFooterLinkList");
    if (!list) return;
    list.innerHTML = "";
    if (!d.exists() || !Array.isArray(d.data().quickLinks) ||
        d.data().quickLinks.length === 0) {
      list.innerHTML = "<p class='ud-empty'>No custom links. Defaults will be used.</p>";
      return;
    }
    d.data().quickLinks.forEach((l, i) => {
      const div = document.createElement("div");
      div.className = "ad-item";
      div.innerHTML = `
        <div class="ad-item-body">
          <h5>${l.label}</h5>
          <p>${l.href}</p>
        </div>
        <div class="ad-item-actions">
          <button class="btn-edit"   onclick="editFooterLink(${i})">Edit</button>
          <button class="btn-delete" onclick="deleteFooterLink(${i})">Delete</button>
        </div>`;
      list.appendChild(div);
    });
  });

  // ----- Subscribers list -----
  onSnapshot(collection(db, "subscribers"), (snap) => {
    const list = document.getElementById("adminSubscriberList");
    const cnt  = document.getElementById("adSubscriberCount");
    if (!list) return;
    if (cnt) cnt.textContent = snap.size;

    if (snap.empty) {
      list.innerHTML = "<p class='ud-empty'>No subscribers yet.</p>";
      return;
    }

    const arr = [];
    snap.forEach(d => arr.push({ id: d.id, ...d.data() }));
    arr.sort((a, b) => (b.createdAt?.seconds || 0) - (a.createdAt?.seconds || 0));

    list.innerHTML = "";
    arr.forEach(s => {
      const div = document.createElement("div");
      div.className = "ad-item";
      div.innerHTML = `
        <div class="ad-item-body">
          <h5>${s.email}</h5>
          <p>${s.createdAt?.toDate ? s.createdAt.toDate().toLocaleString() : ""}</p>
        </div>
        <div class="ad-item-actions">
          <button class="btn-delete" onclick="deleteSubscriber('${s.id}')">Delete</button>
        </div>`;
      list.appendChild(div);
    });
  });
}

window.resetFooterLinkForm = () => {
  const f = document.getElementById("footerLinkForm");
  if (f) f.reset();
  const idx = document.getElementById("ftLinkIndex");
  if (idx) idx.value = "";
};

window.editFooterLink = async (i) => {
  const snap = await getDoc(doc(db, "settings", "footer"));
  if (!snap.exists()) return;
  const links = snap.data().quickLinks || [];
  const l = links[i];
  if (!l) return;

  document.getElementById("ftLinkIndex").value = i;
  document.getElementById("ftLinkLabel").value = l.label || "";
  document.getElementById("ftLinkHref").value  = l.href  || "";
};

window.deleteFooterLink = async (i) => {
  if (!confirm("Delete this footer link?")) return;
  const snap = await getDoc(doc(db, "settings", "footer"));
  if (!snap.exists()) return;
  const links = [...(snap.data().quickLinks || [])];
  links.splice(i, 1);
  await setDoc(doc(db, "settings", "footer"),
    { quickLinks: links, updatedAt: serverTimestamp() },
    { merge: true });
  toast("Link deleted.", "success");
};

window.deleteSubscriber = async (id) => {
  if (!confirm("Remove this subscriber?")) return;
  await deleteDoc(doc(db, "subscribers", id));
  toast("Subscriber removed.", "success");
};


// ============================================================
// COLOUR NAME → CSS VALUE (for swatches)
// ============================================================
function colourToCss(name) {
  const c = String(name).trim().toLowerCase();
  const map = {
    red: "#ef4444",
    black: "#111827",
    blue: "#3b82f6",
    navy: "#1e3a8a",
    sky: "#0ea5e9",
    green: "#22c55e",
    darkgreen: "#166534",
    lime: "#84cc16",
    yellow: "#facc15",
    orange: "#f97316",
    gold: "#d4a017",
    silver: "#cbd5e1",
    gray: "#9ca3af",
    grey: "#9ca3af",
    white: "#f8fafc",
    pink: "#ec4899",
    purple: "#8b5cf6",
    violet: "#7c3aed",
    brown: "#92400e",
    maroon: "#7f1d1d",
    beige: "#f5f5dc",
    cream: "#fef3c7",
    cyan: "#06b6d4",
    teal: "#14b8a6",
    magenta: "#d946ef",
    bronze: "#b45309",
    chrome: "#d1d5db",
    matte: "#374151",
    carbon: "#1f2937"
  };
  if (map[c]) return map[c];
  // Multi-word — try first word
  const first = c.split(/\s+/)[0];
  if (map[first]) return map[first];
  // Fallback to name itself (browser will try)
  return c;
}

window.colourToCss = colourToCss;

// ============================================================
// COLOUR PREVIEW (admin form)
// ============================================================
function renderColourPreview() {
  const box = $("colourPreview");
  if (!box) return;

  const colours = ($("productColours").value || "")
    .split(",")
    .map(c => c.trim())
    .filter(Boolean);

  box.innerHTML = "";
  colours.forEach((c, i) => {
    const chip = document.createElement("span");
    chip.className = "colour-chip";
    chip.innerHTML = `
      <span class="dot" style="background:${colourToCss(c)}"></span>
      ${escapeHtml(c)}
      <button type="button" class="x" title="Remove">×</button>
    `;
    chip.querySelector(".x").addEventListener("click", () => {
      colours.splice(i, 1);
      $("productColours").value = colours.join(", ");
      renderColourPreview();
    });
    box.appendChild(chip);
  });
}

// ============================================================
// GALLERY PREVIEW (admin form)
// ============================================================
function renderGalleryPreview() {
  const box = $("galleryPreview");
  if (!box) return;
  const urls = ($("productGallery").value || "")
    .split(/\r?\n/)
    .map(u => u.trim())
    .filter(u => u && /^https?:\/\//i.test(u));

  box.innerHTML = "";
  urls.slice(0, 12).forEach(u => {
    const img = document.createElement("img");
    img.src = u;
    img.alt = "";
    img.loading = "lazy";
    box.appendChild(img);
  });
}

// ============================================================
// WIRE COLOUR / GALLERY INPUTS
// ============================================================



(function wireProductExtras() {
  const cIn = $("productColours");
  if (cIn) cIn.addEventListener("input", renderColourPreview);

  const gIn = $("productGallery");
  if (gIn) gIn.addEventListener("input", renderGalleryPreview);

  const addBtn = $("colourQuickAddBtn");
  const addInput = $("colourQuickAdd");
  if (addBtn && addInput) {
    addBtn.addEventListener("click", () => {
      const val = addInput.value.trim();
      if (!val) return;
      const cur = ($("productColours").value || "").split(",").map(s => s.trim()).filter(Boolean);
      if (!cur.includes(val)) cur.push(val);
      $("productColours").value = cur.join(", ");
      addInput.value = "";
      renderColourPreview();
    });
    addInput.addEventListener("keydown", (e) => {
      if (e.key === "Enter") {
        e.preventDefault();
        addBtn.click();
      }
    });
  }
})();

// ============================================================
// PRODUCT SEARCH — queries Firestore directly
// ============================================================


function wireProductSearch() {
  const input = document.getElementById("productSearchInput");
  const clearBtn = document.getElementById("productSearchClear");
  const meta = document.getElementById("productSearchMeta");
  const resultsWrap = document.getElementById("searchResultsWrap");
  const resultsBox = document.getElementById("searchResults");
  const emptyMsg = document.getElementById("searchEmpty");
  const loadingMsg = document.getElementById("searchLoading");
  const normalView = document.getElementById("normalProductsView");
  
  if (!input || !resultsWrap) return;
  if (input._wired) return; // guard against double-wiring
  input._wired = true;
  
  // ---------- input (debounced) ----------
  input.addEventListener("input", () => {
    clearTimeout(_searchState.debounceId);
    _searchState.debounceId = setTimeout(() => runProductSearch(input.value), 300);
  });
  
  // ---------- Enter = run immediately ----------
  input.addEventListener("keydown", (e) => {
    if (e.key === "Enter") {
      e.preventDefault();
      clearTimeout(_searchState.debounceId);
      runProductSearch(input.value);
    }
    if (e.key === "Escape") {
      input.value = "";
      runProductSearch("");
    }
  });
  
  // ---------- clear ----------
  clearBtn?.addEventListener("click", () => {
    input.value = "";
    input.focus();
    runProductSearch("");
  });
  
  // ============================================================
// PRODUCT SEARCH — Bulletproof version
// ============================================================
function runProductSearch(queryText) {
  const container = $("productContainer");
  if (!container) return;

  const q = String(queryText || "").trim().toLowerCase();

  // Futa kadi zote zilizopo
  container.innerHTML = "";

  // Kama query ni tupu, rudisha bidhaa zote
  if (!q) {
    if (typeof _allPublicProducts !== "undefined" && _allPublicProducts.length > 0) {
      _allPublicProducts.forEach(p => {
        try { renderProduct(p); } catch (e) { console.error("Render error:", e); }
      });
    }
    return;
  }

  // Chuja bidhaa kwa usalama
  const matched = (_allPublicProducts || []).filter(p => {
    try {
      // Tengeneza maandishi ya kutafuta kwa usalama (kuzuia crash kama kuna null)
      const haystack = [
        p.name || "",
        p.brand || "",
        p.model || "",
        p.category || "",
        p.type || "",
        p.description || "",
        p.price || "",
        p.cc ? String(p.cc) : "",
        p.year ? String(p.year) : "",
        p.colour ? String(p.colour) : "",
        Array.isArray(p.colours) ? p.colours.join(" ") : "",
        Array.isArray(p.gallery) ? p.gallery.join(" ") : ""
      ].join(" ").toLowerCase();

      return haystack.includes(q);
    } catch (e) {
      console.error("Filter error for product:", p, e);
      return false; // Kama kuna kosa, usiiruhusu bidhaa hii
    }
  });

  // Onyesha matokeo
  if (matched.length === 0) {
    container.innerHTML = `
      <div class="product-search-empty" style="grid-column:1/-1;text-align:center;padding:40px;color:#64748b">
        <span style="font-size:2.5rem;display:block;margin-bottom:10px">🔍</span>
        <p style="margin:0;font-size:1rem;color:#0f172a;font-weight:600;">Hakuna bidhaa inayofanana na "${escapeHtml(queryText)}"</p>
        <p style="margin:8px 0 0;font-size:0.85rem;">Jaribu kutafuta kwa: <strong>Yamaha</strong>, <strong>Scooter</strong>, <strong>Red</strong>, au <strong>125cc</strong></p>
      </div>`;
  } else {
    matched.forEach(p => {
      try { renderProduct(p); } catch (e) { console.error("Render error:", p.name, e); }
    });
  }
}
  
// ============================================================
// FIRESTORE SEARCH
// Pulls all active products once per search, then filters
// client-side across name / brand / description / colours / price.
// (Firestore has no built-in full-text search, so this is the
// correct approach without adding Algolia/Elastic.)
// ============================================================
async function searchProductsInFirestore(queryText) {
  const q = queryText.toLowerCase().trim();
  if (!q) return [];
  
  // Read all active products from Firestore (fresh each search)
  const snap = await getDocs(
    query(collection(db, "products"), where("active", "==", true))
  );
  
  const products = [];
  snap.forEach(d => products.push({ id: d.id, ...d.data() }));
  
  const tokens = q.split(/\s+/).filter(Boolean);
  
  const scored = [];
  
  products.forEach(p => {
    // Build searchable haystack — name, brand, description, colours, price
    const parts = [
      p.name,
      p.brand, // ← supports a `brand` field if you add one
      p.description,
      p.price,
      p.shippingFee,
      p.mediaType,
      ...(Array.isArray(p.colours) ? p.colours : []),
      ...(Array.isArray(p.tags) ? p.tags : [])
    ].filter(Boolean);
    
    const haystack = parts.join(" ").toLowerCase();
    
    // AND across tokens: every token must be present
    const allMatch = tokens.every(t => haystack.includes(t));
    if (!allMatch) return;
    
    // ---- Relevance score ----
    let score = 0;
    const name = (p.name || "").toLowerCase();
    const brand = (p.brand || "").toLowerCase();
    
    tokens.forEach(t => {
      if (name === t) score += 120;
      if (brand === t) score += 110;
      if (name.startsWith(t)) score += 70;
      if (brand.startsWith(t)) score += 60;
      if (name.includes(t)) score += 40;
      if (brand.includes(t)) score += 35;
      if ((p.description || "").toLowerCase().includes(t)) score += 8;
      if ((p.price || "").toLowerCase().includes(t)) score += 4;
    });
    
    scored.push({ p, score });
  });
  
  return scored
    .sort((a, b) => b.score - a.score)
    .map(s => s.p);
}

// ============================================================
// BUILD A SEARCH RESULT CARD (mirrors the normal product card)
// ============================================================
function buildSearchResultCard(product, query) {
  const card = document.createElement("div");
  card.className = "product-card";
  card.dataset.productId = product.id;
  
  const type = product.mediaType || (product.video ? "video" : product.youtube ? "youtube" : "image");
  const url = product.mediaUrl || product.image || product.video || product.youtube || "";
  
  let mediaHtml = "";
  if (type === "youtube") {
    const ytId = extractYoutubeId(url);
    mediaHtml = ytId ?
      `<iframe class="product-yt" src="https://www.youtube.com/embed/${ytId}" frameborder="0" allowfullscreen></iframe>` :
      `<img src="" alt="${escapeHtml(product.name || "")}">`;
  } else if (type === "video") {
    mediaHtml = `<video src="${url}" muted loop playsinline></video>`;
  } else {
    mediaHtml = `<img src="${url}" alt="${escapeHtml(product.name || "")}" loading="lazy">`;
  }
  
  const coloursList = (product.colours || []).map(c => String(c).trim()).filter(Boolean);
  const shipLabel = product.shippingType === "free" ?
    "🆓 Free Shipping" :
    product.shippingFee ? `🚚 Shipping: ${product.shippingFee}` : "";
  
  card.innerHTML = `
    <div class="product-media">
      ${mediaHtml}
      ${coloursList.length > 1 ? `<span class="product-badge">${coloursList.length} colours</span>` : ""}
    </div>
    <div class="product-info">
      <h3>${highlightMatches(escapeHtml(product.name || ""), query)}</h3>
      <p class="price">${highlightMatches(escapeHtml(product.price || ""), query)}</p>
      ${shipLabel ? `<p class="ship-tag">${shipLabel}</p>` : ""}
      ${coloursList.length ? `
        <div class="colour-strip">
          ${coloursList.map(c => `
            <button type="button" class="colour-dot"
                    data-colour="${escapeHtml(c)}"
                    title="${escapeHtml(c)}"
                    style="background:${colourToCss(c)}"></button>
          `).join("")}
        </div>` : ""}

      <div class="product-desc-wrap" data-desc-id="${product.id}">
        <div class="product-desc formatted">
          ${highlightMatches(formatDescription(product.description || ""), query)}
        </div>
      </div>

      <button type="button" class="btn-more-details"
              onclick="toggleProductDetails('${product.id}', this)">
        <span class="label">More Details</span>
        <span class="arrow">▾</span>
      </button>

      <div class="product-actions">
        <button class="btn-add-cart"  onclick='openProductModalById("${product.id}", "cart")'>🛒 Add to Cart</button>
        <button class="btn-place-order" onclick='openProductModalById("${product.id}", "order")'>⚡ Place Order</button>
      </div>
    </div>
  `;
  
  card.querySelectorAll(".colour-dot").forEach(dot => {
    dot.addEventListener("click", (e) => {
      e.stopPropagation();
      openProductModalById(product.id, "cart", dot.dataset.colour);
    });
  });
  
  return card;
}

// ============================================================
// HIGHLIGHT MATCHED TOKENS — safe inside HTML
// ============================================================
function highlightMatches(html, query) {
  if (!query) return html;
  const tokens = query.toLowerCase().split(/\s+/).filter(Boolean);
  if (!tokens.length) return html;
  
  const pattern = tokens
    .map(t => t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"))
    .sort((a, b) => b.length - a.length)
    .join("|");
  
  if (!pattern) return html;
  
  return html.replace(/(<[^>]+>)|([^<]+)/g, (match, tag, text) => {
    if (tag) return tag;
    return text.replace(new RegExp(`(${pattern})`, "gi"), '<span class="search-hit">$1</span>');
  });
}

// Wire it up
document.addEventListener("DOMContentLoaded", wireProductSearch);

// ============================================================
// ADMIN PRODUCT SEARCH — wiring + rendering
// ============================================================
function wireAdminProductSearch() {
  const input = document.getElementById("adminProductSearch");
  const clearBtn = document.getElementById("adminProductSearchClear");
  if (!input || input._wired) return;
  input._wired = true;
  
  input.addEventListener("input", () => renderAdminProductList());
  input.addEventListener("keydown", (e) => {
    if (e.key === "Escape") {
      input.value = "";
      renderAdminProductList();
    }
  });
  
  clearBtn?.addEventListener("click", () => {
    input.value = "";
    input.focus();
    renderAdminProductList();
  });
}

function renderAdminProductList() {
  const list = $("adminProductList");
  const emptyMsg = $("adminProductEmpty");
  const meta = $("adminProductSearchMeta");
  const clearBtn = $("adminProductSearchClear");
  const input = $("adminProductSearch");
  if (!list) return;
  
  const rawQuery = (input?.value || "").trim();
  const q = rawQuery.toLowerCase();
  const tokens = q.split(/\s+/).filter(Boolean);
  
  clearBtn?.classList.toggle("hidden", !rawQuery);
  
  // ---------- Filter ----------
  let visible = _adminAllProducts;
  
  if (tokens.length) {
    visible = _adminAllProducts.filter(p => {
      const haystack = [
          p.name,
          p.brand,
          p.price,
          p.shippingFee,
          p.description,
          p.mediaType,
          ...(Array.isArray(p.colours) ? p.colours : []),
          ...(Array.isArray(p.tags) ? p.tags : [])
        ]
        .filter(Boolean)
        .join(" ")
        .toLowerCase();
      
      return tokens.every(t => haystack.includes(t));
    });
  }
  
  // ---------- Render ----------
  list.innerHTML = "";
  
  if (_adminAllProducts.length === 0) {
    list.innerHTML = '<p class="ud-empty">No products yet. Add your first one above.</p>';
    if (emptyMsg) emptyMsg.classList.add("hidden");
    if (meta) meta.textContent = "";
    return;
  }
  
  if (visible.length === 0) {
    if (emptyMsg) emptyMsg.classList.remove("hidden");
    if (meta) meta.innerHTML = `No matches for “${escapeHtml(rawQuery)}”`;
    return;
  }
  
  if (emptyMsg) emptyMsg.classList.add("hidden");
  
  if (meta) {
    meta.innerHTML = rawQuery ?
      `Showing <strong>${visible.length}</strong> of ${_adminAllProducts.length} for “${escapeHtml(rawQuery)}”` :
      `Showing all ${_adminAllProducts.length} products`;
  }
  
  visible.forEach(p => list.appendChild(buildAdminProductItem(p, rawQuery)));
}

function buildAdminProductItem(p, query = "") {
  const thumb = p.mediaType === "youtube" ?
    `https://img.youtube.com/vi/${extractYoutubeId(p.youtube || p.mediaUrl)}/default.jpg` :
    (p.image || "");
  
  const mediaBadge = p.mediaType === "youtube" ? "▶️ YouTube" :
    p.mediaType === "video" ? "🎥 Video" :
    "🖼️ Image";
  
  const shipLabel = p.shippingType === "free" ?
    "🆓 Free ship" :
    `🚚 ${p.shippingFee || ""}`;
  
  const div = document.createElement("div");
  div.className = "ad-item";
  div.innerHTML = `
    <img class="ad-item-thumb" src="${thumb}" alt="">
    <div class="ad-item-body">
      <h5>
        ${highlightAdminMatches(escapeHtml(p.name || ""), query)}
        <span class="ad-badge ${p.active ? 'on' : 'off'}">${p.active ? 'Active' : 'Inactive'}</span>
      </h5>
      <p>
        <span class="price">${highlightAdminMatches(escapeHtml(p.price || ""), query)}</span> ·
        ${shipLabel} ·
        ${mediaBadge}
      </p>
    </div>
    <div class="ad-item-actions">
      <button class="btn-edit" onclick="editProduct('${p.id}')">Edit</button>
      <button class="btn-toggle" onclick="toggleProduct('${p.id}', ${p.active})">${p.active ? "Disable" : "Enable"}</button>
      <button class="btn-delete" onclick="deleteProduct('${p.id}')">Delete</button>
    </div>`;
  return div;
}

function highlightAdminMatches(html, query) {
  if (!query) return html;
  const tokens = query.toLowerCase().split(/\s+/).filter(Boolean);
  if (!tokens.length) return html;
  
  const pattern = tokens
    .map(t => t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"))
    .sort((a, b) => b.length - a.length)
    .join("|");
  
  if (!pattern) return html;
  
  return html.replace(/(<[^>]+>)|([^<]+)/g, (match, tag, text) => {
    if (tag) return tag;
    return text.replace(
      new RegExp(`(${pattern})`, "gi"),
      '<span class="admin-search-hit">$1</span>'
    );
  });
}

// ============================================================
// ADMIN — MKOPO & CASH CONTROLS
// ============================================================

// 1. Weka Mzigo Umefika Bandari
window.markArrived = async (id) => {
  if (!confirm("Weka mzigo kuwa umefika Bandari ya Tanzania? Mteja atadaiwa salio.")) return;
  try {
    await updateDoc(doc(db, "orders", id), {
      status: "arrived_dar",
      arrivedAt: serverTimestamp()
    });
    toast("✅ Mzigo umewekwa kama umefika. Mteja atadaiwa salio.", "success");
  } catch (err) {
    console.error(err); toast("Imeshindikana.", "error");
  }
};

// 2. Kamilisha Order (Baada ya mteja kulipa salio)
window.markCompleted = async (id) => {
  if (!confirm("Thibitisha kuwa mteja amelipa salio lote na kukamilisha order hii?")) return;
  try {
    await updateDoc(doc(db, "orders", id), {
      status: "completed",
      completedAt: serverTimestamp()
    });
    toast("✅ Order imekamilika!", "success");
  } catch (err) {
    console.error(err); toast("Imeshindikana.", "error");
  }
};

window.udCheckout = async (btnElement = null) => {
  if (btnElement) toggleButtonLoading(btnElement, true, "Inatayarisha...");
  
  if (!currentUser) {
    toast("Tafadhali ingia kwanza.", "warning");
    if (btnElement) toggleButtonLoading(btnElement, false);
    return;
  }
  
  try {
    const q = query(collection(db, "carts"), where("userId", "==", currentUser.uid));
    const snap = await getDocs(q);
    
    if (snap.empty) {
      toast("Cart yako ni tupu. Ongeza bidhaa kwanza.", "warning");
      if (btnElement) toggleButtonLoading(btnElement, false);
      return;
    }
    
    const items = [];
    snap.forEach(d => items.push({ id: d.id, ...d.data() }));
    openPaymentModal(items);
  } catch (err) {
    console.error(err);
    toast("Imeshindikana kufungua malipo.", "error");
  } finally {
    if (btnElement) toggleButtonLoading(btnElement, false);
  }
};
// ============================================================
// CONFIRM RECEIPT (USER SIDE)
// ============================================================
let _currentOrderToConfirm = null;

window.openConfirmReceiptModal = (orderId) => {
  _currentOrderToConfirm = orderId;
  document.getElementById("confirmReceiptModal").classList.add("active");
};

window.closeConfirmReceiptModal = () => {
  _currentOrderToConfirm = null;
  document.getElementById("confirmReceiptModal").classList.remove("active");
};

window.confirmBikeReceived = async (btnElement = null) => {
  if (!_currentOrderToConfirm) return;
  
  if (btnElement) toggleButtonLoading(btnElement, true, "Inathibitisha...");
  else {
    const modalBtn = document.querySelector("#confirmReceiptModal .btn-confirm-delete");
    if (modalBtn) toggleButtonLoading(modalBtn, true, "Inathibitisha...");
  }
  
  try {
    await updateDoc(doc(db, "orders", _currentOrderToConfirm), {
      status: "completed",
      userConfirmedReceipt: true,
      receivedAt: serverTimestamp()
    });
    
    toast("✅ Asante! Umethibitisha kupokea bike yako.", "success");
    closeConfirmReceiptModal();
  } catch (err) {
    console.error(err);
    toast("Imeshindikana kuthibitisha. Jaribu tena.", "error");
  } finally {
    if (btnElement) {
      toggleButtonLoading(btnElement, false);
    } else {
      const modalBtn = document.querySelector("#confirmReceiptModal .btn-confirm-delete");
      if (modalBtn) toggleButtonLoading(modalBtn, false);
    }
  }
};

window.requestArrival = async (orderId) => {
  const confirmArrival = confirm("Je, una uhakika mzigo wako umefika Bandari Tanzania? \n\nUkibonyeza OK, Admin atahakiki na kukuwekea Salio la kulipa.");
  
  if (!confirmArrival) return;

  try {
    // Tunaweka status kuwa arrived_dar na kumtaka admin athibitishe
    await updateDoc(doc(db, "orders", orderId), {
      status: "arrived_dar",
      arrivedAt: serverTimestamp()
    });
    toast("✅ Asante! Admin amejulishwa. Salio litakuja kwenye akaunti yako.", "success");
  } catch (err) {
    console.error(err);
    toast("Imeshindikana. Jaribu tena.", "error");
  }
}

// ============================================================
// LOGIC YA MALIPO YA SALIO (BALANCE / INSTALLMENTS)
// ============================================================

let _currentBalanceOrder = null;

window.openInstallmentPaymentModal = async (orderId) => {
  const snap = await getDoc(doc(db, "orders", orderId));
  if (!snap.exists()) return;
  
  const o = snap.data();
  _currentBalanceOrder = { id: orderId, ...o };

  // Kama ni Mkopo, chukua kiasi cha awamu (installment), kama ni Cash chukua salio lote
  const amountToPay = o.paymentPlan === 'mkopo' ? o.installmentAmount : o.remainingBalance;

  $("modalPayAmount").textContent = formatMoney(amountToPay);
  $("modalOrderId").value = orderId;
  
  $("payBalanceModal").classList.add("active");
  document.body.style.overflow = "hidden";
};

window.closeBalanceModal = () => {
  $("payBalanceModal").classList.remove("active");
  document.body.style.overflow = "";
  _currentBalanceOrder = null;
};

window.sendBalanceWhatsApp = () => {
  if (!_currentBalanceOrder) return;

  const amountToPay = _currentBalanceOrder.paymentPlan === 'mkopo' 
    ? _currentBalanceOrder.installmentAmount 
    : _currentBalanceOrder.remainingBalance;

  const msg = `Habari Admin, 
Nataka kulipa ${_currentBalanceOrder.paymentPlan === 'mkopo' ? 'Awamu ya Mkopo' : 'Salio la Mzigo'}.
Order Ref: ${_currentBalanceOrder.reference}
Kiasi: ${formatMoney(amountToPay)}
Jina: ${_currentBalanceOrder.userName}

Tafadhali nithibitishe malipo yangu.`;

  const waLink = `https://wa.me/255629899783?text=${encodeURIComponent(msg)}`;
  window.open(waLink, "_blank");
};

// ============================================================
// ADMIN: KUKAMILISHA MALIPO (Kupunguza Salio)
// ============================================================
// Hii inatumiwa na Admin akiwa kwenye Admin Panel kuweka kuwa mteja amelipa
window.adminReceivePayment = async (orderId) => {
  if (!confirm("Je, umethibitisha kuwa mteja amelipa kiasi hiki?")) return;

  try {
    const snap = await getDoc(doc(db, "orders", orderId));
    if (!snap.exists()) return;
    const o = snap.data();

    let newBalance = o.remainingBalance;
    let newAdvancePaid = o.advancePaid || 0;
    let newStatus = o.status;

    if (o.paymentPlan === 'mkopo') {
      // Punguza kwa awamu moja
      newBalance = Math.max(0, o.remainingBalance - o.installmentAmount);
      newAdvancePaid += o.installmentAmount;
    } else {
      // Cash: lipa yote yaliyobaki
      newBalance = 0;
      newAdvancePaid = o.grandTotal;
    }

    if (newBalance === 0) {
      newStatus = "completed"; // Amemaliza malipo yote
    }

    await updateDoc(doc(db, "orders", orderId), {
      remainingBalance: newBalance,
      advancePaid: newAdvancePaid,
      status: newStatus
    });

    toast(`✅ Malipo yamepokelewa. Salio jipya: ${formatMoney(newBalance)}`, "success");

  } catch (err) {
    console.error(err);
    toast("Imeshindikana.", "error");
  }
};

// 1. Kwa Cash (Lipa Salio Lote)
window.payRemainingBalance = async (orderId, amount) => {
  const msg = `Habari! Nataka kulipa salio la order yangu ${orderId}. Kiasi ni ${formatMoney(amount)}.`;
  const waLink = `https://wa.me/255629899783?text=${encodeURIComponent(msg)}`;
  
  if (confirm(`Utatakiwa kulipa ${formatMoney(amount)}.\n\nBofya OK kuwasiliana na Admin WhatsApp kuthibitisha malipo yako.`)) {
    window.open(waLink, "_blank");
  }
};

// 2. Kwa Mkopo (Lipa Awamu)
window.payMkopoInstallment = async (orderId, installmentId, amount) => {
  const msg = `Habari! Nataka kulipa Awamu ya ${installmentId} ya Mkopo wangu.\nOrder: ${orderId}\nKiasi: ${formatMoney(amount)}.`;
  const waLink = `https://wa.me/255629899783?text=${encodeURIComponent(msg)}`;
  
  if (confirm(`Utatakiwa kulipa Awamu ya ${installmentId}: ${formatMoney(amount)}.\n\nBofya OK kuwasiliana na Admin WhatsApp.`)) {
    window.open(waLink, "_blank");
  }
};

window.approveMkopoInstallment = async (orderId) => {
  if (!confirm("Thibitisha kuwa mteja amelipa Awamu hii?")) return;
  
  try {
    const snap = await getDoc(doc(db, "orders", orderId));
    if (!snap.exists()) return;
    const o = snap.data();
    
    const installments = o.installments || [];
    const nextUnpaidIndex = installments.findIndex(i => i.status === 'unpaid');
    
    if (nextUnpaidIndex === -1) {
      toast("Awamu zote zimelipwa.", "info");
      return;
    }
    
    // 1. Weka Awamu hii kuwa 'paid'
    installments[nextUnpaidIndex].status = 'paid';
    installments[nextUnpaidIndex].paidAt = new Date().toISOString();
    
    // 2. Punguza Salio
    const paidAmount = installments[nextUnpaidIndex].amount;
    const newBalance = Math.max(0, (o.remainingBalance || 0) - paidAmount);
    
    // 3. Kama zote zimelipwa, weka completed
    const allPaid = installments.every(i => i.status === 'paid');
    const newStatus = allPaid ? 'completed' : 'arrived_dar';
    
    // 4. Sasisha Database
    await updateDoc(doc(db, "orders", orderId), {
      installments: installments,
      remainingBalance: newBalance,
      status: newStatus
    });
    
    toast(`✅ Awamu ya ${nextUnpaidIndex + 1} imethibitishwa. Salio jipya: ${formatMoney(newBalance)}`, "success");
    
  } catch (err) {
    console.error(err);
    toast("Imeshindikana.", "error");
  }
};

// ============================================================
// BALANCE PAYMENT MODAL (Cash Salio / Mkopo Awamu)
// ============================================================

let _currentBalanceType = null;
let _currentBalanceAmount = 0;

window.openBalancePaymentModal = (orderId, type, amount) => {
  _currentBalanceOrder = orderId;
  _currentBalanceType = type;
  _currentBalanceAmount = amount;
  
  $("balanceDueAmount").textContent = formatMoney(amount);
  $("balName").value = currentUserData?.fullName || currentUserData?.username || "";
  $("balPhone").value = currentUserData?.phone || "";
  $("balError").textContent = "";
  
  // Reset tabs to Bank
  _balCurrentType = "bank";
  document.querySelectorAll("[data-baltype]").forEach(b => {
    b.classList.toggle("active", b.dataset.baltype === "bank");
  });
  
  // Populate methods and open modal
  populateBalMethods();
  
  $("balanceModal").classList.add("active");
  document.body.style.overflow = "hidden";
};

window.closeBalancePaymentModal = () => {
  $("balanceModal").classList.remove("active");
  document.body.style.overflow = "";
  _currentBalanceOrder = null;
};

window.submitBalancePayment = async () => {
  const btn = $("balSubmitBtn");
  toggleButtonLoading(btn, true, "Inatuma...");
  
  const name = $("balName").value.trim();
  const phone = $("balPhone").value.trim();
  const methodId = $("balMethodSelect").value;
  const method = _balMethods.find(m => m.id === methodId);
  
  if (!name || !phone) {
    $("balError").textContent = "Tafadhali jaza jina na namba ya simu.";
    toggleButtonLoading(btn, false);
    return;
  }
  if (!method) {
    $("balError").textContent = "Tafadhali chagua njia ya malipo.";
    toggleButtonLoading(btn, false);
    return;
  }
  
  try {
    await updateDoc(doc(db, "orders", _currentBalanceOrder), {
      status: "pending_balance",
      balanceRequestedAt: serverTimestamp(),
      balancePaymentDetails: {
        payerName: name,
        payerPhone: phone,
        methodName: method.name,
        methodType: method.type,
        amount: _currentBalanceAmount,
        type: _currentBalanceType
      }
    });
    
    toast("✅ Maombi yametumwa. Admin anahakiki malipo yako.", "success", 5000);
    closeBalancePaymentModal();
    
  } catch (err) {
    console.error(err);
    $("balError").textContent = "Imeshindikana kutuma maombi. Jaribu tena.";
  } finally {
    toggleButtonLoading(btn, false);
  }
};

// ============================================================
// ADMIN — APPROVE / REJECT BALANCE PAYMENTS
// ============================================================
window.approveBalance = async (orderId, btnElement) => {
  if (btnElement) toggleButtonLoading(btnElement, true, "Inathibitisha...");
  if (!confirm("Thibitisha kuwa malipo haya yamepokelewa?")) {
    if (btnElement) toggleButtonLoading(btnElement, false);
    return;
  }
  
  try {
    const snap = await getDoc(doc(db, "orders", orderId));
    if (!snap.exists()) return;
    const o = snap.data();
    
    if (o.paymentPlan === "mkopo" && o.installments) {
      const installments = [...o.installments];
      const nextUnpaid = installments.findIndex(i => i.status === 'unpaid');
      
      if (nextUnpaid !== -1) {
        installments[nextUnpaid].status = 'paid';
        installments[nextUnpaid].paidAt = new Date().toISOString();
      }
      
      const allPaid = installments.every(i => i.status === 'paid');
      const newBalance = Math.max(0, (o.remainingBalance || 0) - o.installmentAmount);
      
      if (allPaid) {
        await updateDoc(doc(db, "orders", orderId), {
          status: "completed", remainingBalance: 0, installments: installments, completedAt: serverTimestamp()
        });
        toast("🎉 Malipo yote yamekamilika!", "success");
      } else {
        await updateDoc(doc(db, "orders", orderId), {
          status: "arrived_dar", remainingBalance: newBalance, installments: installments
        });
        toast(`✅ Awamu imethibitishwa. Salio jipya: ${formatMoney(newBalance)}`, "success");
      }
    } else {
      await updateDoc(doc(db, "orders", orderId), {
        status: "completed", remainingBalance: 0, completedAt: serverTimestamp()
      });
      toast("🎉 Malipo yote yamekamilika!", "success");
    }
  } catch (err) {
    console.error(err);
    toast("Imeshindikana kuthibitisha.", "error");
  } finally {
    if (btnElement) toggleButtonLoading(btnElement, false);
  }
};

window.rejectBalance = async (orderId) => {
  if (!confirm("Kataa malipo haya? Mteja atalazimika kujaribu tena.")) return;
  try {
    await updateDoc(doc(db, "orders", orderId), {
      status: "rejected_balance"
    });
    toast("Malipo yamekataliwa. Mteja atajulishwa.", "info");
  } catch (err) {
    console.error(err);
    toast("Imeshindikana kukataa.", "error");
  }
};

// Tabs za Benki / Simu / Lipa kwenye Balance Modal
document.querySelectorAll("[data-baltype]").forEach(btn => {
  btn.addEventListener("click", () => {
    document.querySelectorAll("[data-baltype]").forEach(b => b.classList.remove("active"));
    btn.classList.add("active");
    _balCurrentType = btn.dataset.baltype;
    populateBalMethods();
  });
});

// Populate Njia za Malipo (Inasoma kutoka _payMethods ya awali)
function populateBalMethods() {
  const sel = $("balMethodSelect");
  if (!sel) return;
  
  // Chuja njia kulingana na aina (bank, mobile, lipa)
  _balMethods = _payMethods.filter(m => m.type === _balCurrentType);
  
  sel.innerHTML = "";
  
  if (_balMethods.length === 0) {
    sel.innerHTML = `<option value="">⚠️ Hakuna njia iliyowekwa</option>`;
    $("balMethodDetails").classList.add("hidden");
    return;
  }

  sel.innerHTML = `<option value="">— Chagua Njia —</option>`;
  _balMethods.forEach(m => {
    const opt = document.createElement("option");
    opt.value = m.id;
    opt.textContent = m.name;
    sel.appendChild(opt);
  });
  
  $("balMethodDetails").classList.add("hidden");
}

// Tukio la kuchagua njia maalum
$("balMethodSelect")?.addEventListener("change", (e) => {
  const id = e.target.value;
  const m = _balMethods.find(x => x.id === id);
  if (!m) { $("balMethodDetails").classList.add("hidden"); return; }
  
  $("balMethodDetails").classList.remove("hidden");
  $("balMethodName").textContent = m.name || "";
  $("balAccountName").textContent = m.accountName ? "👤 " + m.accountName : "";
  $("balAccountNumber").textContent = m.accountNumber ? "🔢 " + m.accountNumber : "";
  
  const lipa = $("balLipaNumber");
  if (m.lipaNumber) {
    lipa.textContent = "🔢 Lipa No: " + m.lipaNumber;
    lipa.classList.remove("hidden");
  } else {
    lipa.classList.add("hidden");
  }
  
  $("balInstructions").textContent = m.instructions || autoInstructions(m);
});

// ============================================================
// SITE LOGO MANAGEMENT
// ============================================================

// 1. SIKILIZA MABADILIKO YA LOGO KUTOKA FIRESTORE
function loadSiteLogo() {
  onSnapshot(doc(db, "settings", "branding"), (docSnap) => {
    const hasLogo = docSnap.exists() && docSnap.data().logoUrl;
    const logoUrl = hasLogo ? docSnap.data().logoUrl : "";

    // ==========================================
    // 1. NAVBAR & AUTH (Zilizopo)
    // ==========================================
    const navImg = $("siteLogoNav");
    const authImg = $("siteLogoAuth");
    
    if (hasLogo) {
      if (navImg) { navImg.src = logoUrl; navImg.style.display = "block"; }
      if (authImg) { authImg.src = logoUrl; authImg.style.display = "block"; }
      
      // Weka kwenye Splash Screen pia
      const splashImg = $("welcomeLogoImg");
      const splashPlaceholder = $("welcomeLogoPlaceholder");
      if (splashImg && splashPlaceholder) {
        splashImg.src = logoUrl;
        splashImg.style.display = "block";
        splashPlaceholder.style.display = "none";
      }
    } else {
      if (navImg) navImg.style.display = "none";
      if (authImg) authImg.style.display = "none";
    }

    // ==========================================
    // 2. FAVICON (Browser Tab)
    // ==========================================
    const favicon32 = document.getElementById("dynamicFavicon32");
    const faviconShort = document.getElementById("dynamicFaviconShort");
    
    if (favicon32) favicon32.href = hasLogo ? logoUrl : "";
    if (faviconShort) faviconShort.href = hasLogo ? logoUrl : "";

    // ==========================================
    // 3. ADMIN DASHBOARD PREVIEW
    // ==========================================
    const adminLogo = $("adminCurrentLogo");
    const adminNoLogoText = $("adminNoLogoText");
    
    if (adminLogo && adminNoLogoText) {
      if (hasLogo) {
        adminLogo.src = logoUrl;
        adminLogo.style.display = "block";
        adminNoLogoText.style.display = "none";
      } else {
        adminLogo.style.display = "none";
        adminNoLogoText.style.display = "block";
      }
    }
  });
}
loadSiteLogo(); // Iite mara moja

// 2. PREVIEW YA PICHA KABLA YA KUPakia
$("logoFileInput")?.addEventListener("change", (e) => {
  const file = e.target.files[0];
  if (!file) return;
  
  const reader = new FileReader();
  reader.onload = (ev) => {
    $("logoPreviewImg").src = ev.target.result;
    $("logoPreviewWrap").style.display = "block";
  };
  reader.readAsDataURL(file);
});

// 3. KUPakia LOGO KWENDA FIRESTORE
window.uploadLogo = async (btn) => {
  const fileInput = $("logoFileInput");
  const file = fileInput.files[0];
  
  if (!file) {
    toast("Tafadhali chagua picha kwanza.", "warning");
    return;
  }
  
  if (file.size > 500 * 1024) { // Kikomo cha 500KB
    toast("Picha ni kubwa mno. Tumia picha chini ya 500KB.", "warning");
    return;
  }
  
  toggleButtonLoading(btn, true, "Inapakia...");
  
  const reader = new FileReader();
  reader.onload = async (ev) => {
    const base64String = ev.target.result;
    
    try {
      // Hifadhi kama base64 kwenye settings/branding
      await setDoc(doc(db, "settings", "branding"), { logoUrl: base64String }, { merge: true });
      toast("✅ Logo imepakiwa kikamilifu!", "success");
      $("logoFileInput").value = "";
      $("logoPreviewWrap").style.display = "none";
    } catch (err) {
      console.error(err);
      toast("Imeshindikana kupakia logo.", "error");
    } finally {
      toggleButtonLoading(btn, false);
    }
  };
  reader.readAsDataURL(file);
};

// 4. KUONDOA LOGO
window.removeLogo = async () => {
  if (!confirm("Ondoa logo hii kwenye tovuti?")) return;
  
  try {
    await setDoc(doc(db, "settings", "branding"), { logoUrl: "" }, { merge: true });
    toast("Logo imeondolewa.", "info");
    $("logoFileInput").value = "";
    $("logoPreviewWrap").style.display = "none";
  } catch (err) {
    console.error(err);
    toast("Imeshindikana kuondoa logo.", "error");
  }
};

window.addEventListener('load', () => {
  console.log("Ukurasa umepakia. Splash screen inaanza...");
  
  setTimeout(() => {
    const splash = document.getElementById("welcomeSplash");
    if (splash) {
      console.log("Splash screen inafichwa sasa.");
      splash.classList.add("hide");
      setTimeout(() => splash.remove(), 800);
    } else {
      console.error("Kosa: Element ya welcomeSplash haipo!");
    }
  }, 2500); // Sekunde 2.5
});

// Kubadilisha Label ya Media Type
function updateEpMediaField() {
  const type = document.querySelector('input[name="epMediaType"]:checked')?.value || "image";
  const label = $("epMediaUrlLabel");
  const input = $("epProductMediaUrl");

  if (type === "image") {
    label.textContent = "Main Image URL";
    input.placeholder = "https://example.com/image.jpg";
  } else if (type === "video") {
    label.textContent = "Video URL";
    input.placeholder = "https://example.com/video.mp4";
  } else {
    label.textContent = "YouTube URL";
    input.placeholder = "https://youtube.com/watch?v=...";
  }
}

// Kuonyesha Rangi (Preview)
function updateEpColourPreview() {
  const box = $("epColourPreview");
  if (!box) return;
  const colours = ($("epProductColours").value || "").split(",").map(c => c.trim()).filter(Boolean);
  box.innerHTML = "";
  colours.forEach(c => {
    const chip = document.createElement("span");
    chip.className = "colour-chip";
    chip.innerHTML = `<span class="dot" style="background:${colourToCss(c)}"></span>${c}`;
    box.appendChild(chip);
  });
}

// Kuchagua Media Type
document.querySelectorAll('input[name="epMediaType"]').forEach(r => {
  r.addEventListener("change", updateEpMediaField);
});

// Toggle Shipping Amount
document.querySelectorAll('input[name="epShippingType"]').forEach(r => {
  r.addEventListener("change", () => {
    const isPaid = document.querySelector('input[name="epShippingType"]:checked').value === "paid";
    $("epShippingAmountWrap").classList.toggle("hidden", !isPaid);
    if (!isPaid) $("epShippingAmount").value = "";
  });
});

// Live updates kwa ajili ya Description na Colours
$("epProductDesc")?.addEventListener("input", (e) => {
  $("epProductDescPreview").innerHTML = formatDescription(e.target.value);
});

$("epProductColours")?.addEventListener("input", updateEpColourPreview);

// Colour Quick Add
$("epColourQuickAddBtn")?.addEventListener("click", () => {
  const val = $("epColourQuickAdd").value.trim();
  if (!val) return;
  const cur = ($("epProductColours").value || "").split(",").map(s => s.trim()).filter(Boolean);
  if (!cur.includes(val)) cur.push(val);
  $("epProductColours").value = cur.join(", ");
  $("epColourQuickAdd").value = "";
  updateEpColourPreview();
});

// ============================================================
// AI DATA EXPORT (Admin Only)
// ============================================================
window.exportDataForAI = async (collectionName) => {
  // 1. Hakikisha ni Admin tu
  if (currentRole !== "admin" && currentRole !== "superadmin") {
    toast("Kosa: Ni Admin tu anayeweza kufanya hivi.", "error");
    return;
  }

  try {
    toast(`Inachukua data ya ${collectionName}...`, "info");
    
    // 2. Chukua data kutoka Firestore
    const snap = await getDocs(collection(db, collectionName));
    const data = [];
    snap.forEach(doc => data.push({ id: doc.id, ...doc.data() }));

    if (data.length === 0) {
      toast("Hakuna data kwenye collection hii.", "warning");
      return;
    }

    // 3. Badilisha kuwa JSON
    const jsonString = JSON.stringify(data, null, 2);

    // 4. Fungua Modal au Download
    const modal = document.createElement("div");
    modal.className = "modal active";
    modal.innerHTML = `
      <div class="modal-content" style="max-width: 800px; width: 95%;">
        <span class="close-modal" onclick="this.closest('.modal').remove()">&times;</span>
        <h2 class="pay-title">🤖 AI Data Export: ${collectionName.toUpperCase()}</h2>
        <p class="pay-sub">Copy maandishi yote hapa chini na uyapekunde kwa Gemini au AI nyingine.</p>
        
        <textarea readonly style="width: 100%; height: 400px; font-family: monospace; font-size: 12px; padding: 10px; border-radius: 8px; border: 1px solid #cbd5e1; background: #f8fafc;">${jsonString}</textarea>
        
        <div class="form-actions" style="margin-top: 10px;">
          <button class="btn-primary" onclick="navigator.clipboard.writeText(this.previousElementSibling.value).then(() => toast('✅ Data imecopy!', 'success'))">
            📋 Copy Data
          </button>
        </div>
      </div>
    `;
    document.body.appendChild(modal);

  } catch (err) {
    console.error(err);
    toast("Imeshindikana kuchukua data.", "error");
  }
};
