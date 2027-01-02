"use client";

import { FormEvent, useEffect, useState } from "react";
import { Button, Card, Input, PageHeader, Select } from "@/components/ui";
import { formatDate } from "@/lib/utils";

type Account = {
  id: string;
  email: string;
  name: string;
  role: string;
  createdAt: string;
  smtpBound?: boolean;
  smtpFrom?: string;
  smtpHasPass?: boolean;
};

type SmtpForm = {
  host: string;
  port: string;
  user: string;
  pass: string;
  from: string;
  secure: boolean;
};

export function UsersManager() {
  const [users, setUsers] = useState<Account[]>([]);
  const [error, setError] = useState("");
  const [hint, setHint] = useState("");
  const [form, setForm] = useState({ email: "", name: "", password: "", role: "USER" });
  const [bindId, setBindId] = useState<string | null>(null);
  const [smtp, setSmtp] = useState<SmtpForm>({
    host: "",
    port: "587",
    user: "",
    pass: "",
    from: "",
    secure: false,
  });
  const [smtpHasPass, setSmtpHasPass] = useState(false);

  async function load() {
    const res = await fetch("/api/users");
    if (res.status === 403) {
      setError("无权限");
      return;
    }
    const json = await res.json();
    setUsers(json.users || []);
  }
  useEffect(() => {
    load();
  }, []);

  async function onCreate(e: FormEvent) {
    e.preventDefault();
    setError("");
    const res = await fetch("/api/users", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(form),
    });
    const json = await res.json().catch(() => ({}));
    if (!res.ok) {
      setError(json.error || "创建失败");
      return;
    }
    setForm({ email: "", name: "", password: "", role: "USER" });
    load();
  }

  async function openBind(u: Account) {
    setBindId(u.id);
    setHint("");
    setError("");
    const res = await fetch(`/api/users/${u.id}/smtp`);
    const json = await res.json().catch(() => ({}));
    if (!res.ok) {
      setError(json.error || "读取绑定失败");
      return;
    }
    setSmtpHasPass(Boolean(json.smtp?.hasPass));
    setSmtp({
      host: json.smtp?.host || "",
      port: json.smtp?.port || "587",
      user: json.smtp?.user || "",
      pass: "",
      from: json.smtp?.from || "",
      secure: Boolean(json.smtp?.secure),
    });
  }

  async function saveBind(e: FormEvent) {
    e.preventDefault();
    if (!bindId) return;
    setHint("");
    setError("");
    const res = await fetch(`/api/users/${bindId}/smtp`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        host: smtp.host,
        port: smtp.port,
        user: smtp.user,
        from: smtp.from,
        secure: smtp.secure,
        ...(smtp.pass ? { pass: smtp.pass } : {}),
      }),
    });
    const json = await res.json().catch(() => ({}));
    if (!res.ok) {
      setError(json.error || "保存失败");
      return;
    }
    setSmtpHasPass(Boolean(json.smtp?.hasPass));
    setSmtp((s) => ({ ...s, pass: "" }));
    setHint(json.smtp?.bound ? "已绑定企业邮箱（密码不回显）" : "已清空主机，未绑定");
    load();
  }

  const bindUser = users.find((u) => u.id === bindId) || null;

  return (
    <div>
      <PageHeader
        title="账号"
        subtitle="给销售开通登录，并绑定企业邮箱。销售点头后用这份邮箱发信。WhatsApp 由销售本机拉起，不在这里代发。"
      />
      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <h3 className="mb-3 font-medium">新建销售账号</h3>
          <form onSubmit={onCreate} className="space-y-2">
            <div>
              <label className="text-xs text-slate-500">登录邮箱</label>
              <Input
                type="email"
                required
                value={form.email}
                onChange={(e) => setForm({ ...form, email: e.target.value })}
              />
            </div>
            <div>
              <label className="text-xs text-slate-500">姓名</label>
              <Input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
            </div>
            <div>
              <label className="text-xs text-slate-500">密码</label>
              <Input
                type="password"
                required
                minLength={6}
                value={form.password}
                onChange={(e) => setForm({ ...form, password: e.target.value })}
              />
            </div>
            <div>
              <label className="text-xs text-slate-500">角色</label>
              <Select
                className="w-full"
                value={form.role}
                onChange={(e) => setForm({ ...form, role: e.target.value })}
              >
                <option value="USER">销售</option>
                <option value="ADMIN">管理员</option>
              </Select>
            </div>
            {error && !bindId ? <p className="text-sm text-red-600">{error}</p> : null}
            <Button type="submit">创建账号</Button>
          </form>
        </Card>
        <Card>
          <h3 className="mb-3 font-medium">账号列表</h3>
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="text-xs text-slate-500">
                <th className="pb-2 font-medium">账号</th>
                <th className="pb-2 font-medium">企业邮箱</th>
                <th className="pb-2 font-medium">操作</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {users.map((u) => (
                <tr key={u.id}>
                  <td className="py-2">
                    <div>{u.email}</div>
                    <div className="text-xs text-slate-400">
                      {u.name || "—"} · {u.role === "ADMIN" ? "管理员" : "销售"} · {formatDate(u.createdAt)}
                    </div>
                  </td>
                  <td className="py-2 text-slate-600">
                    {u.smtpBound ? u.smtpFrom || "已绑定" : "未绑定"}
                  </td>
                  <td className="py-2">
                    <button
                      type="button"
                      className="text-sm font-medium text-blue-600 hover:underline"
                      onClick={() => openBind(u)}
                    >
                      绑定企业邮箱
                    </button>
                  </td>
                </tr>
              ))}
              {users.length === 0 ? (
                <tr>
                  <td className="py-2 text-slate-400" colSpan={3}>
                    暂无
                  </td>
                </tr>
              ) : null}
            </tbody>
          </table>
        </Card>
      </div>

      {bindUser ? (
        <Card className="mt-4">
          <h3 className="mb-1 font-medium">绑定企业邮箱 · {bindUser.email}</h3>
          <p className="mb-3 text-sm text-slate-500">
            销售点头发邮件时用这份 SMTP。密码只存服务端，保存后不回显。
          </p>
          <form onSubmit={saveBind} className="grid gap-2 md:grid-cols-2">
            <div>
              <label className="text-xs text-slate-500">SMTP 主机</label>
              <Input
                value={smtp.host}
                onChange={(e) => setSmtp({ ...smtp, host: e.target.value })}
                placeholder="smtp.exmail.qq.com"
              />
            </div>
            <div>
              <label className="text-xs text-slate-500">端口</label>
              <Input
                value={smtp.port}
                onChange={(e) => setSmtp({ ...smtp, port: e.target.value })}
              />
            </div>
            <div>
              <label className="text-xs text-slate-500">账号</label>
              <Input
                value={smtp.user}
                onChange={(e) => setSmtp({ ...smtp, user: e.target.value })}
              />
            </div>
            <div>
              <label className="text-xs text-slate-500">
                密码 {smtpHasPass ? "（已保存，留空则不修改）" : ""}
              </label>
              <Input
                type="password"
                value={smtp.pass}
                onChange={(e) => setSmtp({ ...smtp, pass: e.target.value })}
                autoComplete="new-password"
              />
            </div>
            <div className="md:col-span-2">
              <label className="text-xs text-slate-500">发件人 From</label>
              <Input
                value={smtp.from}
                onChange={(e) => setSmtp({ ...smtp, from: e.target.value })}
                placeholder="张三 <zhangsan@company.com>"
              />
            </div>
            <div className="md:col-span-2 flex items-center gap-2">
              <input
                id="smtp-secure"
                type="checkbox"
                checked={smtp.secure}
                onChange={(e) => setSmtp({ ...smtp, secure: e.target.checked })}
              />
              <label htmlFor="smtp-secure" className="text-sm text-slate-600">
                SMTPS（465）
              </label>
            </div>
            {error && bindId ? <p className="md:col-span-2 text-sm text-red-600">{error}</p> : null}
            {hint ? <p className="md:col-span-2 text-sm text-emerald-700">{hint}</p> : null}
            <div className="md:col-span-2 flex gap-2">
              <Button type="submit">保存绑定</Button>
              <Button type="button" variant="ghost" onClick={() => setBindId(null)}>
                收起
              </Button>
            </div>
          </form>
        </Card>
      ) : null}
    </div>
  );
}
