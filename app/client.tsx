"use client";

import { FormEvent, useEffect, useMemo, useState } from "react";

type AccessStatus = {
  eligible: boolean;
  state: "blocked" | "active" | "ready";
  totalBites: number;
  totalSuspensionDays: number;
  pendingApplications: number;
  blockedUntil: string | null;
  remainingMs: number;
  activeGrantUntil: string | null;
};

type PublicApplication = {
  code: string;
  purpose: string;
  durationMinutes: number;
  status: string;
  adminNote?: string;
  createdAt: string;
  reviewedAt?: string | null;
};

type BiteEvent = {
  id: number;
  keeperName: string;
  severity: string;
  happenedAt: string;
  notes: string;
  createdAt: string;
};

type AdminApplication = PublicApplication & {
  id: number;
  reason: string;
  pledged: boolean;
};

type AdminData = {
  authenticated: boolean;
  status: AccessStatus;
  bites: BiteEvent[];
  applications: AdminApplication[];
};

const emptyStatus: AccessStatus = {
  eligible: true,
  state: "ready",
  totalBites: 0,
  totalSuspensionDays: 0,
  pendingApplications: 0,
  blockedUntil: null,
  remainingMs: 0,
  activeGrantUntil: null,
};

async function requestJson<T>(url: string, options?: RequestInit): Promise<T> {
  const response = await fetch(url, { credentials: "same-origin", ...options });
  const payload = (await response.json().catch(() => ({}))) as T & { error?: string };
  if (!response.ok) throw new Error(payload.error || "请求失败，请稍后再试");
  return payload;
}

function formatDate(value: string | null | undefined) {
  if (!value) return "—";
  const normalized = value.includes("T") ? value : `${value.replace(" ", "T")}Z`;
  const date = new Date(normalized);
  if (!Number.isFinite(date.getTime())) return value;
  return new Intl.DateTimeFormat("zh-CN", {
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  }).format(date);
}

function localDateTimeValue() {
  const now = new Date();
  const local = new Date(now.getTime() - now.getTimezoneOffset() * 60_000);
  return local.toISOString().slice(0, 16);
}

function statusLabel(status: string) {
  return ({ pending: "待审核", approved: "已批准", rejected: "未通过" } as Record<string, string>)[status] ?? status;
}

