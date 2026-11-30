/* =====================================================================
   SAINTIG EXAMS: ACCOUNT GUARD
   One browser keeps ONE sign-in. If you sign in as Admin, Teacher/School
   or Student in another tab, this tab's sign-in is replaced.

   This guard makes the Teacher/School pages and the Student pages behave
   like the Admin pages: when the account that is now signed in does not
   belong on this page, the page signs out and goes to its sign-in page
   instead of showing an empty account.

   It is started once, from auth.js:   startGuard(supabase);
   Pages that are not listed below (Admin pages, public pages, login pages,
   school exam pages for students without an account) are never touched.
   ===================================================================== */

/* Teacher/School portal pages (page name without .html) */
const SCHOOL_PAGES = new Set([
  "school-dashboard",
  "school-students",
  "school-subjects",
  "register-examination",
  "school-question-bank",
  "school-archive-management",
  "school-results-performance",
  "school-students-results",
  "school-classes",
  "class-subjects",
  "class-students",
  "class-examinations",
  "class-question-bank",
  "class-attach",
  "school-class-results",
  "school-subscription-plans",
  "school-notifications",
  "school-my-profile",
  "school-help-support"
]);

/* Student pages (students who have a student account) */
const STUDENT_PAGES = new Set([
  "dashboard",
  "exam-type",
  "take-exam"
]);

const LOGIN = {
  school: "school-login.html?mode=login",
  student: "student-login.html?mode=login"
};

/* "saintigexams.com/school-students" and ".../school-students.html" are the same page */
const NAME = (location.pathname.split("/").filter(Boolean).pop() || "index")
  .toLowerCase()
  .replace(/\.html$/, "");

/*  true  = this account belongs on this kind of page
    false = this account does not belong here
    null  = could not tell (network or permission problem), so do nothing */
async function belongs(client, role, uid) {
  try {
    if (role === "school") {
      const r = await client.from("school_accounts").select("id").eq("user_id", uid).maybeSingle();
      if (r.error) return null;
      return !!r.data;
    }

    /* student page: an Admin or a Teacher/School account does not belong here */
    const [a, s] = await Promise.all([
      client.from("admin_users").select("user_id").eq("user_id", uid).maybeSingle(),
      client.from("school_accounts").select("id").eq("user_id", uid).maybeSingle()
    ]);

    if (a.error || s.error) return null;
    return !(a.data || s.data);
  } catch (e) {
    return null;
  }
}

export function startGuard(client) {
  const role = SCHOOL_PAGES.has(NAME) ? "school" : STUDENT_PAGES.has(NAME) ? "student" : null;

  if (!role || !client || !client.auth) return;

  let knownUid = null;
  let running = false;
  let leaving = false;

  async function leave() {
    if (leaving) return;
    leaving = true;

    /* "local" removes only this browser's sign-in */
    try { await client.auth.signOut({ scope: "local" }); } catch (e) { /* ignore */ }

    const box = document.createElement("div");
    box.setAttribute("role", "alert");
    box.style.cssText =
      "position:fixed;inset:0;z-index:99999;background:#000a;display:flex;" +
      "align-items:center;justify-content:center;padding:20px";
    box.innerHTML =
      '<div style="background:#fff;color:#263449;max-width:420px;border-radius:12px;' +
      'padding:24px;text-align:center;font:17px/1.5 Arial,sans-serif">' +
      '<b style="font-size:20px">Please sign in again</b>' +
      '<p style="margin:10px 0 0">A different account was signed in on this browser, ' +
      'so this session has been closed. You are being taken to the sign-in page.</p></div>';
    document.body.appendChild(box);

    setTimeout(() => location.replace(LOGIN[role]), 2500);
  }

  async function verify() {
    if (leaving || running) return;
    running = true;

    try {
      const { data } = await client.auth.getSession();
      const session = data && data.session;

      /* no sign-in at all: the page itself already sends the person to sign in */
      if (!session || !session.user) return;

      const uid = session.user.id;
      if (knownUid === null) knownUid = uid;

      const ok = await belongs(client, role, uid);

      if (ok === false) {
        await leave();
      } else if (ok === true && uid !== knownUid) {
        /* another account of the same kind signed in: show that account's own data */
        location.reload();
      }
    } catch (e) {
      console.error("Account guard:", e);
    } finally {
      running = false;
    }
  }

  verify();

  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") verify();
  });

  window.addEventListener("focus", verify);

  window.addEventListener("pageshow", (event) => {
    if (event.persisted) verify();
  });

  /* another tab of this browser changed the stored sign-in */
  window.addEventListener("storage", (event) => {
    if (!event.key || /auth-token/.test(event.key)) setTimeout(verify, 300);
  });

  client.auth.onAuthStateChange((event) => {
    if (event === "SIGNED_IN" || event === "USER_UPDATED") setTimeout(verify, 0);
  });
}