export default function AccessApp() {
  const [status, setStatus] = useState<AccessStatus>(emptyStatus);
  const [statusLoading, setStatusLoading] = useState(true);
  const [now, setNow] = useState(0);
  const [applicationBusy, setApplicationBusy] = useState(false);
  const [lastApplication, setLastApplication] = useState<PublicApplication | null>(null);
  const [adminOpen, setAdminOpen] = useState(false);
  const [adminLoading, setAdminLoading] = useState(false);
  const [adminData, setAdminData] = useState<AdminData | null>(null);
  const [adminError, setAdminError] = useState("");
  const [reviewNotes, setReviewNotes] = useState<Record<number, string>>({});
  const [adminTab, setAdminTab] = useState<"applications" | "bites">("applications");
  const [toast, setToast] = useState("");

  const showToast = (message: string) => {
    setToast(message);
    window.setTimeout(() => setToast(""), 3200);
  };

  const loadStatus = async () => {
    try {
      const next = await requestJson<AccessStatus>("/api/status", { cache: "no-store" });
      setStatus(next);
      setNow(Date.now());
    } catch {
      // Keep the last known values visible while a refresh is retried.
    } finally {
      setStatusLoading(false);
    }
  };

  const loadApplication = async (code: string) => {
    try {
      const payload = await requestJson<{ application: PublicApplication }>(`/api/applications?code=${encodeURIComponent(code)}`, { cache: "no-store" });
      setLastApplication(payload.application);
    } catch {
      window.localStorage.removeItem("lastMonkeyApplication");
    }
  };

  useEffect(() => {
    const kickoff = window.setTimeout(() => {
      void loadStatus();
      const saved = window.localStorage.getItem("lastMonkeyApplication");
      if (saved) void loadApplication(saved);
    }, 0);
    const tick = window.setInterval(() => setNow(Date.now()), 30_000);
    const refresh = window.setInterval(() => {
      void loadStatus();
      const code = window.localStorage.getItem("lastMonkeyApplication");
      if (code) void loadApplication(code);
    }, 60_000);
    return () => {
      window.clearTimeout(kickoff);
      window.clearInterval(tick);
      window.clearInterval(refresh);
    };
  }, []);

  useEffect(() => {
    document.body.style.overflow = adminOpen ? "hidden" : "";
    return () => { document.body.style.overflow = ""; };
  }, [adminOpen]);

  const remaining = useMemo(() => {
    if (!status.blockedUntil) return 0;
    return Math.max(0, new Date(status.blockedUntil).getTime() - now);
  }, [status.blockedUntil, now]);
  const days = Math.floor(remaining / 86_400_000);
  const hours = Math.floor((remaining % 86_400_000) / 3_600_000);
  const progress = status.totalSuspensionDays
    ? Math.max(4, Math.min(100, (remaining / (status.totalSuspensionDays * 86_400_000)) * 100))
    : 0;

  const openAdmin = async () => {
    setAdminOpen(true);
    setAdminLoading(true);
    setAdminError("");
    try {
      const data = await requestJson<AdminData>("/api/admin", { cache: "no-store" });
      setAdminData(data);
    } catch {
      setAdminData(null);
    } finally {
      setAdminLoading(false);
    }
  };

  const submitApplication = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = event.currentTarget;
    const values = new FormData(form);
    setApplicationBusy(true);
    try {
      const payload = await requestJson<{ application: PublicApplication; access: AccessStatus }>("/api/applications", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          purpose: values.get("purpose"),
          durationMinutes: Number(values.get("durationMinutes")),
          reason: values.get("reason"),
          pledged: values.get("pledged") === "on",
        }),
      });
      setLastApplication(payload.application);
      setStatus(payload.access);
      window.localStorage.setItem("lastMonkeyApplication", payload.application.code);
      form.reset();
      showToast("申请已送到饲养员管理台");
    } catch (error) {
      showToast(error instanceof Error ? error.message : "提交失败");
    } finally {
      setApplicationBusy(false);
    }
  };

  const login = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const values = new FormData(event.currentTarget);
    setAdminLoading(true);
    setAdminError("");
    try {
      const data = await requestJson<AdminData>("/api/admin", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "login", password: values.get("password") }),
      });
      setAdminData(data);
      setStatus(data.status);
    } catch (error) {
      setAdminError(error instanceof Error ? error.message : "登录失败");
    } finally {
      setAdminLoading(false);
    }
  };

  const addBite = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = event.currentTarget;
    const values = new FormData(form);
    setAdminLoading(true);
    setAdminError("");
    try {
      const data = await requestJson<AdminData>("/api/admin", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "addBite",
          keeperName: values.get("keeperName"),
          severity: values.get("severity"),
          happenedAt: new Date(String(values.get("happenedAt"))).toISOString(),
          notes: values.get("notes"),
        }),
      });
      setAdminData(data);
      setStatus(data.status);
      form.reset();
      const timeField = form.elements.namedItem("happenedAt") as HTMLInputElement | null;
      if (timeField) timeField.value = localDateTimeValue();
      showToast("已记录撕咬，停用期追加 7 天");
    } catch (error) {
      setAdminError(error instanceof Error ? error.message : "记录失败");
    } finally {
      setAdminLoading(false);
    }
  };

  const reviewApplication = async (id: number, decision: "approved" | "rejected") => {
    setAdminLoading(true);
    setAdminError("");
    try {
      const data = await requestJson<AdminData>("/api/admin", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "review", id, decision, adminNote: reviewNotes[id] ?? "" }),
      });
      setAdminData(data);
      setStatus(data.status);
      const code = window.localStorage.getItem("lastMonkeyApplication");
      if (code) void loadApplication(code);
      showToast(decision === "approved" ? "申请已批准" : "申请已驳回");
    } catch (error) {
      setAdminError(error instanceof Error ? error.message : "审批失败");
    } finally {
      setAdminLoading(false);
    }
  };

  const logout = async () => {
    try {
      await requestJson("/api/admin", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "logout" }),
      });
    } finally {
      setAdminData(null);
      setAdminError("");
    }
  };

  return (
    <>
      <main className="site-shell">
        <div className="paper-noise" aria-hidden="true" />
        <nav className="topbar" aria-label="主导航">
          <a className="brand" href="#top" aria-label="老母猴 GPT 管理站首页">
            <span className="brand-mark" aria-hidden="true">猴</span>
            <span><strong>老母猴 GPT 管理站</strong><small>PRIMATE ACCESS OFFICE</small></span>
          </a>
          <div className="nav-actions">
            <a href="#rules">管理规则</a>
            <button className="admin-link" type="button" onClick={openAdmin}>管理员登录 <span aria-hidden="true">↗</span></button>
          </div>
        </nav>

        <section className="hero" id="top">
          <div className="hero-copy">
            <div className="eyebrow"><span className="live-dot" /> GPT 使用资格 · 实时档案</div>
            <h1>先管住嘴，<br />再打开 <em>GPT。</em></h1>
            <p className="hero-deck">每撕咬一次饲养员，暂停 GPT 使用资格 7 天。处罚可以叠加，申请必须审批——规则很简单，执行很认真。</p>
            <div className="hero-actions">
              <a className="button button-primary" href="#apply">提交使用申请 <span aria-hidden="true">→</span></a>
              <a className="text-link" href="#rules">先看看规矩 <span aria-hidden="true">↓</span></a>
            </div>
          </div>

          <aside className="status-card" aria-label="当前 GPT 使用状态" aria-live="polite">
            <div className="status-card-top">
              <span className="status-label">当前状态</span>
              <span className={`status-pill ${status.state}`}><span />{statusLoading ? "档案载入中" : status.state === "blocked" ? "暂停使用" : status.state === "active" ? "许可生效中" : "可以申请"}</span>
            </div>
            <div className="monkey-seal" aria-hidden="true"><span>🐒</span><i>NO BITE</i></div>
            <div className="countdown-block">
              <span>{status.state === "blocked" ? "距离恢复资格还有" : status.state === "active" ? "本次许可有效至" : "当前资格状态"}</span>
              {status.state === "blocked" ? (
                <strong>{days}<small>天</small> {String(hours).padStart(2, "0")}<small>时</small></strong>
              ) : status.state === "active" ? (
                <strong className="status-word">使用中</strong>
              ) : (
                <strong className="status-word">可申请</strong>
              )}
              <div className="countdown-line"><span className={status.state} style={{ width: `${status.state === "blocked" ? progress : 100}%` }} /></div>
              {status.state === "active" && <small className="grant-expiry">截至 {formatDate(status.activeGrantUntil)}</small>}
            </div>
            <dl className="status-stats">
              <div><dt>累计撕咬</dt><dd>{status.totalBites}<small>次</small></dd></div>
              <div><dt>累计停用</dt><dd>{status.totalSuspensionDays}<small>天</small></dd></div>
              <div><dt>待审申请</dt><dd>{status.pendingApplications}<small>份</small></dd></div>
            </dl>
            <p className="status-caption">实时档案 · 自动按每次 7 天叠加</p>
          </aside>
        </section>

        <section className="rule-strip" id="rules" aria-label="核心管理规则">
          <div className="rule-number">07</div>
          <div className="rule-copy"><span>核心条例 / ARTICLE 01</span><h2>一次撕咬，停用七天。</h2><p>第二次撕咬会在现有停用期后再追加 7 天，以此类推，没有上限。</p></div>
          <div className="stack-demo" aria-label="叠加处罚示例"><div><span>第 1 次</span><strong>+ 7 天</strong></div><div><span>第 2 次</span><strong>+ 7 天</strong></div><div className="stack-total"><span>合计</span><strong>14 天</strong></div></div>
        </section>

        <section className="application-section" id="apply">
          <div className="section-heading"><span className="section-index">02</span><div><p>GPT ACCESS REQUEST</p><h2>老母猴使用申请</h2></div><span className="no-password-badge">无需密码</span></div>
          <div className="application-grid">
            <form className="form-card" onSubmit={submitApplication}>
              <div className="form-intro"><span>申请单</span><strong>OA–GPT / 2026</strong></div>
              {lastApplication && (
                <div className={`receipt receipt-${lastApplication.status}`}>
                  <div><span>最近申请</span><strong>{lastApplication.code}</strong></div>
                  <b>{statusLabel(lastApplication.status)}</b>
                  <p>{lastApplication.purpose} · {lastApplication.durationMinutes} 分钟{lastApplication.adminNote ? ` · 管理员：${lastApplication.adminNote}` : ""}</p>
                </div>
              )}
              <div className="field-row two-columns">
                <label>申请用途<select name="purpose" defaultValue="网页搜索" required><option>网页搜索</option><option>学习问答</option><option>写作辅助</option><option>图片创作</option><option>其他</option></select></label>
                <label>预计时长<select name="durationMinutes" defaultValue="30" required><option value="15">15 分钟</option><option value="30">30 分钟</option><option value="45">45 分钟</option><option value="60">60 分钟</option></select></label>
              </div>
              <label>为什么需要使用 GPT？<textarea name="reason" rows={4} minLength={8} maxLength={500} required placeholder="请写清楚用途。‘就想玩玩’不算充分理由。" /></label>
              <label className="promise-box"><input name="pledged" type="checkbox" required /><span><strong>我保证文明使用 GPT</strong><small>不撕咬、不抢夺键盘、不威胁饲养员。</small></span></label>
              <button className="button button-primary form-submit" type="submit" disabled={applicationBusy}>{applicationBusy ? "正在提交…" : "递交使用申请"}<span aria-hidden="true">→</span></button>
            </form>
            <aside className="process-card"><span className="process-kicker">申请流程</span><ol><li><span>1</span><div><strong>填写申请</strong><small>无需密码，说明用途与时长</small></div></li><li><span>2</span><div><strong>管理员审核</strong><small>核对撕咬记录与停用期限</small></div></li><li><span>3</span><div><strong>获得许可</strong><small>审批通过后按批准时长使用</small></div></li></ol><div className="notice-box"><span aria-hidden="true">!</span><p><strong>停用期间仍可提交</strong>申请将进入队列，但只有恢复资格后才可批准。</p></div></aside>
          </div>
        </section>

        <section className="admin-teaser" id="admin"><div><span className="section-index light">03</span><p>KEEPER CONTROL ROOM</p><h2>饲养员管理台</h2><span>记录撕咬事件、查看累计处罚、审批 GPT 使用申请。</span></div><button className="button button-light" type="button" onClick={openAdmin}>进入管理台 <span aria-hidden="true">↗</span></button></section>
        <footer><div className="brand footer-brand"><span className="brand-mark" aria-hidden="true">猴</span><strong>老母猴 GPT 管理站</strong></div><p>文明上网，从不咬饲养员开始。</p><span>© 2026 PRIMATE ACCESS OFFICE</span></footer>
      </main>

      {adminOpen && (
        <div className="admin-overlay" role="dialog" aria-modal="true" aria-label="饲养员管理台">
          <div className="admin-modal">
            <header className="admin-header"><div className="brand"><span className="brand-mark" aria-hidden="true">管</span><span><strong>饲养员管理台</strong><small>KEEPER CONTROL ROOM</small></span></div><button className="icon-button" type="button" aria-label="关闭管理台" onClick={() => setAdminOpen(false)}>×</button></header>
            {adminLoading && !adminData ? <div className="admin-loading">正在核对管理员身份…</div> : !adminData ? (
              <form className="login-card" onSubmit={login}>
                <span className="login-monkey" aria-hidden="true">🔐</span><p>RESTRICTED AREA</p><h2>管理员登录</h2><span>只有饲养员可以记录撕咬与审批申请。</span>
                <label>管理员密码<input name="password" type="password" autoComplete="current-password" required autoFocus placeholder="输入管理密码" /></label>
                {adminError && <div className="form-error" role="alert">{adminError}</div>}
                <button className="button button-primary" type="submit" disabled={adminLoading}>{adminLoading ? "正在验证…" : "验证并进入"}<span>→</span></button>
              </form>
            ) : (
              <div className="admin-workspace">
                <aside className="admin-sidebar">
                  <div className={`mini-status ${adminData.status.state}`}><span>GPT 状态</span><strong>{adminData.status.state === "blocked" ? "暂停使用" : adminData.status.state === "active" ? "许可中" : "可申请"}</strong><small>{adminData.status.state === "blocked" ? `${Math.ceil(adminData.status.remainingMs / 86_400_000)} 天后恢复` : `${adminData.status.totalBites} 次撕咬记录`}</small></div>
                  <nav><button className={adminTab === "applications" ? "active" : ""} onClick={() => setAdminTab("applications")}><span>申请审批</span><b>{adminData.status.pendingApplications}</b></button><button className={adminTab === "bites" ? "active" : ""} onClick={() => setAdminTab("bites")}><span>撕咬档案</span><b>{adminData.status.totalBites}</b></button></nav>
                  <button className="logout-button" type="button" onClick={logout}>退出管理员登录</button>
                </aside>
                <div className="admin-content">
                  {adminError && <div className="form-error admin-alert" role="alert">{adminError}</div>}
                  {adminTab === "applications" ? (
                    <section><div className="admin-title"><div><p>APPLICATION QUEUE</p><h2>GPT 使用申请</h2></div><span>{adminData.applications.filter((item) => item.status === "pending").length} 份待处理</span></div>
                      <div className="application-list">{adminData.applications.length === 0 ? <div className="empty-state">目前没有申请，队列很安静。</div> : adminData.applications.map((item) => <article className={`application-item item-${item.status}`} key={item.id}><div className="application-item-top"><div><span>{item.code}</span><h3>{item.purpose} · {item.durationMinutes} 分钟</h3></div><b>{statusLabel(item.status)}</b></div><p>{item.reason}</p><small>提交于 {formatDate(item.createdAt)}</small>{item.status === "pending" ? <div className="review-box"><input aria-label={`${item.code} 的审批备注`} placeholder="审批备注（选填）" value={reviewNotes[item.id] ?? ""} onChange={(event) => setReviewNotes((notes) => ({ ...notes, [item.id]: event.target.value }))} /><div><button type="button" className="approve-button" disabled={adminLoading || !adminData.status.eligible} title={!adminData.status.eligible ? "停用期内不能批准" : "批准申请"} onClick={() => reviewApplication(item.id, "approved")}>批准</button><button type="button" className="reject-button" disabled={adminLoading} onClick={() => reviewApplication(item.id, "rejected")}>驳回</button></div></div> : item.adminNote && <div className="reviewed-note">管理员备注：{item.adminNote}</div>}</article>)}</div>
                    </section>
                  ) : (
                    <section><div className="admin-title"><div><p>BITE LEDGER</p><h2>撕咬事件档案</h2></div><span>每次自动 +7 天</span></div>
                      <form className="bite-form" onSubmit={addBite}><h3>记录新撕咬</h3><div className="three-columns"><label>被咬饲养员<input name="keeperName" type="text" maxLength={50} required placeholder="姓名" /></label><label>撕咬程度<select name="severity" defaultValue="一般"><option>轻微</option><option>一般</option><option>严重</option></select></label><label>发生时间<input name="happenedAt" type="datetime-local" defaultValue={localDateTimeValue()} required /></label></div><label>情况说明<textarea name="notes" rows={2} maxLength={500} placeholder="在哪里发生、是否松口、后续处理（选填）" /></label><button className="button button-primary" type="submit" disabled={adminLoading}>确认记录并追加 7 天 <span>＋</span></button><p className="safety-note">如有实际咬伤，请先处理伤口，并联系兽医或动物行为专业人员。</p></form>
                      <div className="bite-list">{adminData.bites.length === 0 ? <div className="empty-state">尚无撕咬记录。请继续保持。</div> : adminData.bites.map((bite, index) => <article key={bite.id}><span className="bite-index">{String(adminData.bites.length - index).padStart(2, "0")}</span><div><strong>{bite.keeperName}</strong><small>{formatDate(bite.happenedAt)} · {bite.severity}</small>{bite.notes && <p>{bite.notes}</p>}</div><b>+7 天</b></article>)}</div>
                    </section>
                  )}
                </div>
              </div>
            )}
          </div>
        </div>
      )}
      {toast && <div className="toast" role="status">{toast}</div>}
    </>
  );
}
